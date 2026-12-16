/**
 * sch-skills — skill catalog and install/update/remove manager.
 *
 * Everything this module owns lives in two places:
 *   - `$DSH_HOME/skills`: user skills DSH itself discovers;
 *   - `$DSH_HOME/sch-skills`: state, catalog cache, backups and temp files.
 *
 * The manager is transport-independent. `lib/routes.js` turns its
 * {@link SchSkillsError}s into HTTP statuses and `lib/index.js` mounts it.
 *
 * @module sch-skills/manager
 */

import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { SchSkillsError } from './errors.js'
import { SKILL_NAME_RE, inspectSkillMarkdown } from './frontmatter.js'
import {
  MAX_FILE_BYTES,
  digestFiles,
  downloadSkillArchive,
  fetchBytes,
  parseGitHubUrl,
  readSkillArchive,
} from './github.js'

export { SchSkillsError } from './errors.js'

/** Where the curated catalog is fetched from by default. */
export const DEFAULT_CATALOG_URL = 'https://raw.githubusercontent.com/abuluoshuai/sch-skills/main/catalog.json'
/** Repository linked from the page header. */
export const REPO_URL = 'https://github.com/abuluoshuai/sch-skills'
/** DSH skills whose names are shadowed by higher-priority built-ins. */
export const RESERVED_SKILL_NAMES = Object.freeze(['computer-use', 'dsh-doc', 'dsh-upgrade-plugin'])
/** Warning shown at the top of the page / overview. */
export const PRIORITY_NOTE = '用户技能位于 $DSH_HOME/skills（优先级 400）。项目 .dsh/skills（100）、.agents/skills（200）、运行时技能 computer-use（250）以及自定义技能 dsh-doc / dsh-upgrade-plugin（300）等同名技能优先于用户技能，请留意实际生效的是哪一份。'
/** Per-name warning for the shadowed built-ins. */
export const RESERVED_WARNINGS = Object.freeze({
  'computer-use': 'computer-use 是 DSH 运行时技能（优先级 250），同名用户技能会被它覆盖，通常不会生效。',
  'dsh-doc': 'dsh-doc 是 DSH 自定义技能（优先级 300），同名用户技能会被它覆盖，通常不会生效。',
  'dsh-upgrade-plugin': 'dsh-upgrade-plugin 是 DSH 自定义技能（优先级 300），同名用户技能会被它覆盖，通常不会生效。',
})

export const STATE_VERSION = 1
export const CATALOG_VERSION = 1
export const MAX_CATALOG_BYTES = 2 * 1024 * 1024

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function errorMessage(error) {
  return error?.message ?? String(error)
}

/** Resolve the Harness home; tests pass an explicit `home`. */
export function resolveHome(home = '') {
  if (typeof home === 'string' && home.trim() !== '') return path.resolve(home.trim())
  const env = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  if (env !== '') return path.resolve(env)
  return path.join(os.homedir(), '.dsh')
}

function resolveOptionDir(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? path.resolve(value.trim()) : fallback
}

function positiveNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

function validateSkillName(name, field = 'name') {
  if (typeof name !== 'string' || !SKILL_NAME_RE.test(name)) {
    throw new SchSkillsError('invalid-name', `${field} 无效：必须为 kebab-case（仅小写字母、数字和连字符）`)
  }
  return name
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0
}

function byInstalledName(left, right) {
  return compareText(left.entry.name, right.entry.name) || compareText(left.path, right.path)
}

function warningList(...groups) {
  const result = []
  for (const group of groups) {
    if (Array.isArray(group)) {
      for (const warning of group) if (typeof warning === 'string' && warning !== '') result.push(warning)
    } else if (typeof group === 'string' && group !== '') {
      result.push(group)
    }
  }
  return [...new Set(result)]
}

async function atomicWriteJson(file, dir, document) {
  await fs.mkdir(dir, { recursive: true })
  const temporary = `${file}.tmp-${process.pid}-${randomUUID()}`
  const data = `${JSON.stringify(document, null, 2)}\n`
  try {
    await fs.writeFile(temporary, data, 'utf8')
    try {
      await fs.rename(temporary, file)
    } catch (error) {
      // Windows may refuse to replace a file while another reader holds it.
      if (error?.code !== 'EPERM' && error?.code !== 'EEXIST' && error?.code !== 'EACCES') throw error
      await fs.rm(file, { force: true })
      await fs.rename(temporary, file)
    }
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {})
  }
}

function emptyState() {
  return { version: STATE_VERSION, installed: {}, customCatalog: [] }
}

function normalizeStateDocument(parsed, file) {
  const corrupt = (why) => new SchSkillsError('state-corrupt', `sch-skills 状态文件无效：${file}（${why}）`, 500)
  if (!isRecord(parsed)) throw corrupt('根节点不是对象')
  const version = parsed.version === undefined ? STATE_VERSION : parsed.version
  if (!Number.isInteger(version) || version < 1) throw corrupt('version 无效')
  if (version > STATE_VERSION) {
    throw new SchSkillsError(
      'state-newer-version',
      `sch-skills 状态来自更新版本（v${version}，当前支持 v${STATE_VERSION}）；请升级插件后再操作，原文件未被修改。`,
      500,
    )
  }
  const installed = {}
  if (parsed.installed !== undefined && parsed.installed !== null) {
    if (!isRecord(parsed.installed)) throw corrupt('installed 不是对象')
    for (const [key, raw] of Object.entries(parsed.installed)) {
      if (!isRecord(raw)) throw corrupt(`installed.${key} 不是对象`)
      const name = typeof raw.name === 'string' && raw.name !== '' ? raw.name : key
      const source = raw.source === 'skillmd' ? 'skillmd' : 'github'
      const digest = typeof raw.digest === 'string' ? raw.digest : ''
      installed[key] = {
        name,
        source,
        ...(typeof raw.github === 'string' && raw.github !== '' ? { github: raw.github } : {}),
        ...(typeof raw.ref === 'string' && raw.ref !== '' ? { ref: raw.ref } : {}),
        ...(typeof raw.path === 'string' ? { path: raw.path } : {}),
        ...(raw.large === true ? { large: true } : {}),
        digest,
        ...(typeof raw.installedAt === 'string' || (typeof raw.installedAt === 'number' && Number.isFinite(raw.installedAt))
          ? { installedAt: raw.installedAt }
          : {}),
        ...(typeof raw.updatedAt === 'string' || (typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt))
          ? { updatedAt: raw.updatedAt }
          : {}),
      }
    }
  }
  const customCatalog = []
  if (parsed.customCatalog !== undefined && parsed.customCatalog !== null) {
    if (!Array.isArray(parsed.customCatalog)) throw corrupt('customCatalog 不是数组')
    for (const raw of parsed.customCatalog) {
      if (!isRecord(raw)) continue
      if (typeof raw.id !== 'string' || raw.id === '' || typeof raw.github !== 'string' || raw.github === '') continue
      customCatalog.push({
        id: raw.id,
        name: typeof raw.name === 'string' && raw.name !== '' ? raw.name : raw.id,
        description: typeof raw.description === 'string' ? raw.description : '',
        github: raw.github,
        ...(Array.isArray(raw.tags) && raw.tags.some(tag => typeof tag === 'string')
          ? { tags: raw.tags.filter(tag => typeof tag === 'string') }
          : {}),
        createdAt: typeof raw.createdAt === 'string' || (typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt))
          ? raw.createdAt
          : '',
      })
    }
  }
  return { version: STATE_VERSION, installed, customCatalog }
}

function normalizeCatalog(raw) {
  if (!isRecord(raw)) throw new Error('目录根节点不是对象')
  const version = raw.version === undefined ? CATALOG_VERSION : raw.version
  if (!Number.isInteger(version) || version < 1) throw new Error('目录 version 无效')
  if (version > CATALOG_VERSION) throw new Error(`目录版本 v${version} 高于当前支持的 v${CATALOG_VERSION}`)
  if (!Array.isArray(raw.skills)) throw new Error('目录缺少 skills 数组')
  const skills = []
  const seen = new Set()
  for (const item of raw.skills) {
    if (!isRecord(item)) continue
    if (typeof item.id !== 'string' || item.id.trim() === '') continue
    const id = item.id.trim()
    if (seen.has(id)) continue
    if (typeof item.github !== 'string' || item.github.trim() === '') continue
    // A malformed entry must not make the whole catalog unusable, but an
    // entry with a non-GitHub link would only fail later on install: skip it.
    try {
      parseGitHubUrl(item.github)
    } catch {
      continue
    }
    const name = typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : id
    const description = typeof item.description === 'string' ? item.description : ''
    const tags = Array.isArray(item.tags) ? item.tags.filter(tag => typeof tag === 'string') : undefined
    const homepage = typeof item.homepage === 'string' ? item.homepage.trim() : ''
    skills.push({
      id,
      name,
      description,
      github: item.github.trim(),
      ...(tags !== undefined && tags.length > 0 ? { tags } : {}),
      ...(homepage !== '' && /^https?:\/\//i.test(homepage) ? { homepage } : {}),
      ...(item.large === true ? { large: true } : {}),
    })
    seen.add(id)
  }
  return skills
}

function normalizeArchivePathSegments(relative) {
  if (typeof relative !== 'string' || relative === '') return undefined
  if (relative.includes('\\') || relative.includes('\0') || relative.startsWith('/')) return undefined
  const segments = relative.split('/')
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..' || segment.includes(':') || /[\u0000-\u001f\u007f]/u.test(segment))) {
    return undefined
  }
  return segments
}

/**
 * Create the manager. The returned methods are async and mutations are
 * serialized through one queue (so two installs cannot race each other).
 *
 * @param {{ home?: string, skillsDir?: string, stateDir?: string, catalogUrl?: string,
 *   fetchImpl?: typeof fetch, clock?: () => number | Date,
 *   archiveTimeoutMs?: number, catalogTimeoutMs?: number }} [options]
 */
export function createSchSkills(options = {}) {
  if (options === null || typeof options !== 'object') options = {}
  const home = resolveHome(options.home)
  const skillsDir = resolveOptionDir(options.skillsDir, path.join(home, 'skills'))
  const stateDir = resolveOptionDir(options.stateDir, path.join(home, 'sch-skills'))
  const catalogUrl = typeof options.catalogUrl === 'string' && options.catalogUrl.trim() !== ''
    ? options.catalogUrl.trim()
    : DEFAULT_CATALOG_URL
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch
  const clock = typeof options.clock === 'function' ? options.clock : () => Date.now()
  const archiveTimeoutMs = positiveNumber(options.archiveTimeoutMs, 60_000)
  const catalogTimeoutMs = positiveNumber(options.catalogTimeoutMs, 15_000)

  const stateFile = path.join(stateDir, 'state.json')
  const cacheFile = path.join(stateDir, 'catalog-cache.json')
  const backupsDir = path.join(stateDir, 'backups')
  const tmpDir = path.join(stateDir, 'tmp')

  let chain = Promise.resolve()
  function enqueue(operation) {
    const run = chain.then(() => operation(), () => operation())
    chain = run.then(() => undefined, () => undefined)
    return run
  }

  function nowIso() {
    let value
    try {
      value = clock()
    } catch {
      value = Date.now()
    }
    const date = value instanceof Date ? value : new Date(value)
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString()
  }

  async function loadState() {
    let text
    try {
      text = await fs.readFile(stateFile, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return emptyState()
      throw new SchSkillsError('state-unreadable', `无法读取 sch-skills 状态文件：${stateFile}（${errorMessage(error)}）`, 500)
    }
    let parsed
    try {
      parsed = JSON.parse(text.replace(/^\uFEFF/u, ''))
    } catch (error) {
      throw new SchSkillsError('state-corrupt', `sch-skills 状态文件不是合法 JSON：${stateFile}（${errorMessage(error)}）`, 500)
    }
    return normalizeStateDocument(parsed, stateFile)
  }

  async function saveState(state) {
    try {
      await atomicWriteJson(stateFile, stateDir, {
        version: STATE_VERSION,
        installed: state.installed,
        customCatalog: state.customCatalog,
      })
    } catch (error) {
      throw new SchSkillsError('state-write-failed', `无法保存 sch-skills 状态：${errorMessage(error)}`, 500)
    }
  }

  async function readCatalogCache() {
    let text
    try {
      text = await fs.readFile(cacheFile, 'utf8')
    } catch (error) {
      return { found: false, ...(error?.code === 'ENOENT' ? {} : { detail: errorMessage(error) }) }
    }
    try {
      const parsed = JSON.parse(text.replace(/^\uFEFF/u, ''))
      const catalog = isRecord(parsed?.catalog) ? parsed.catalog : parsed
      const skills = normalizeCatalog(catalog)
      const fetchedAt = typeof parsed?.fetchedAt === 'string' || (typeof parsed?.fetchedAt === 'number' && Number.isFinite(parsed.fetchedAt))
        ? parsed.fetchedAt
        : (typeof parsed?.catalog?.fetchedAt === 'string' || (typeof parsed?.catalog?.fetchedAt === 'number' && Number.isFinite(parsed.catalog.fetchedAt))
          ? parsed.catalog.fetchedAt
          : undefined)
      return { found: true, skills, ...(fetchedAt === undefined ? {} : { fetchedAt }) }
    } catch {
      return { found: false }
    }
  }

  async function writeCatalogCache(skills, fetchedAt) {
    await atomicWriteJson(cacheFile, stateDir, { version: CATALOG_VERSION, skills, fetchedAt })
  }

  async function fetchCatalog() {
    const buffer = await fetchBytes(catalogUrl, {
      fetchImpl,
      timeoutMs: catalogTimeoutMs,
      maxBytes: MAX_CATALOG_BYTES,
      headers: { accept: 'application/json' },
    })
    let parsed
    try {
      parsed = JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/u, ''))
    } catch (error) {
      throw new SchSkillsError('invalid-catalog', `内置目录不是合法 JSON：${errorMessage(error)}`, 502)
    }
    let skills
    try {
      skills = normalizeCatalog(parsed)
    } catch (error) {
      throw new SchSkillsError('invalid-catalog', `内置目录格式无效：${errorMessage(error)}`, 502)
    }
    const fetchedAt = nowIso()
    try {
      await writeCatalogCache(skills, fetchedAt)
    } catch {
      // A read-only state directory should not hide a catalog that fetched
      // fine; the next overview will simply try again.
    }
    return { skills, fetchedAt }
  }

  async function catalogData(refresh) {
    const cached = await readCatalogCache()
    if (!refresh && cached.found) return { skills: cached.skills, ...(cached.fetchedAt === undefined ? {} : { fetchedAt: cached.fetchedAt }) }
    try {
      return await fetchCatalog()
    } catch (error) {
      const message = errorMessage(error)
      if (cached.found) {
        return {
          skills: cached.skills,
          ...(cached.fetchedAt === undefined ? {} : { fetchedAt: cached.fetchedAt }),
          error: `内置目录暂时无法更新：${message}（已使用本地缓存）`,
        }
      }
      return { skills: [], error: `内置目录暂时无法获取：${message}` }
    }
  }

  function digestFlatBuffer(filename, buffer) {
    return digestFiles(new Map([[filename, buffer]]))
  }

  async function digestDirectory(root) {
    const collected = []
    async function walk(directory, prefix) {
      let entries
      try {
        entries = await fs.readdir(directory, { withFileTypes: true })
      } catch (error) {
        if (error?.code === 'ENOENT') return
        throw error
      }
      entries.sort((left, right) => compareText(left.name, right.name))
      for (const entry of entries) {
        const absolute = path.join(directory, entry.name)
        const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
        if (entry.isDirectory()) {
          await walk(absolute, relative)
        } else if (entry.isFile()) {
          collected.push({ absolute, relative })
        }
        // Symlinks and special files are never followed.
      }
    }
    await walk(root, '')
    collected.sort((left, right) => compareText(left.relative, right.relative))
    const hash = createHash('sha256')
    for (const file of collected) {
      let buffer
      try {
        buffer = await fs.readFile(file.absolute)
      } catch (error) {
        if (error?.code === 'ENOENT') continue
        throw error
      }
      hash.update(`${file.relative}\0${buffer.length}\0`)
      hash.update(buffer)
    }
    return hash.digest('hex')
  }

  async function digestInstalledItem(item) {
    if (item.kind === 'file') {
      const buffer = await fs.readFile(item.path)
      return digestFlatBuffer(path.basename(item.path), buffer)
    }
    return digestDirectory(item.path)
  }

  /** Read every skill in the user root; internal items carry their real path. */
  async function scanInstalled(state) {
    let entries
    try {
      entries = await fs.readdir(skillsDir, { withFileTypes: true })
    } catch (error) {
      if (error?.code === 'ENOENT') return []
      throw new SchSkillsError('skills-unreadable', `无法读取技能目录：${skillsDir}（${errorMessage(error)}）`, 500)
    }
    entries.sort((left, right) => compareText(left.name, right.name))
    const items = []
    for (const entry of entries) {
      let kind
      let skillFile
      let itemPath
      let fallbackName
      if (entry.isDirectory()) {
        if (entry.name === '.system') continue
        kind = 'dir'
        itemPath = path.join(skillsDir, entry.name)
        skillFile = path.join(itemPath, 'SKILL.md')
        fallbackName = entry.name
        let stat
        try {
          stat = await fs.lstat(skillFile)
        } catch (error) {
          if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') continue
          throw new SchSkillsError('skills-unreadable', `无法检查技能文件：${skillFile}（${errorMessage(error)}）`, 500)
        }
        if (!stat.isFile()) continue
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        kind = 'file'
        itemPath = path.join(skillsDir, entry.name)
        skillFile = itemPath
        fallbackName = entry.name.slice(0, -3)
      } else {
        continue
      }

      let parsed
      const warnings = []
      try {
        const raw = await fs.readFile(skillFile, 'utf8')
        parsed = inspectSkillMarkdown(raw)
      } catch (error) {
        parsed = { ok: false, code: 'unreadable', message: `无法读取 SKILL.md：${errorMessage(error)}` }
      }
      if (!parsed.ok) warnings.push(`该条目不会被 DSH 识别：${parsed.message}`)
      const name = parsed.ok ? parsed.name : fallbackName
      const record = state.installed[name]
      const managed = record !== undefined
      let digest = ''
      try {
        digest = await digestInstalledItem({ kind, path: itemPath })
      } catch (error) {
        warnings.push(`无法计算技能内容摘要：${errorMessage(error)}`)
      }
      const publicWarnings = warningList(warnings, RESERVED_WARNINGS[name])
      const publicEntry = {
        name,
        ...(parsed.ok ? { description: parsed.description } : {}),
        ...(managed && record.github !== undefined ? { github: record.github } : {}),
        source: managed ? record.source : 'local',
        managed,
        digest,
        ...(managed && record.installedAt !== undefined ? { installedAt: record.installedAt } : {}),
        ...(managed && record.updatedAt !== undefined ? { updatedAt: record.updatedAt } : {}),
        ...(parsed.ok && parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(publicWarnings.length > 0 ? { warnings: publicWarnings } : {}),
      }
      items.push({ entry: publicEntry, path: itemPath, kind, stateRecord: record })
    }
    items.sort(byInstalledName)
    return items
  }

  function decorateCatalogEntries(rawEntries, installedNames) {
    return rawEntries.map((entry) => {
      const warnings = warningList(RESERVED_WARNINGS[entry.id])
      return {
        ...entry,
        installed: installedNames.has(entry.id),
        ...(warnings.length > 0 ? { warnings } : {}),
      }
    })
  }

  function publicCustomEntry(raw, installedNames) {
    const warnings = warningList(RESERVED_WARNINGS[raw.id])
    return {
      id: raw.id,
      name: raw.name,
      description: raw.description,
      github: raw.github,
      ...(raw.tags !== undefined ? { tags: raw.tags } : {}),
      ...(raw.homepage !== undefined ? { homepage: raw.homepage } : {}),
      ...(raw.large === true ? { large: true } : {}),
      installed: installedNames.has(raw.id),
      ...(warnings.length > 0 ? { warnings } : {}),
    }
  }

  function installedWarningsFor(name, base = []) {
    return warningList(base, RESERVED_WARNINGS[name])
  }

  /** Download + validate one GitHub selection without touching state. */
  async function inspectGitHubSpec(spec, options = {}) {
    await fs.mkdir(tmpDir, { recursive: true })
    const archiveFile = path.join(tmpDir, `archive-${process.pid}-${randomUUID()}.tar.gz`)
    try {
      const { buffer } = await downloadSkillArchive(spec, { fetchImpl, timeoutMs: archiveTimeoutMs, large: options.large === true })
      await fs.writeFile(archiveFile, buffer)
      return await readSkillArchive(archiveFile, spec, { large: options.large === true })
    } finally {
      await fs.rm(archiveFile, { force: true }).catch(() => {})
    }
  }

  async function inspectGithubLink(github, options = {}) {
    const spec = parseGitHubUrl(github)
    const meta = await inspectGitHubSpec(spec, { large: options.large === true })
    return { spec, meta }
  }

  async function writeStageFiles(stageDir, files) {
    await fs.mkdir(stageDir, { recursive: true })
    const sorted = [...files].sort(([left], [right]) => compareText(left, right))
    for (const [relative, content] of sorted) {
      const segments = normalizeArchivePathSegments(relative)
      if (segments === undefined) {
        throw new SchSkillsError('unsafe-path', `拒绝写入不安全的技能文件路径：${relative}`, 400)
      }
      const destination = path.join(stageDir, ...segments)
      const resolvedRoot = path.resolve(stageDir)
      const resolvedDestination = path.resolve(destination)
      if (resolvedDestination !== resolvedRoot && !resolvedDestination.startsWith(`${resolvedRoot}${path.sep}`)) {
        throw new SchSkillsError('unsafe-path', `拒绝写入技能目录之外的路径：${relative}`, 400)
      }
      await fs.mkdir(path.dirname(destination), { recursive: true })
      await fs.writeFile(destination, content)
    }
  }

  async function addConflict(conflicts, seen, candidate, managed) {
    const absolute = path.resolve(candidate)
    const key = process.platform === 'win32' ? absolute.toLowerCase() : absolute
    if (seen.has(key)) return
    let stat
    try {
      stat = await fs.lstat(candidate)
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return
      throw error
    }
    seen.add(key)
    conflicts.push({
      path: candidate,
      isDirectory: stat.isDirectory(),
      isSymbolicLink: stat.isSymbolicLink(),
      managed: managed === true,
    })
  }

  async function collectInstallConflicts(name, state, items) {
    const conflicts = []
    const seen = new Set()
    for (const item of items) {
      if (item.entry.name === name) await addConflict(conflicts, seen, item.path, item.entry.managed)
    }
    await addConflict(conflicts, seen, path.join(skillsDir, name), Boolean(state.installed[name]))
    await addConflict(conflicts, seen, path.join(skillsDir, `${name}.md`), Boolean(state.installed[name]))
    return conflicts
  }

  async function nextBackupDir(name) {
    await fs.mkdir(backupsDir, { recursive: true })
    const stamp = nowIso().replace(/[:.]/gu, '-')
    let suffix = 1
    while (true) {
      const candidate = path.join(backupsDir, suffix === 1 ? `${name}-${stamp}` : `${name}-${stamp}-${suffix}`)
      try {
        await fs.lstat(candidate)
        suffix += 1
      } catch (error) {
        if (error?.code === 'ENOENT') return candidate
        throw error
      }
    }
  }

  async function copyTreeSafe(source, destination) {
    await fs.mkdir(destination, { recursive: true })
    const entries = await fs.readdir(source, { withFileTypes: true })
    entries.sort((left, right) => compareText(left.name, right.name))
    for (const entry of entries) {
      const from = path.join(source, entry.name)
      const to = path.join(destination, entry.name)
      if (entry.isDirectory()) {
        await copyTreeSafe(from, to)
      } else if (entry.isFile()) {
        await fs.copyFile(from, to)
      }
      // Symlinks and special files are not followed or reproduced in backups.
    }
  }

  async function backupExisting(original, name) {
    let stat
    try {
      stat = await fs.lstat(original)
    } catch (error) {
      if (error?.code === 'ENOENT') return undefined
      throw new SchSkillsError('backup-failed', `无法检查待备份技能：${original}（${errorMessage(error)}）`, 500)
    }
    if (stat.isSymbolicLink()) {
      throw new SchSkillsError('unsafe-target', `技能路径是符号链接，拒绝覆盖或备份：${original}`, 409, { name, path: original })
    }
    if (!stat.isDirectory() && !stat.isFile()) {
      throw new SchSkillsError('unsafe-target', `技能路径不是普通文件或目录：${original}`, 409, { name, path: original })
    }
    let destination
    try {
      destination = await nextBackupDir(name)
      await fs.mkdir(destination, { recursive: true })
      if (stat.isDirectory()) {
        await copyTreeSafe(original, destination)
      } else {
        const file = path.join(destination, path.basename(original))
        await fs.copyFile(original, file)
        return { original, backup: destination, kind: 'file', file }
      }
    } catch (error) {
      if (error instanceof SchSkillsError) throw error
      throw new SchSkillsError('backup-failed', `备份技能失败：${original}（${errorMessage(error)}）`, 500, { name })
    }
    return { original, backup: destination, kind: 'dir' }
  }

  async function restoreBackup(descriptor) {
    try {
      await fs.rm(descriptor.original, { recursive: true, force: true })
      if (descriptor.kind === 'file') {
        await fs.mkdir(path.dirname(descriptor.original), { recursive: true })
        await fs.copyFile(descriptor.file, descriptor.original)
      } else {
        await copyTreeSafe(descriptor.backup, descriptor.original)
      }
    } catch {
      /* rollback is best-effort; the backup remains on disk */
    }
  }

  async function publishStagedDirectory(stageDir, targetDir) {
    await fs.mkdir(skillsDir, { recursive: true })
    try {
      await fs.rename(stageDir, targetDir)
      return
    } catch (error) {
      if (error?.code !== 'EXDEV') throw error
    }
    // State and skills roots can be on different volumes. Copy to a sibling
    // of the target, then rename there: readers still never see half a skill.
    const sibling = path.join(skillsDir, `.sch-skills-stage-${process.pid}-${randomUUID()}`)
    try {
      await fs.cp(stageDir, sibling, { recursive: true, force: false, errorOnExist: true })
      await fs.rename(sibling, targetDir)
    } finally {
      await fs.rm(sibling, { recursive: true, force: true }).catch(() => {})
    }
  }

  /**
   * Replace the target with already-staged files, backing up every existing
   * conflicting path first. Restores backups if removal/publishing fails.
   */
  async function replaceWithStaged(stageDir, targetDir, name, conflicts) {
    for (const conflict of conflicts) {
      if (conflict.isSymbolicLink) {
        throw new SchSkillsError('unsafe-target', `技能路径是符号链接，拒绝覆盖：${conflict.path}`, 409, { name, path: conflict.path })
      }
    }
    const backups = []
    let mutated = false
    try {
      for (const conflict of conflicts) {
        const descriptor = await backupExisting(conflict.path, name)
        if (descriptor !== undefined) backups.push(descriptor)
      }
      for (const conflict of conflicts) {
        mutated = true
        await fs.rm(conflict.path, { recursive: true, force: true })
      }
      await publishStagedDirectory(stageDir, targetDir)
    } catch (error) {
      if (mutated) {
        for (const descriptor of [...backups].reverse()) await restoreBackup(descriptor)
      }
      throw error
    }
  }

  function makeManagedEntry(record, meta, warnings = []) {
    const list = installedWarningsFor(record.name, warnings)
    return {
      name: record.name,
      description: meta.description,
      ...(record.source === 'github' && record.github !== undefined ? { github: record.github } : {}),
      source: record.source,
      managed: true,
      digest: record.digest,
      ...(record.installedAt !== undefined ? { installedAt: record.installedAt } : {}),
      ...(record.updatedAt !== undefined ? { updatedAt: record.updatedAt } : {}),
      ...(meta.title !== undefined ? { title: meta.title } : {}),
      ...(list.length > 0 ? { warnings: list } : {}),
    }
  }

  function customUpsertEntry(meta, github, previous) {
    const id = meta.name
    const previousCreatedAt = previous?.createdAt
    const createdAt = (typeof previousCreatedAt === 'string' && previousCreatedAt !== '')
      || (typeof previousCreatedAt === 'number' && Number.isFinite(previousCreatedAt))
      ? previousCreatedAt
      : nowIso()
    return {
      id,
      name: meta.name,
      description: meta.description,
      github,
      ...(Array.isArray(previous?.tags) && previous.tags.length > 0 ? { tags: previous.tags } : {}),
      createdAt,
    }
  }

  // ---------------------------------------------------------------- public

  /**
   * Overview: installed skills, built-in/custom catalog, warnings.
   * A catalog failure is non-fatal and appears as `catalog.error`.
   */
  function overview(args = {}) {
    return enqueue(async () => {
      const refresh = args?.refresh === true || args?.refresh === 1
        || (typeof args?.refresh === 'string' && ['1', 'true', 'yes', 'on'].includes(args.refresh.trim().toLowerCase()))
      const state = await loadState()
      const items = await scanInstalled(state)
      const installed = items.map(item => item.entry)
      const installedNames = new Set(installed.map(entry => entry.name))
      const catalog = await catalogData(refresh)
      const builtin = decorateCatalogEntries(catalog.skills, installedNames)
      const custom = state.customCatalog.map(raw => publicCustomEntry(raw, installedNames))
      const present = new Set([...installedNames, ...builtin.map(entry => entry.id), ...custom.map(entry => entry.id)])
      const warnings = [PRIORITY_NOTE]
      for (const name of RESERVED_SKILL_NAMES) {
        if (present.has(name)) warnings.push(RESERVED_WARNINGS[name])
      }
      return {
        skillsDir,
        catalog: {
          builtin,
          custom,
          ...(catalog.error === undefined ? {} : { error: catalog.error }),
          ...(catalog.fetchedAt === undefined ? {} : { fetchedAt: catalog.fetchedAt }),
        },
        installed,
        repoUrl: REPO_URL,
        warnings,
        ...(typeof args?.skillService === 'boolean' ? { skillService: args.skillService } : {}),
      }
    })
  }

  /**
   * Inspect a GitHub link and add/update its entry in the custom catalog.
   * The skill is not installed by this call.
   */
  function addCatalog(input) {
    return enqueue(async () => {
      if (!isRecord(input) || typeof input.github !== 'string' || input.github.trim() === '') {
        throw new SchSkillsError('invalid-github', '请提供要添加的 GitHub 链接', 400)
      }
      const github = input.github.trim()
      const { meta } = await inspectGithubLink(github)
      const state = await loadState()
      const items = await scanInstalled(state)
      const installedNames = new Set(items.map(item => item.entry.name))
      let index = state.customCatalog.findIndex(entry => entry.id === meta.name)
      if (index === -1) index = state.customCatalog.findIndex(entry => entry.github === github)
      const previous = index === -1 ? undefined : state.customCatalog[index]
      const entry = customUpsertEntry(meta, github, previous)
      if (index === -1) state.customCatalog.push(entry)
      else state.customCatalog[index] = entry
      await saveState(state)
      return publicCustomEntry(entry, installedNames)
    })
  }

  /** Remove an entry from the custom catalog only. */
  function removeCatalog(id) {
    return enqueue(async () => {
      if (typeof id !== 'string' || id.trim() === '') {
        throw new SchSkillsError('invalid-id', '缺少要移除的目录条目 id', 400)
      }
      const wanted = id.trim()
      const state = await loadState()
      const index = state.customCatalog.findIndex(entry => entry.id === wanted)
      if (index === -1) {
        const cached = await readCatalogCache()
        if (cached.found && cached.skills.some(entry => entry.id === wanted)) {
          throw new SchSkillsError('builtin-catalog', '内置目录条目不能删除；这里只能移除“我的”目录中的条目', 409, { id: wanted })
        }
        throw new SchSkillsError('not-found', `目录中没有条目 ${wanted}`, 404, { id: wanted })
      }
      state.customCatalog.splice(index, 1)
      await saveState(state)
      return { id: wanted }
    })
  }

  /**
   * Install from a GitHub link or a full SKILL.md. Existing targets (managed
   * or unmanaged) need `overwrite:true`; overwriting always backs up first.
   */
  function install(input) {
    return enqueue(async () => {
      if (!isRecord(input)) throw new SchSkillsError('invalid-body', '安装参数必须是对象', 400)
      const kind = input.kind
      if (kind !== 'github' && kind !== 'skillmd') {
        throw new SchSkillsError('invalid-kind', 'kind 只能是 "github" 或 "skillmd"', 400)
      }
      const overwrite = input.overwrite === true
      const large = input.large === true
      let meta
      let spec
      let github
      if (kind === 'github') {
        if (typeof input.github !== 'string' || input.github.trim() === '') {
          throw new SchSkillsError('invalid-github', 'GitHub 安装需要 github 链接', 400)
        }
        github = input.github.trim()
        const inspected = await inspectGithubLink(github, { large })
        spec = inspected.spec
        meta = inspected.meta
      } else {
        if (typeof input.content !== 'string') {
          throw new SchSkillsError('invalid-content', 'skill.md 安装需要 content 文本', 400)
        }
        if (Buffer.byteLength(input.content, 'utf8') > MAX_FILE_BYTES) {
          throw new SchSkillsError('too-large', `skill.md 超过 ${MAX_FILE_BYTES} 字节上限`, 413, { limit: MAX_FILE_BYTES })
        }
        const parsed = inspectSkillMarkdown(input.content)
        if (!parsed.ok) throw new SchSkillsError(parsed.code, parsed.message, 400)
        meta = {
          name: parsed.name,
          description: parsed.description,
          ...(parsed.title === undefined ? {} : { title: parsed.title }),
          files: new Map([['SKILL.md', Buffer.from(input.content, 'utf8')]]),
          digest: digestFiles(new Map([['SKILL.md', Buffer.from(input.content, 'utf8')]])),
          skillPath: '',
        }
      }
      const name = validateSkillName(meta.name, '技能 name')
      const state = await loadState()
      const items = await scanInstalled(state)
      const conflicts = await collectInstallConflicts(name, state, items)
      if (conflicts.length > 0 && !overwrite) {
        throw new SchSkillsError(
          'exists',
          `技能 ${name} 已存在${conflicts.some(conflict => conflict.managed) ? '（由本插件管理）' : '（本地未托管）'}。确认覆盖后请重试。`,
          409,
          { name, managed: conflicts.some(conflict => conflict.managed) },
        )
      }

      await fs.mkdir(tmpDir, { recursive: true })
      const stageDir = path.join(tmpDir, `stage-${process.pid}-${randomUUID()}`)
      const targetDir = path.join(skillsDir, name)
      try {
        await writeStageFiles(stageDir, meta.files)
        if (conflicts.length > 0) {
          await replaceWithStaged(stageDir, targetDir, name, conflicts)
        } else {
          await publishStagedDirectory(stageDir, targetDir)
        }
      } finally {
        await fs.rm(stageDir, { recursive: true, force: true }).catch(() => {})
      }

      const stamp = nowIso()
      const previous = state.installed[name]
      const record = {
        name,
        source: kind,
        ...(kind === 'github' ? { github, ref: spec.ref ?? 'HEAD' } : {}),
        ...(kind === 'github' && meta.skillPath !== '' ? { path: meta.skillPath } : {}),
        ...(kind === 'github' && large ? { large: true } : {}),
        digest: meta.digest,
        installedAt: previous?.installedAt ?? stamp,
        updatedAt: stamp,
      }
      state.installed[name] = record
      await saveState(state)
      return makeManagedEntry(record, meta)
    })
  }

  /**
   * Update a managed GitHub skill. A local digest mismatch requires force and
   * is reported as 409 `local-modified`. Upstream content is always backed up
   * before replacement.
   */
  function update(input) {
    return enqueue(async () => {
      if (!isRecord(input) || typeof input.name !== 'string' || input.name === '') {
        throw new SchSkillsError('invalid-name', '缺少要更新的技能 name', 400)
      }
      const name = validateSkillName(input.name, '技能 name')
      const force = input.force === true
      const state = await loadState()
      const items = await scanInstalled(state)
      const current = items.find(item => item.entry.name === name)
      if (current === undefined) {
        throw new SchSkillsError('not-found', `没有找到已安装的技能 ${name}`, 404, { name })
      }
      const record = state.installed[name]
      if (record === undefined || record.source !== 'github' || typeof record.github !== 'string' || record.github === '') {
        throw new SchSkillsError('not-updatable', `技能 ${name} 不是由本插件安装的 GitHub 技能，无法更新`, 409, {
          name,
          source: record?.source ?? 'local',
        })
      }
      const currentDigest = current.entry.digest
      if (currentDigest !== record.digest && !force) {
        throw new SchSkillsError(
          'local-modified',
          `技能 ${name} 安装后已被本地修改。继续更新会覆盖这些修改，请确认后使用 force 重试。`,
          409,
          { name, currentDigest, recordedDigest: record.digest },
        )
      }

      const originalSpec = parseGitHubUrl(record.github)
      const effectiveSpec = {
        ...originalSpec,
        ref: record.ref ?? originalSpec.ref ?? 'HEAD',
        path: record.path !== undefined ? record.path : originalSpec.path,
        // `record.path` is the exact skill directory that was installed, so
        // pin it: adding another SKILL.md under a parent directory later must
        // not make an update suddenly ambiguous.
        exact: true,
      }
      const large = record.large === true
      const meta = await inspectGitHubSpec(effectiveSpec, { large })
      if (meta.name !== name) {
        throw new SchSkillsError(
          'name-changed',
          `上游技能名已从 ${name} 变为 ${meta.name}，无法原地更新；请删除旧技能后重新安装。`,
          409,
          { name, upstreamName: meta.name },
        )
      }
      const changed = meta.digest !== currentDigest
      await fs.mkdir(tmpDir, { recursive: true })
      const stageDir = path.join(tmpDir, `stage-${process.pid}-${randomUUID()}`)
      const targetDir = path.join(skillsDir, name)
      try {
        await writeStageFiles(stageDir, meta.files)
        const conflict = {
          path: current.path,
          isDirectory: current.kind === 'dir',
          isSymbolicLink: false,
          managed: true,
        }
        await replaceWithStaged(stageDir, targetDir, name, [conflict])
      } finally {
        await fs.rm(stageDir, { recursive: true, force: true }).catch(() => {})
      }

      const stamp = nowIso()
      const nextRecord = {
        name,
        source: 'github',
        github: record.github,
        ref: effectiveSpec.ref,
        ...(meta.skillPath !== '' ? { path: meta.skillPath } : {}),
        ...(large ? { large: true } : {}),
        digest: meta.digest,
        installedAt: record.installedAt ?? stamp,
        updatedAt: stamp,
      }
      state.installed[name] = nextRecord
      await saveState(state)
      return { name, changed, entry: makeManagedEntry(nextRecord, meta) }
    })
  }

  /**
   * Back up and remove a skill, managed or unmanaged (directories and flat
   * `.md` files alike). The backup path is returned for the UI to show.
   */
  function remove(input) {
    return enqueue(async () => {
      if (!isRecord(input) || typeof input.name !== 'string' || input.name === '') {
        throw new SchSkillsError('invalid-name', '缺少要删除的技能 name', 400)
      }
      const wanted = input.name
      const state = await loadState()
      const items = await scanInstalled(state)
      const current = items.find(item => item.entry.name === wanted)
      if (current === undefined) {
        validateSkillName(wanted, '技能 name')
        throw new SchSkillsError('not-found', `没有找到已安装的技能 ${wanted}`, 404, { name: wanted })
      }
      const backup = await backupExisting(current.path, wanted)
      try {
        await fs.rm(current.path, { recursive: true, force: true })
      } catch (error) {
        if (backup !== undefined) await restoreBackup(backup)
        throw new SchSkillsError('delete-failed', `删除技能 ${wanted} 失败：${errorMessage(error)}`, 500, { name: wanted })
      }
      if (state.installed[wanted] !== undefined) {
        delete state.installed[wanted]
      }
      await saveState(state)
      return { name: wanted, backup: backup?.backup }
    })
  }

  return {
    home,
    skillsDir,
    stateDir,
    catalogUrl,
    stateFile,
    cacheFile,
    backupsDir,
    tmpDir,
    overview,
    addCatalog,
    removeCatalog,
    install,
    update,
    remove,
  }
}
