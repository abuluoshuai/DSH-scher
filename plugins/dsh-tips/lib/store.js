/**
 * dsh-tips — Host note store.
 *
 * One JSON file under `$DSH_HOME/dsh-tips/notes.json` keeps the whole note
 * wall. Writes are serialized and atomic (temp file + rename), and every
 * mutation is validated before the in-memory snapshot advances. Reads and
 * writes share one load promise, so the first request after a Host restart
 * never races a mutation.
 *
 * @module dsh-tips/store
 */

import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Preset background colours; the Client maps each key to its palette. */
export const COLORS = Object.freeze(['indigo', 'amber', 'mint', 'pink', 'sky', 'graphite'])
export const DEFAULT_COLOR = 'indigo'
export const MAX_TITLE = 120
export const MAX_BODY = 200_000
export const VERSION = 1

/** A validation/transport error the route layer can turn into a real status. */
export class TipsError extends Error {
  /**
   * @param {string} code - stable machine code.
   * @param {string} message - human-readable explanation.
   * @param {number} [status] - HTTP status; defaults to 400.
   */
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'TipsError'
    this.code = code
    this.status = status
  }
}

/** Resolve the Harness home directory; tests pass an explicit `home`. */
export function resolveHome(home = '') {
  if (typeof home === 'string' && home.trim() !== '') return path.resolve(home.trim())
  const env = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  if (env !== '') return path.resolve(env)
  return path.join(os.homedir(), '.dsh')
}

/** Default notes file for one Harness home. */
export function notesFilePath(options = {}) {
  return path.join(resolveHome(options.home), 'dsh-tips', 'notes.json')
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeTitle(value, required = false) {
  if (value === undefined) {
    if (required) throw new TipsError('invalid-title', '标题不能为空')
    return undefined
  }
  if (typeof value !== 'string') throw new TipsError('invalid-title', '标题必须是文本')
  const title = value.trim()
  if (title.length > MAX_TITLE) throw new TipsError('invalid-title', `标题不能超过 ${MAX_TITLE} 个字`)
  return title === '' ? '无标题便笺' : title
}

function normalizeBody(value) {
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new TipsError('invalid-body', '正文必须是文本')
  if (value.length > MAX_BODY) throw new TipsError('invalid-body', `正文不能超过 ${MAX_BODY} 个字符`)
  return value.replace(/\r\n?/g, '\n')
}

function normalizeColor(value, required = false) {
  if (value === undefined) {
    if (required) throw new TipsError('invalid-color', '缺少背景色')
    return undefined
  }
  if (typeof value !== 'string' || !COLORS.includes(value)) {
    throw new TipsError('invalid-color', `背景色只能是 ${COLORS.join(' / ')}`)
  }
  return value
}

function cloneNote(note) {
  return { ...note }
}

function byRecency(left, right) {
  return right.updatedAt - left.updatedAt || right.createdAt - left.createdAt || right.id.localeCompare(left.id)
}

function parseDocument(text, file) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new TipsError('corrupt', `便笺数据文件已损坏：${file}（${error.message}）`, 500)
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.notes)) {
    throw new TipsError('corrupt', `便笺数据文件格式不受支持：${file}`, 500)
  }
  // A missing version is treated as v1 (the only format shipped so far).
  // A newer file is refused instead of being silently rewritten by an older
  // build: that is the one case where an upgrade/downgrade could lose notes.
  const version = parsed.version === undefined ? VERSION : parsed.version
  if (!Number.isInteger(version) || version < 1) {
    throw new TipsError('corrupt', `便笺数据文件版本无效：${file}`, 500)
  }
  if (version > VERSION) {
    throw new TipsError(
      'newer-version',
      `便笺数据来自更新版本的 DSH-Tips（数据版本 v${version}，当前支持 v${VERSION}）。请升级插件后再打开；原文件未被修改。`,
      500,
    )
  }
  const seen = new Set()
  const notes = parsed.notes.map((raw, index) => {
    if (!isRecord(raw)) throw new TipsError('corrupt', `便笺数据第 ${index + 1} 条格式无效`, 500)
    const { id } = raw
    if (typeof id !== 'string' || id === '' || seen.has(id)) {
      throw new TipsError('corrupt', `便笺数据第 ${index + 1} 条 id 无效或重复`, 500)
    }
    // Tolerate older/partial rows and a colour added by a newer build. Keeping
    // the raw colour string means an unrelated edit never destroys it; the
    // Client falls back to the default palette for colours it does not know.
    const title = typeof raw.title === 'string' ? raw.title : '无标题便笺'
    const body = typeof raw.body === 'string' ? raw.body : ''
    const color = typeof raw.color === 'string' && raw.color !== '' ? raw.color : DEFAULT_COLOR
    const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : 0
    const updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt
    seen.add(id)
    return { id, title, body, color, createdAt, updatedAt }
  })
  return notes
}

/** Write one JSON document atomically (temp file + rename). Shared with the desktop state. */
export async function atomicWriteJson(file, document) {
  const dir = path.dirname(file)
  await fs.mkdir(dir, { recursive: true })
  const data = `${JSON.stringify(document, null, 2)}\n`
  const temporary = `${file}.tmp-${process.pid}-${randomUUID()}`
  try {
    await fs.writeFile(temporary, data, 'utf8')
    try {
      await fs.rename(temporary, file)
    } catch (error) {
      // Windows can refuse to replace an existing file while another reader
      // holds it; fall back to unlink + rename and report the original failure.
      if (error?.code !== 'EPERM' && error?.code !== 'EEXIST' && error?.code !== 'EACCES') throw error
      await fs.rm(file, { force: true })
      await fs.rename(temporary, file)
    }
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {})
  }
}

/**
 * Create a note store bound to one JSON file.
 *
 * @param {{ home?: string, filePath?: string, clock?: () => number, id?: () => string }} [options]
 * @returns {{ file: string, list: () => Promise<object[]>, create: (input: object) => Promise<object>, update: (id: string, patch: object, options?: { expectedUpdatedAt?: number }) => Promise<object | null>, remove: (id: string) => Promise<boolean> }}
 */
export function createTipsStore(options = {}) {
  const file = typeof options.filePath === 'string' && options.filePath !== ''
    ? options.filePath
    : notesFilePath(options)
  const clock = typeof options.clock === 'function' ? options.clock : () => Date.now()
  const mintId = typeof options.id === 'function' ? options.id : () => randomUUID()

  let notes = null
  let loading = null
  // Before this process changes the file for the first time, keep the file it
  // loaded as `notes.json.bak`. An upgrade (or a bad write) then still has the
  // pre-update notes to fall back to. Later writes rotate nothing: the backup
  // always describes the wall as it was when this process started.
  let backupDone = false
  // Every mutation waits for the previous one, including its failed writes.
  let chain = Promise.resolve()

  async function load() {
    if (notes !== null) return notes
    if (loading !== null) return loading
    loading = (async () => {
      let text
      try {
        text = await fs.readFile(file, 'utf8')
      } catch (error) {
        if (error?.code === 'ENOENT') {
          notes = []
          return notes
        }
        throw new TipsError('unavailable', `无法读取便笺数据文件：${file}（${error.message}）`, 500)
      }
      notes = parseDocument(text, file)
      return notes
    })().finally(() => { loading = null })
    return loading
  }

  function enqueue(operation) {
    const run = chain.then(operation, operation)
    chain = run.then(() => undefined, () => undefined)
    return run
  }

  async function persist(next) {
    if (!backupDone) {
      try {
        await fs.copyFile(file, `${file}.bak`)
        backupDone = true
      } catch (error) {
        if (error?.code === 'ENOENT') {
          // First run, or the file was removed while the Host was running.
          backupDone = true
        } else {
          throw new TipsError('backup-failed', `无法备份便笺数据：${file}（${error.message}）`, 500)
        }
      }
    }
    await atomicWriteJson(file, { version: VERSION, notes: next })
  }

  async function list() {
    await load()
    return [...notes].sort(byRecency).map(cloneNote)
  }

  function readInput(input) {
    if (!isRecord(input)) throw new TipsError('invalid-body', '请求体必须是一个 JSON 对象')
    return input
  }

  function create(input) {
    return enqueue(async () => {
      const body = readInput(input)
      const title = normalizeTitle(body.title) ?? '无标题便笺'
      const text = normalizeBody(body.body) ?? ''
      const color = normalizeColor(body.color) ?? DEFAULT_COLOR
      await load()
      const now = clock()
      const note = { id: mintId(), title, body: text, color, createdAt: now, updatedAt: now }
      const next = [...notes, note]
      await persist(next)
      notes = next
      return cloneNote(note)
    })
  }

  function update(id, patch, options = {}) {
    return enqueue(async () => {
      if (typeof id !== 'string' || id === '') throw new TipsError('invalid-id', '缺少便笺 id')
      const body = readInput(patch)
      const title = normalizeTitle(body.title)
      const text = normalizeBody(body.body)
      const color = normalizeColor(body.color)
      await load()
      const index = notes.findIndex(note => note.id === id)
      if (index === -1) return null
      const current = notes[index]
      // Optional compare-and-set used by the desktop window editor: refuse to
      // overwrite a note that changed since the edit started. Existing callers
      // pass no options and keep the unconditional behaviour.
      if (options !== null && typeof options === 'object' && options.expectedUpdatedAt !== undefined) {
        if (current.updatedAt !== options.expectedUpdatedAt) {
          throw new TipsError('conflict', '便笺已在其它位置更新，请先载入最新内容', 409)
        }
      }
      const nextNote = {
        ...current,
        ...(title === undefined ? {} : { title }),
        ...(text === undefined ? {} : { body: text }),
        ...(color === undefined ? {} : { color }),
        updatedAt: clock(),
      }
      const next = notes.slice()
      next[index] = nextNote
      await persist(next)
      notes = next
      return cloneNote(nextNote)
    })
  }

  function remove(id) {
    return enqueue(async () => {
      if (typeof id !== 'string' || id === '') throw new TipsError('invalid-id', '缺少便笺 id')
      await load()
      const next = notes.filter(note => note.id !== id)
      if (next.length === notes.length) return false
      await persist(next)
      notes = next
      return true
    })
  }

  return { file, list, create, update, remove }
}
