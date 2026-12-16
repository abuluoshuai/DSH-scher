/**
 * sch-skills — GitHub links and safe tar.gz handling.
 *
 * A GitHub link is converted to an owner/repository/ref/path selection and
 * downloaded from codeload (never through git or a shell). The archive is read
 * with node-tar's streaming Parser and a small, explicit security policy:
 *
 *  - only regular files and directories; symbolic links, hard links and
 *    special files are refused anywhere in the archive;
 *  - every path is relative, slash-separated, and free of `.`, `..`, empty,
 *    drive-letter and backslash segments;
 *  - paths may not repeat, and a file may not also be a parent directory;
 *  - only regular files below the selected skill directory are extracted,
 *    with at most 200 files, 2 MB each, 8 MB total in the default mode;
 *    trusted built-in entries may opt into the larger "large" limits
 *    (20,000 files, 8 MB each, 96 MB total, 96 MB download, 160 MB tar stream);
 *  - the compressed download and the decompressed tar stream are bounded too.
 *
 * The two-pass reader first validates the archive and selects one skill,
 * then reads only that skill's files. Nothing is ever extracted to disk here:
 * the caller receives in-memory files and decides where to stage them.
 *
 * @module sch-skills/github
 */

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { Parser } from 'tar'
import { SchSkillsError, isSchSkillsError } from './errors.js'
import { inspectSkillMarkdown } from './frontmatter.js'

/** Maximum number of regular files kept for one skill. */
export const MAX_FILES = 200
/** Maximum size of one kept file (2 MB). */
export const MAX_FILE_BYTES = 2 * 1024 * 1024
/** Maximum total size of all kept files (8 MB). */
export const MAX_TOTAL_BYTES = 8 * 1024 * 1024
/** Maximum compressed archive download (32 MB). */
export const MAX_ARCHIVE_DOWNLOAD_BYTES = 32 * 1024 * 1024
/** Maximum decompressed tar stream (64 MB). */
export const MAX_DECOMPRESSED_TAR_BYTES = 64 * 1024 * 1024

/** Extended limits for explicit trusted built-in skills (e.g. large template libraries). */
export const LARGE_MAX_FILES = 20_000
/** Extended per-file limit (8 MB). */
export const LARGE_MAX_FILE_BYTES = 8 * 1024 * 1024
/** Extended total skill size limit (96 MB). */
export const LARGE_MAX_TOTAL_BYTES = 96 * 1024 * 1024
/** Extended compressed archive download limit (96 MB). */
export const LARGE_MAX_ARCHIVE_DOWNLOAD_BYTES = 96 * 1024 * 1024
/** Extended decompressed tar stream limit (160 MB). */
export const LARGE_MAX_DECOMPRESSED_TAR_BYTES = 160 * 1024 * 1024

/** Resolve the archive limits for one install/update. */
function limitsFor(options = {}) {
  return options.large === true
    ? {
        files: LARGE_MAX_FILES,
        fileBytes: LARGE_MAX_FILE_BYTES,
        totalBytes: LARGE_MAX_TOTAL_BYTES,
        downloadBytes: LARGE_MAX_ARCHIVE_DOWNLOAD_BYTES,
        tarBytes: LARGE_MAX_DECOMPRESSED_TAR_BYTES,
      }
    : {
        files: MAX_FILES,
        fileBytes: MAX_FILE_BYTES,
        totalBytes: MAX_TOTAL_BYTES,
        downloadBytes: MAX_ARCHIVE_DOWNLOAD_BYTES,
        tarBytes: MAX_DECOMPRESSED_TAR_BYTES,
      }
}

const FILE_TYPES = new Set(['File', 'OldFile', 'ContiguousFile'])
const USER_AGENT = 'sch-skills/0.2.0'

function invalidGithub(message) {
  return new SchSkillsError('invalid-github', message, 400)
}

function decodeSegments(segments, what) {
  return segments.map((segment) => {
    let decoded
    try {
      decoded = decodeURIComponent(segment)
    } catch {
      throw invalidGithub(`${what} 包含无法解码的 URL 段`)
    }
    if (
      decoded === '' || decoded === '.' || decoded === '..'
      || decoded.includes('/') || decoded.includes('\\') || decoded.includes('\0')
      || /[\u0000-\u001f\u007f]/u.test(decoded) || decoded.includes(':')
    ) {
      throw invalidGithub(`${what} 包含不安全的路径段`)
    }
    return decoded
  })
}

function validOwnerOrRepo(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value)) {
    throw invalidGithub(`GitHub ${label} 无效`)
  }
  return value
}

function cleanRepo(repo) {
  let clean = repo
  if (clean.toLowerCase().endsWith('.git')) clean = clean.slice(0, -4)
  if (clean === '' || clean === '.' || clean === '..') throw invalidGithub('GitHub 仓库名无效')
  return validOwnerOrRepo(clean, '仓库名')
}

function validRef(ref) {
  if (typeof ref !== 'string' || ref === '' || ref === '.' || ref === '..') {
    throw invalidGithub('GitHub 链接缺少有效的 ref（分支、标签或提交）')
  }
  if (/[\u0000-\u0020\u007f~^:?*\[\]\\]/u.test(ref) || ref.includes('..') || ref.startsWith('/') || ref.endsWith('/')) {
    throw invalidGithub('GitHub ref 无效')
  }
  return ref
}

/** Split `refs/heads/<name>` / `refs/tags/<name>` into a short ref + rest. */
function splitRef(segments) {
  if (segments.length >= 1 && segments[0] === 'refs' && (segments[1] === 'heads' || segments[1] === 'tags')) {
    if (segments.length < 3) throw invalidGithub('GitHub 链接缺少 ref')
    return { ref: segments[2], rest: segments.slice(3) }
  }
  if (segments.length === 0) throw invalidGithub('GitHub 链接缺少 ref')
  return { ref: segments[0], rest: segments.slice(1) }
}

function exactSkillPath(rest, kind) {
  if (rest.length === 0) throw invalidGithub('GitHub 文件链接缺少路径')
  if (rest[rest.length - 1] !== 'SKILL.md') {
    throw invalidGithub(`${kind} 链接必须指向 SKILL.md 文件（例如 .../blob/main/my-skill/SKILL.md）`)
  }
  return rest.slice(0, -1).join('/')
}

/**
 * Parse a public GitHub link into a skill selection.
 *
 * Supported forms:
 *  - https://github.com/<owner>/<repo>[.git]
 *  - https://github.com/<owner>/<repo>/tree/<ref>[/<subdir>]
 *  - https://github.com/<owner>/<repo>/blob/<ref>/<subdir>/SKILL.md
 *  - https://github.com/<owner>/<repo>/raw/<ref>/<subdir>/SKILL.md
 *  - https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<subdir>/SKILL.md
 *
 * `path` is a directory prefix inside the repository. `exact` is true for
 * links that name one SKILL.md (blob/raw), false for repository/tree links.
 *
 * @param {unknown} input
 * @returns {{ owner: string, repo: string, ref?: string, path: string, exact: boolean,
 *   kind: 'repo'|'tree'|'blob'|'raw', url: string }}
 */
export function parseGitHubUrl(input) {
  if (typeof input !== 'string' || input.trim() === '') throw invalidGithub('请填写 GitHub 链接')
  const raw = input.trim()
  let url
  try {
    url = new URL(raw)
  } catch {
    throw invalidGithub('GitHub 链接不是合法 URL')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw invalidGithub('GitHub 链接必须使用 https')
  if (url.username !== '' || url.password !== '') throw invalidGithub('GitHub 链接不能包含账号或密码')
  const host = url.hostname.toLowerCase()
  const rawParts = url.pathname.split('/').filter(segment => segment !== '')

  if (host === 'github.com' || host === 'www.github.com') {
    if (rawParts.length < 2) throw invalidGithub('GitHub 链接至少需要 owner/repo')
    const owner = validOwnerOrRepo(decodeSegments([rawParts[0]], 'GitHub 链接')[0], '用户名')
    const repo = cleanRepo(decodeSegments([rawParts[1]], 'GitHub 链接')[0])
    const tail = rawParts.slice(2)
    if (tail.length === 0) {
      return { owner, repo, path: '', exact: false, kind: 'repo', url: raw }
    }
    const first = decodeSegments([tail[0]], 'GitHub 链接')[0].toLowerCase()
    if (first !== 'tree' && first !== 'blob' && first !== 'raw') {
      throw invalidGithub('只支持 GitHub 仓库根、tree、blob 或 raw 链接')
    }
    const decodedTail = decodeSegments(tail.slice(1), 'GitHub 链接')
    const { ref: rawRef, rest } = splitRef(decodedTail)
    const ref = validRef(rawRef)
    if (first === 'tree') {
      return { owner, repo, ref, path: rest.join('/'), exact: false, kind: 'tree', url: raw }
    }
    return {
      owner,
      repo,
      ref,
      path: exactSkillPath(rest, first === 'blob' ? 'blob' : 'raw'),
      exact: true,
      kind: first === 'blob' ? 'blob' : 'raw',
      url: raw,
    }
  }

  if (host === 'raw.githubusercontent.com') {
    if (rawParts.length < 4) throw invalidGithub('raw GitHub 链接缺少 owner/repo/ref/文件路径')
    const owner = validOwnerOrRepo(decodeSegments([rawParts[0]], 'raw 链接')[0], '用户名')
    const repo = cleanRepo(decodeSegments([rawParts[1]], 'raw 链接')[0])
    const decodedTail = decodeSegments(rawParts.slice(2), 'raw 链接')
    const { ref: rawRef, rest } = splitRef(decodedTail)
    const ref = validRef(rawRef)
    return {
      owner,
      repo,
      ref,
      path: exactSkillPath(rest, 'raw'),
      exact: true,
      kind: 'raw',
      url: raw,
    }
  }

  throw invalidGithub('仅支持 github.com 与 raw.githubusercontent.com 的公开链接')
}

/**
 * Build the codeload archive URL for a parsed selection. A selection without
 * a ref (a repository root link) uses codeload's `HEAD` ref, which serves the
 * default branch archive.
 * @param {{ owner: string, repo: string, ref?: string }} spec
 */
export function githubArchiveUrl(spec) {
  const ref = typeof spec?.ref === 'string' && spec.ref !== '' ? spec.ref : 'HEAD'
  return `https://codeload.github.com/${encodeURIComponent(spec.owner)}/${encodeURIComponent(spec.repo)}/tar.gz/${ref.split('/').map(encodeURIComponent).join('/')}`
}

function isAbortOrTimeout(error) {
  return error?.name === 'AbortError' || error?.name === 'TimeoutError'
}

/**
 * Fetch a URL into a Buffer with a real timeout and a hard byte cap.
 *
 * `fetchImpl` exists for tests; production uses global fetch. The timeout
 * aborts both connect and body reads. A `Content-Length` above the cap is
 * refused before reading, and chunked responses are counted as they arrive.
 *
 * @param {string} url
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, maxBytes?: number,
 *   headers?: Record<string, string> }} [options]
 * @returns {Promise<Buffer>}
 */
export async function fetchBytes(url, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') {
    throw new SchSkillsError('fetch-unavailable', '当前 Node 运行时没有可用的 fetch', 500)
  }
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 60_000
  const maxBytes = Number.isFinite(options.maxBytes) && options.maxBytes > 0 ? options.maxBytes : MAX_ARCHIVE_DOWNLOAD_BYTES
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  timer.unref?.()

  const cancelBody = async (response) => {
    try {
      await response?.body?.cancel?.()
    } catch {
      /* ignore cancellation failures */
    }
  }

  try {
    let response
    try {
      response = await fetchImpl(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'user-agent': USER_AGENT,
          'accept': 'application/octet-stream, application/gzip, application/json, */*',
          ...(options.headers ?? {}),
        },
      })
    } catch (error) {
      if (isSchSkillsError(error)) throw error
      if (timedOut) {
        throw new SchSkillsError('upstream-timeout', `请求上游超时（${timeoutMs} ms）`, 502, { url, timeoutMs })
      }
      throw new SchSkillsError('upstream-unavailable', `无法连接上游：${error?.message ?? String(error)}`, 502, { url })
    }
    if (response === null || typeof response !== 'object') {
      throw new SchSkillsError('upstream-failed', '上游返回了无效响应', 502, { url })
    }
    const status = Number(response.status)
    const ok = response.ok === true || (Number.isInteger(status) && status >= 200 && status < 300)
    if (!ok) {
      await cancelBody(response)
      throw new SchSkillsError(
        'upstream-failed',
        `上游返回 HTTP ${Number.isFinite(status) ? status : '?'}`,
        502,
        { url, status: Number.isFinite(status) ? status : undefined },
      )
    }
    const declared = Number(response.headers?.get?.('content-length'))
    if (Number.isFinite(declared) && declared > maxBytes) {
      await cancelBody(response)
      throw new SchSkillsError(
        'upstream-too-large',
        `上游响应过大（${declared} 字节，上限 ${maxBytes} 字节）`,
        413,
        { url, size: declared, limit: maxBytes },
      )
    }

    const chunks = []
    let total = 0
    const body = response.body
    if (body !== null && body !== undefined && typeof body.getReader === 'function') {
      const reader = body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = Buffer.from(value)
        total += chunk.length
        if (total > maxBytes) {
          try {
            await reader.cancel()
          } catch {
            /* ignore */
          }
          throw new SchSkillsError('upstream-too-large', `上游响应超过 ${maxBytes} 字节上限`, 413, { url, size: total, limit: maxBytes })
        }
        chunks.push(chunk)
      }
    } else if (body !== null && body !== undefined && typeof body[Symbol.asyncIterator] === 'function') {
      for await (const value of body) {
        const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value)
        total += chunk.length
        if (total > maxBytes) {
          throw new SchSkillsError('upstream-too-large', `上游响应超过 ${maxBytes} 字节上限`, 413, { url, size: total, limit: maxBytes })
        }
        chunks.push(chunk)
      }
    } else if (typeof response.arrayBuffer === 'function') {
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length > maxBytes) {
        throw new SchSkillsError('upstream-too-large', `上游响应超过 ${maxBytes} 字节上限`, 413, { url, size: buffer.length, limit: maxBytes })
      }
      return buffer
    } else if (typeof response.text === 'function') {
      const buffer = Buffer.from(await response.text(), 'utf8')
      if (buffer.length > maxBytes) {
        throw new SchSkillsError('upstream-too-large', `上游响应超过 ${maxBytes} 字节上限`, 413, { url, size: buffer.length, limit: maxBytes })
      }
      return buffer
    }
    return Buffer.concat(chunks, total)
  } catch (error) {
    if (isSchSkillsError(error)) throw error
    if (timedOut || isAbortOrTimeout(error)) {
      throw new SchSkillsError('upstream-timeout', `请求上游超时（${timeoutMs} ms）`, 502, { url, timeoutMs })
    }
    throw new SchSkillsError('upstream-unavailable', `读取上游响应失败：${error?.message ?? String(error)}`, 502, { url })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Download the codeload archive for a parsed GitHub selection.
 * @param {ReturnType<typeof parseGitHubUrl>} spec
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, maxBytes?: number, large?: boolean }} [options]
 * @returns {Promise<{ url: string, buffer: Buffer }>}
 */
export async function downloadSkillArchive(spec, options = {}) {
  const limits = limitsFor(options)
  const url = githubArchiveUrl(spec)
  const buffer = await fetchBytes(url, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs ?? 60_000,
    maxBytes: options.maxBytes ?? limits.downloadBytes,
  })
  return { url, buffer }
}

/**
 * Canonical content digest: sorted relative path + NUL + byte length + NUL +
 * contents. The archive bytes are deliberately not part of the digest, so a
 * recompressed archive with the same files has the same value.
 * @param {ReadonlyMap<string, Uint8Array>} files
 * @returns {string} lowercase SHA-256 hex.
 */
export function digestFiles(files) {
  const hash = createHash('sha256')
  for (const [filename, content] of [...files].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
    hash.update(`${filename}\0${content.length}\0`)
    hash.update(content)
  }
  return hash.digest('hex')
}

function unsafeArchive(message, details) {
  return new SchSkillsError('unsafe-archive', message, 400, details)
}

function invalidArchive(message, cause) {
  return new SchSkillsError('invalid-archive', `无法读取 tar.gz 归档：${message}`, 400, cause === undefined ? undefined : { cause: String(cause?.message ?? cause) })
}

function archiveTooLarge(message, details) {
  return new SchSkillsError('archive-too-large', message, 413, details)
}

/**
 * Validate one archive member path. Returns its normalized form (no trailing
 * slash) or throws `unsafe-archive`.
 * @param {unknown} raw
 */
function normalizeArchivePath(raw) {
  if (typeof raw !== 'string' || raw === '') throw unsafeArchive('压缩包包含空路径')
  if (raw.includes('\0')) throw unsafeArchive('压缩包路径包含 NUL 字符')
  if (raw.includes('\\')) throw unsafeArchive(`压缩包路径包含反斜杠：${raw}`)
  let candidate = raw
  if (candidate.endsWith('/')) candidate = candidate.slice(0, -1)
  if (candidate === '') throw unsafeArchive('压缩包包含根目录条目')
  if (candidate.startsWith('/')) throw unsafeArchive(`压缩包包含绝对路径：${raw}`)
  if (/^[A-Za-z]:/u.test(candidate)) throw unsafeArchive(`压缩包包含盘符路径：${raw}`)
  const segments = candidate.split('/')
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..' || segment.includes(':') || segment.includes('\\') || /[\u0000-\u001f\u007f]/u.test(segment))) {
    throw unsafeArchive(`压缩包包含不安全路径：${raw}`)
  }
  return segments.join('/')
}

async function hasGzipMagic(file) {
  const handle = await open(file, 'r')
  try {
    const head = Buffer.alloc(2)
    const result = await handle.read(head, 0, 2, 0)
    return result.bytesRead === 2 && head[0] === 0x1f && head[1] === 0x8b
  } finally {
    await handle.close()
  }
}

/**
 * Stream one tar(.gz) through node-tar's Parser.
 *
 * The transform before the parser bounds decompressed bytes. On any callback
 * failure the source stream is destroyed so a malicious archive cannot make
 * us keep inflating it. `onEntry` receives the live entry plus a `fail`
 * callback for asynchronous (data/end) validation errors.
 */
async function walkTar(file, onEntry, options = {}) {
  const limits = limitsFor(options)
  const state = { failure: undefined, stream: undefined, currentEntry: undefined }
  const fail = (error) => {
    if (state.failure !== undefined) return
    const normalized = error instanceof SchSkillsError
      ? error
      : unsafeArchive(`压缩包处理失败：${error?.message ?? String(error)}`)
    state.failure = normalized
    // The Parser does not auto-resume entries (tar.t's list wrapper does that
    // for callers). If a validation callback throws before the entry has a
    // consumer, it would otherwise wait forever when the archive is already
    // buffered and destroying the source emits no further data. Resume the
    // current entry (and every later one below) so the pipeline always ends.
    try {
      state.currentEntry?.resume?.()
    } catch {
      /* the pipeline reports the failure */
    }
    try {
      state.stream?.destroy(normalized)
    } catch {
      /* the pipeline reports the failure */
    }
  }
  const parser = new Parser({
    strict: true,
    onReadEntry(entry) {
      state.currentEntry = entry
      if (state.failure !== undefined) {
        // Drain everything after failure; walkTar throws state.failure once
        // the pipeline settles (or rejects earlier because source was destroyed).
        entry.resume()
        return
      }
      try {
        onEntry(entry, fail)
      } catch (error) {
        fail(error)
      }
    },
  })

  let source
  try {
    const gzip = await hasGzipMagic(file)
    source = createReadStream(file)
    state.stream = source
    let decompressed = 0
    const limiter = new Transform({
      transform(chunk, _encoding, callback) {
        decompressed += chunk.length
        if (decompressed > limits.tarBytes) {
          callback(archiveTooLarge(
            `压缩包解压后超过 ${limits.tarBytes} 字节上限`,
            { limit: limits.tarBytes },
          ))
          return
        }
        callback(null, chunk)
      },
    })
    const streams = [source]
    if (gzip) streams.push(createGunzip())
    streams.push(limiter, parser)
    await pipeline(streams)
  } catch (error) {
    if (state.failure !== undefined) throw state.failure
    if (error instanceof SchSkillsError) throw error
    if (error?.code === 'ENOENT') {
      throw new SchSkillsError('archive-unreadable', `无法读取临时归档：${file}`, 500)
    }
    throw invalidArchive(error?.message ?? String(error), error)
  }
  if (state.failure !== undefined) throw state.failure
}

/**
 * Pass 1: validate every member and return metadata only.
 * @param {string} file
 */
async function scanArchiveEntries(file, options = {}) {
  const entries = []
  const seen = new Map()
  await walkTar(file, (entry, fail) => {
    const path = normalizeArchivePath(entry.path)
    const isDirectory = entry.type === 'Directory'
    if (!isDirectory && !FILE_TYPES.has(entry.type)) {
      throw unsafeArchive(
        `压缩包包含不允许的条目类型 "${String(entry.type)}"：${path}（仅允许普通文件与目录，拒绝符号/硬链接及特殊文件）`,
        { path, type: String(entry.type) },
      )
    }
    if (!isDirectory && (!Number.isSafeInteger(entry.size) || entry.size < 0)) {
      throw unsafeArchive(`压缩包条目大小无效：${path}`, { path })
    }
    // GitHub repositories are case-sensitive, but the user skills directory
    // is usually on Windows (case-insensitive). Treat paths that differ only
    // by case as duplicates so two archive members can never overwrite one
    // another silently on disk.
    const key = path.toLowerCase()
    const previous = seen.get(key)
    if (previous !== undefined) {
      // Repeating an identical directory record is harmless; repeating a
      // file (or changing the type) is an archive-confusion trick.
      if (previous.path !== path || previous.type === 'File' || !isDirectory) {
        throw unsafeArchive(`压缩包包含重复或仅大小写不同的条目：${path}`, { path })
      }
      entry.resume()
      return
    }
    if (isDirectory) {
      seen.set(key, { path, type: 'Directory' })
    } else {
      seen.set(key, { path, type: 'File' })
      entries.push({ path, type: 'File', size: entry.size })
    }
    entry.resume()
  }, options)
  // A regular file cannot also be an ancestor directory of another entry.
  const filePaths = new Set(entries.map(entry => entry.path.toLowerCase()))
  for (const entry of entries) {
    const segments = entry.path.split('/')
    for (let index = 1; index < segments.length; index += 1) {
      const ancestor = segments.slice(0, index).join('/').toLowerCase()
      if (filePaths.has(ancestor)) {
        throw unsafeArchive(`压缩包路径冲突：${segments.slice(0, index).join('/')} 既是文件又是目录`, { path: entry.path, ancestor })
      }
    }
  }
  return entries
}

function allShareTop(entries) {
  if (entries.length === 0) return undefined
  const top = entries[0].path.split('/')[0]
  return entries.every(entry => entry.path === top || entry.path.startsWith(`${top}/`)) ? top : undefined
}

/**
 * Remove an optional archive wrapper directory. Codeload archives always have
 * `<repo>-<ref>/`; a fixture or generic tar may have a different single top
 * directory. Returns undefined when an entry falls outside the wrapper.
 */
function stripWrapper(entries, wrapper) {
  const mapped = []
  for (const entry of entries) {
    let path = entry.path
    if (wrapper !== null && wrapper !== undefined) {
      if (path === wrapper) continue
      if (!path.startsWith(`${wrapper}/`)) return undefined
      path = path.slice(wrapper.length + 1)
      if (path === '') continue
    }
    mapped.push({ ...entry, path })
  }
  return mapped
}

function underPrefix(path, prefix) {
  if (prefix === '') return true
  return path.startsWith(`${prefix}/`)
}

function skillCandidates(entries, spec) {
  const prefix = spec.path ?? ''
  if (spec.exact === true) {
    const wanted = prefix === '' ? 'SKILL.md' : `${prefix}/SKILL.md`
    return entries.filter(entry => entry.type === 'File' && entry.path === wanted)
  }
  return entries.filter(entry => {
    if (entry.type !== 'File' || !underPrefix(entry.path, prefix)) return false
    return entry.path === 'SKILL.md' || entry.path.endsWith('/SKILL.md')
  })
}

function skillDirectory(path) {
  const parts = path.split('/')
  parts.pop()
  return parts.join('/')
}

function chooseArchiveLayout(entries, spec) {
  const top = allShareTop(entries)
  const expectedPrefix = `${String(spec.repo).toLowerCase()}-`
  const modes = []
  if (top !== undefined && top.toLowerCase().startsWith(expectedPrefix)) {
    modes.push(top)
  }
  modes.push(null)
  if (top !== undefined) modes.push(top)
  const tried = new Set()
  for (const mode of modes) {
    const key = mode === null ? 'none' : `strip:${mode}`
    if (tried.has(key)) continue
    tried.add(key)
    const mapped = stripWrapper(entries, mode)
    if (mapped === undefined) continue
    const candidates = skillCandidates(mapped, spec)
    if (candidates.length > 0) return { wrapper: mode, entries: mapped, candidates }
  }
  return { wrapper: null, entries, candidates: [] }
}

/**
 * Read and validate a downloaded tar.gz, select one skill, and return its
 * files keyed by path relative to the skill directory.
 *
 * @param {string} file - path to the downloaded `.tar.gz`.
 * @param {ReturnType<typeof parseGitHubUrl>} spec - the parsed link.
 * @returns {Promise<{ name: string, description: string, title?: string,
 *   whenToUse?: string, skillPath: string, files: Map<string, Buffer>, digest: string }>}
 */
export async function readSkillArchive(file, spec, options = {}) {
  const limits = limitsFor(options)
  const entries = await scanArchiveEntries(file, options)
  if (entries.length === 0) {
    throw new SchSkillsError('skill-not-found', 'GitHub 仓库归档为空，未找到 SKILL.md', 404)
  }
  const layout = chooseArchiveLayout(entries, spec)
  const { wrapper, entries: mapped, candidates } = layout
  if (candidates.length === 0) {
    const where = spec.path === '' ? '仓库根目录' : `目录 ${spec.path}`
    throw new SchSkillsError(
      'skill-not-found',
      `${where}下没有找到 SKILL.md`,
      404,
      { path: spec.path || '', repo: `${spec.owner}/${spec.repo}` },
    )
  }
  if (candidates.length > 1) {
    const dirs = [...new Set(candidates.map(candidate => skillDirectory(candidate.path) || '.'))].sort()
    throw new SchSkillsError(
      'multiple-skills',
      `链接范围内发现多个技能（${dirs.join('、')}）。请改用带子目录的 tree 链接，或指向其中一个 SKILL.md 的 blob/raw 链接。`,
      409,
      { skills: dirs, path: spec.path || '', repo: `${spec.owner}/${spec.repo}` },
    )
  }
  const selected = candidates[0]
  const selectedDir = skillDirectory(selected.path)
  const kept = new Map()
  let total = 0
  for (const entry of mapped) {
    if (entry.type !== 'File') continue
    if (selectedDir !== '' && !entry.path.startsWith(`${selectedDir}/`)) continue
    const relative = selectedDir === '' ? entry.path : entry.path.slice(selectedDir.length + 1)
    kept.set(relative, entry.size)
    total += entry.size
    if (entry.size > limits.fileBytes) {
      throw archiveTooLarge(
        `技能文件 ${relative} 为 ${entry.size} 字节，超过单文件 ${limits.fileBytes} 字节上限`,
        { kind: 'file-size', file: relative, size: entry.size, limit: limits.fileBytes },
      )
    }
    if (kept.size > limits.files) {
      throw archiveTooLarge(
        `技能文件数超过 ${limits.files} 个上限`,
        { kind: 'file-count', count: kept.size, limit: limits.files },
      )
    }
    if (total > limits.totalBytes) {
      throw archiveTooLarge(
        `技能文件总计 ${total} 字节，超过 ${limits.totalBytes} 字节上限`,
        { kind: 'total-size', size: total, limit: limits.totalBytes },
      )
    }
  }
  if (!kept.has('SKILL.md')) {
    throw new SchSkillsError('skill-not-found', '所选目录中缺少 SKILL.md', 404)
  }

  // Pass 2: read only the files selected above (after all caps were checked).
  const files = new Map()
  await walkTar(file, (entry, fail) => {
    const rawPath = normalizeArchivePath(entry.path)
    let path = rawPath
    if (wrapper !== null && wrapper !== undefined) {
      if (path === wrapper) {
        entry.resume()
        return
      }
      if (!path.startsWith(`${wrapper}/`)) {
        entry.resume()
        return
      }
      path = path.slice(wrapper.length + 1)
    }
    const relative = selectedDir === '' ? path : (path.startsWith(`${selectedDir}/`) ? path.slice(selectedDir.length + 1) : null)
    const expected = relative === null ? undefined : kept.get(relative)
    if (expected === undefined || entry.type === 'Directory') {
      entry.resume()
      return
    }
    const chunks = []
    let received = 0
    entry.on('data', (chunk) => {
      received += chunk.length
      if (received > expected) {
        fail(archiveTooLarge(`技能文件 ${relative} 的内容超过其声明大小`, { kind: 'file-size', file: relative, limit: expected }))
        return
      }
      chunks.push(chunk)
    })
    entry.on('end', () => {
      if (received !== expected) {
        fail(new SchSkillsError('invalid-archive', `归档条目 ${path} 的实际大小与声明不符`, 400))
        return
      }
      files.set(relative, Buffer.concat(chunks, received))
    })
  }, options)
  if (files.size !== kept.size) {
    throw new SchSkillsError('invalid-archive', '归档读取不完整，未能取得所选技能的全部文件', 400)
  }

  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(files.get('SKILL.md'))
  } catch {
    throw new SchSkillsError('invalid-frontmatter', 'SKILL.md 不是有效的 UTF-8 文本', 400)
  }
  const parsed = inspectSkillMarkdown(text)
  if (!parsed.ok) {
    const location = `${spec.owner}/${spec.repo}${selectedDir === '' ? '' : `/${selectedDir}`}`
    throw new SchSkillsError(parsed.code, `${parsed.message}（${location}）`, 400, { skill: selectedDir || '.', repo: `${spec.owner}/${spec.repo}` })
  }

  return {
    name: parsed.name,
    description: parsed.description,
    ...(parsed.title === undefined ? {} : { title: parsed.title }),
    ...(parsed.whenToUse === undefined ? {} : { whenToUse: parsed.whenToUse }),
    skillPath: selectedDir,
    files,
    digest: digestFiles(files),
  }
}
