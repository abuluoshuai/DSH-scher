#!/usr/bin/env node
/**
 * DSH-Scher install self-check.
 *
 * This repository ships its Host entries and prebuilt Client bundles directly.
 * A machine installing from GitHub does not run the local workspace build, so a
 * row that points at a missing/untracked file (or a package whose entry was
 * stripped by a nested .gitignore) breaks the whole bundle only after install.
 *
 * Run this before pushing / releasing:
 *
 *   node scripts/verify-install.mjs
 *
 * It is dependency-free on purpose, so it also works before `pnpm install`.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const problems = []
const notes = []
const rel = file => path.relative(root, file).split(path.sep).join('/')
const fail = message => problems.push(message)
const exists = file => existsSync(path.join(root, file))
const read = file => readFileSync(path.join(root, file), 'utf8')

function check(condition, message) {
  if (!condition) fail(message)
}

function readJson(file) {
  try {
    return JSON.parse(read(file))
  } catch (error) {
    fail(`${file}: 不是合法 JSON（${error.message}）`)
    return null
  }
}

// 1. Files a released bundle needs at its root.
for (const file of [
  'package.json', 'cordis.patch.yml', 'modules.json', 'README.md', 'INSTALL.md',
  'CHANGELOG.md', 'LICENSE', 'icon/icon-256.png', 'locale/zh.json', 'locale/en.json',
  'scripts/select-modules.mjs', 'scripts/verify-install.mjs',
]) {
  check(exists(file), `缺少根文件：${file}`)
}

// 2. Loader rows: unique ids, existing plugin entry files.
const patch = exists('cordis.patch.yml') ? read('cordis.patch.yml') : ''
const rowMatches = [...patch.matchAll(/^\s*-\s*id:\s*([^\s#]+)\s*\r?\n\s*name:\s*'?([^'\r\n]+)'?/gm)]
const rows = rowMatches.map(match => ({ id: match[1].trim(), name: match[2].trim() }))
check(rows.length > 0, 'cordis.patch.yml 中没有解析到 Loader 行')
const rowIds = new Set()
for (const row of rows) {
  check(!rowIds.has(row.id), `Loader 行 id 重复：${row.id}`)
  rowIds.add(row.id)
  if (row.name.startsWith('./')) {
    check(exists(row.name), `Loader 行 ${row.id} 的入口不存在：${row.name}`)
  } else {
    notes.push(`外部模块行：${row.id} → ${row.name}`)
  }
}

// 3. modules.json and the Loader rows must describe the same set.
const modulesFile = exists('modules.json') ? readJson('modules.json') : null
const modules = modulesFile?.modules ?? []
check(Array.isArray(modules) && modules.length > 0, 'modules.json 中没有 modules')
check(modules.length === rows.length, `modules.json（${modules.length}）与 cordis.patch.yml（${rows.length}）行数不一致`)
const moduleIds = new Set()
for (const module of modules) {
  check(!moduleIds.has(module.id), `modules.json module id 重复：${module.id}`)
  moduleIds.add(module.id)
  check(rowIds.has(module.row), `modules.json ${module.id} 的 row「${module.row}」不在 cordis.patch.yml 中`)
  check(exists(module.directory), `modules.json ${module.id} 的目录不存在：${module.directory}`)
}
for (const row of rows) {
  check(modules.some(module => module.row === row.id), `Loader 行「${row.id}」没有对应的 modules.json 条目`)
}

// 4. Every plugin package's declared entry points must be on disk. This is the
// check that catches nested-ignore / missing-build mistakes before install.
const pluginDirs = exists('plugins')
  ? readdirSync(path.join(root, 'plugins'), { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => `plugins/${entry.name}`)
  : []
check(pluginDirs.length > 0, 'plugins/ 下没有插件目录')
const runtimeFiles = new Set()
for (const dir of pluginDirs) {
  const packageFile = `${dir}/package.json`
  if (!exists(packageFile)) { fail(`${dir} 缺少 package.json`); continue }
  const pkg = readJson(packageFile)
  if (pkg === null) continue
  const refs = new Set()
  const add = value => {
    if (typeof value === 'string' && value.startsWith('./')) refs.add(value)
  }
  if (pkg.main) add(pkg.main)
  const inspect = value => {
    if (typeof value === 'string') add(value)
    else if (value !== null && typeof value === 'object') {
      if (typeof value.default === 'string') add(value.default)
      if (typeof value.path === 'string') add(value.path)
      for (const child of Object.values(value)) inspect(child)
    }
  }
  if (pkg.exports) inspect(pkg.exports)
  if (pkg.dsh?.bundle?.patch) add(pkg.dsh.bundle.patch)
  if (pkg.dsh?.client?.entry) add(pkg.dsh.client.entry)
  for (const ref of refs) {
    // Type declarations and wildcard exports are not runtime files a git
    // install needs at load time.
    if (ref.includes('*') || ref.endsWith('.d.ts')) continue
    const file = path.posix.normalize(`${dir}/${ref.replace(/^\.\//, '')}`)
    check(exists(file), `${pkg.name ?? dir}: 入口文件不存在：${file}`)
    if (exists(file) && statSync(path.join(root, file)).isFile()) runtimeFiles.add(file)
  }
  if (pkg.version && modules.some(module => module.package === pkg.name)) {
    const catalog = modules.find(module => module.package === pkg.name)
    check(catalog.version === pkg.version, `${pkg.name}: modules.json 版本 ${catalog.version} ≠ package.json ${pkg.version}`)
  }
  // Nested .gitignore files must never hide runtime output from a git install.
  const ignoreFile = path.join(root, dir, '.gitignore')
  if (existsSync(ignoreFile)) {
    const lines = readFileSync(ignoreFile, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    for (const line of lines) {
      if (/^(?:lib|client|dist|build|assets|locale|icon|docs?)\/?$/.test(line) || /^\/(?:lib|client|dist|build)/.test(line)) {
        fail(`${dir}/.gitignore 忽略了运行产物：${line}`)
      }
    }
  }
}

// 5. Git tracking check (only in a checkout). A row/runtime file that exists
// locally but is ignored would be missing on another machine.
if (existsSync(path.join(root, '.git'))) {
  const toCheck = new Set(runtimeFiles)
  for (const row of rows) if (row.name.startsWith('./')) toCheck.add(row.name.replace(/^\.\//, ''))
  for (const file of [...toCheck].sort()) {
    try {
      execFileSync('git', ['-C', root, 'ls-files', '--error-unmatch', '--', file], { stdio: 'ignore' })
    } catch {
      fail(`运行所需文件未纳入 git（其他机器会缺）：${file}`)
    }
  }
}

// 6. The dsh-tips package ships its own tests; run them in CI separately; here
// just report the count of rows / plugins / modules for the log.
console.log(`dsh-scher install self-check — ${rows.length} Loader rows, ${modules.length} modules, ${pluginDirs.length} plugin packages, ${runtimeFiles.size} package entry files`)
for (const note of notes) console.log(`  note: ${note}`)
if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):`)
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(1)
}
console.log('OK: runtime files exist, modules/rows are aligned, and all checked files are tracked.')
