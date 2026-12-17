/**
 * dsh-tips — Desktop sticky-note manager (Host side).
 *
 * Keeps a small, independent state document `$DSH_HOME/dsh-tips/desktop.json`
 * (never inside notes.json):
 *
 *   { "version": 1,
 *     "open": ["note-id", ...],
 *     "windows": { "<noteId>": {
 *         "x": 0, "y": 0, "width": 340, "height": 140,   // active size (current mode)
 *         "mode": "title",                                 // "title" (compact, default) | "full"
 *         "titleWidth": 340, "titleHeight": 140,           // remembered compact size
 *         "fullWidth": 380, "fullHeight": 460,             // remembered full size
 *         "pinned": true, "opacity": 0.68, "focusAt": 0 } } }
 *
 * `x/y` are shared by both modes; `width/height` mirror the active mode's
 * size once the Helper has reported geometry. New notes default to the compact
 * `title` mode (340×140); `pinned` defaults to true, `opacity` to 0.68
 * (0.30–0.95). Legacy v0.2.0 entries (only `width`/`height`) are migrated by
 * treating those as the full-mode size and defaulting `mode` to `title`.
 *
 * The manager owns the Helper lifecycle: it resolves/downloads Electron on
 * demand, starts ONE helper for all pinned notes, exposes a token-protected
 * loopback bridge (`./bridge.js`) for the Helper to poll/report, and stops the
 * helper (plus closes the bridge) when the last note is unpinned or the plugin
 * unloads. The Helper never touches notes.json: edits go through `store.update`.
 *
 * @module dsh-tips/desktop
 */

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { createDesktopBridge } from './bridge.js'
import {
  BOUNDS_LIMIT,
  DEFAULT_MODE,
  DESKTOP_VERSION,
  FULL_MIN_HEIGHT,
  HELPER_IDLE_STOP_MS,
  HELPER_POLL_MS,
  HELPER_READY_TIMEOUT_MS,
  MAX_ID_LENGTH,
  MAX_OPEN_WINDOWS,
  OPACITY_DEFAULT,
  OPACITY_MAX,
  OPACITY_MIN,
  TITLE_DEFAULT_HEIGHT,
  TITLE_DEFAULT_WIDTH,
  TITLE_MIN_HEIGHT,
  WINDOW_DEFAULT_HEIGHT,
  WINDOW_DEFAULT_WIDTH,
  WINDOW_MAX_HEIGHT,
  WINDOW_MAX_WIDTH,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
} from './desktop-limits.js'
import {
  defaultElectronExe,
  defaultHelperMain,
  ensureElectron,
  hasGraphicalDisplay,
  helperLaunchArgs,
  helperSpawnEnv,
  isNonEmptyFile,
  readElectronVersion,
  resolveElectronPath,
} from './electron-runtime.js'
import { MAX_BODY, TipsError, atomicWriteJson, resolveHome } from './store.js'

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const WINDOW_FIELDS = ['x', 'y', 'width', 'height']

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function clone(value) {
  return structuredClone(value)
}

function delay(ms) {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, ms)
    timer.unref?.()
  })
}

function describeExit(code, signal) {
  if (signal) return `signal ${signal}`
  return `exit code ${code === null || code === undefined ? '?' : code}`
}

/** A readable message for a headless/unsupported desktop. */
export function desktopUnavailableMessage(options = {}) {
  const platform = options.platform ?? process.platform
  const detail = platform === 'linux' ? '（未检测到 DISPLAY / WAYLAND_DISPLAY）' : ''
  return `当前环境没有可用的图形桌面${detail}，无法创建桌面便笺窗口`
}

/** Default desktop state file for one Harness home. */
export function desktopFilePath(options = {}) {
  if (typeof options.desktopFile === 'string' && options.desktopFile !== '') return options.desktopFile
  return path.join(resolveHome(options.home), 'dsh-tips', 'desktop.json')
}

/** Validate a note id used by desktop state / bridge payloads. */
export function validateNoteId(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new TipsError('invalid-id', '缺少便笺 id')
  if (value.length > MAX_ID_LENGTH) throw new TipsError('invalid-id', `便笺 id 不能超过 ${MAX_ID_LENGTH} 个字符`)
  if (UNSAFE_KEYS.has(value)) throw new TipsError('invalid-id', '便笺 id 无效')
  return value
}

/** Clamp an opacity to 0.30–0.95 and round to 2 decimals. */
export function normalizeOpacity(value, fallback = OPACITY_DEFAULT) {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.round(clamp(number, OPACITY_MIN, OPACITY_MAX) * 100) / 100
}

/** Display mode normalisation: `title` (compact, default) or `full`. */
export function normalizeMode(value) {
  return value === 'full' ? 'full' : DEFAULT_MODE
}

function clampModeSize(mode, width, height) {
  const minHeight = mode === 'full' ? FULL_MIN_HEIGHT : TITLE_MIN_HEIGHT
  return {
    width: clamp(Math.round(width), WINDOW_MIN_WIDTH, WINDOW_MAX_WIDTH),
    height: clamp(Math.round(height), minHeight, WINDOW_MAX_HEIGHT),
  }
}

/**
 * Normalise one persisted window entry; unknown fields are dropped.
 *
 * v0.2.0 state had only `width/height`. Those become the remembered full-mode
 * size (`fullWidth/fullHeight`); the compact `titleWidth/titleHeight` defaults
 * to 340×140, `mode` defaults to `title`, and the top-level `width/height`
 * always describe the active mode's size (x/y are shared by both modes).
 */
export function normalizeWindowEntry(raw) {
  const source = isRecord(raw) ? raw : {}
  const mode = normalizeMode(source.mode)
  const number = key => (typeof source[key] === 'number' && Number.isFinite(source[key]) ? source[key] : undefined)
  const full = clampModeSize(
    'full',
    number('fullWidth') ?? number('width') ?? WINDOW_DEFAULT_WIDTH,
    number('fullHeight') ?? number('height') ?? WINDOW_DEFAULT_HEIGHT,
  )
  const title = clampModeSize(
    'title',
    number('titleWidth') ?? TITLE_DEFAULT_WIDTH,
    number('titleHeight') ?? TITLE_DEFAULT_HEIGHT,
  )
  const active = mode === 'full' ? full : title
  const entry = {}
  if (number('x') !== undefined && number('y') !== undefined) {
    entry.x = clamp(Math.round(source.x), -BOUNDS_LIMIT, BOUNDS_LIMIT)
    entry.y = clamp(Math.round(source.y), -BOUNDS_LIMIT, BOUNDS_LIMIT)
    entry.width = active.width
    entry.height = active.height
  }
  entry.mode = mode
  entry.titleWidth = title.width
  entry.titleHeight = title.height
  entry.fullWidth = full.width
  entry.fullHeight = full.height
  entry.pinned = typeof source.pinned === 'boolean' ? source.pinned : true
  entry.opacity = normalizeOpacity(source.opacity)
  if (typeof source.focusAt === 'number' && Number.isFinite(source.focusAt)) entry.focusAt = source.focusAt
  return entry
}

/** Empty v1 desktop state. */
export function createEmptyDesktopState() {
  return { version: DESKTOP_VERSION, open: [], windows: {} }
}

/**
 * Parse and normalise `desktop.json`. Throws on malformed JSON / unsupported
 * version; individual invalid window entries are repaired to safe defaults.
 */
export function parseDesktopState(text) {
  let parsed
  try {
    parsed = JSON.parse(String(text))
  } catch (error) {
    throw new Error(`desktop.json 不是合法 JSON：${error?.message ?? error}`)
  }
  if (!isRecord(parsed)) throw new Error('desktop.json 必须是 JSON 对象')
  const version = parsed.version === undefined ? DESKTOP_VERSION : parsed.version
  if (version !== DESKTOP_VERSION) throw new Error(`不支持的桌面状态版本：${String(version)}`)
  if (!Array.isArray(parsed.open)) throw new Error('desktop.json 缺少 open 数组')
  const rawWindows = isRecord(parsed.windows) ? parsed.windows : {}
  const open = []
  const seen = new Set()
  for (const value of parsed.open) {
    if (typeof value !== 'string' || value.trim() === '' || value.length > MAX_ID_LENGTH) continue
    if (UNSAFE_KEYS.has(value) || seen.has(value)) continue
    seen.add(value)
    open.push(value)
    if (open.length >= MAX_OPEN_WINDOWS) break
  }
  const windows = {}
  let migrated = parsed.version === undefined
  for (const id of open) {
    const rawEntry = Object.hasOwn(rawWindows, id) ? rawWindows[id] : undefined
    if (
      !isRecord(rawEntry) ||
      !Object.hasOwn(rawEntry, 'mode') ||
      !Object.hasOwn(rawEntry, 'titleWidth') ||
      !Object.hasOwn(rawEntry, 'fullWidth')
    ) {
      migrated = true
    }
    windows[id] = normalizeWindowEntry(rawEntry)
  }
  const state = { version: DESKTOP_VERSION, open, windows }
  // Non-enumerable: tells the manager to persist the migrated shape, without
  // changing what JSON.stringify/deepEqual see.
  if (migrated) Object.defineProperty(state, 'migrated', { value: true, enumerable: false })
  return state
}

/**
 * Validate a window report from the Helper. Returns `{closed:true}` or
 * `{closed:false, fields}` with numbers clamped to their allowed ranges.
 */
export function normalizeWindowPatch(patch) {
  if (!isRecord(patch)) throw new TipsError('invalid-window', '窗口更新必须是 JSON 对象')
  if (patch.closed === true) return { closed: true }
  if (patch.closed !== undefined && typeof patch.closed !== 'boolean') {
    throw new TipsError('invalid-window', 'closed 必须是布尔值')
  }
  const fields = {}
  if (patch.mode !== undefined) {
    if (patch.mode !== 'title' && patch.mode !== 'full') {
      throw new TipsError('invalid-window', "mode 只能是 'title' 或 'full'")
    }
    fields.mode = patch.mode
  }
  if (patch.pinned !== undefined) {
    if (typeof patch.pinned !== 'boolean') throw new TipsError('invalid-window', 'pinned 必须是布尔值')
    fields.pinned = patch.pinned
  }
  if (patch.opacity !== undefined) {
    if (typeof patch.opacity !== 'number' || !Number.isFinite(patch.opacity)) {
      throw new TipsError('invalid-window', 'opacity 必须是数字')
    }
    fields.opacity = normalizeOpacity(patch.opacity)
  }
  const present = WINDOW_FIELDS.filter(key => patch[key] !== undefined)
  if (present.length > 0) {
    if (present.length !== WINDOW_FIELDS.length) {
      throw new TipsError('invalid-window', '窗口位置与尺寸必须同时提供')
    }
    for (const key of WINDOW_FIELDS) {
      if (typeof patch[key] !== 'number' || !Number.isFinite(patch[key])) {
        throw new TipsError('invalid-window', `窗口字段 ${key} 必须是数字`)
      }
    }
    fields.x = clamp(Math.round(patch.x), -BOUNDS_LIMIT, BOUNDS_LIMIT)
    fields.y = clamp(Math.round(patch.y), -BOUNDS_LIMIT, BOUNDS_LIMIT)
    fields.width = clamp(Math.round(patch.width), WINDOW_MIN_WIDTH, WINDOW_MAX_WIDTH)
    fields.height = clamp(Math.round(patch.height), WINDOW_MIN_HEIGHT, WINDOW_MAX_HEIGHT)
  }
  if (Object.keys(fields).length === 0) throw new TipsError('invalid-window', '没有可更新的窗口字段')
  return { closed: false, fields }
}

class ElectronMissingError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ElectronMissingError'
    this.code = 'electron-missing'
  }
}

function describeError(error) {
  if (error instanceof Error && typeof error.message === 'string' && error.message !== '') return error.message
  return String(error)
}

/**
 * Create the desktop manager for one dsh-tips home.
 *
 * @param {object} options
 * @param {ReturnType<import('./store.js').createTipsStore>} options.store
 * @param {string} [options.home] - DSH home (or injected temp home in tests).
 * @param {string} [options.desktopFile] - explicit desktop.json path (tests).
 * @param {object} [options.logger] - ctx.logger-like object.
 * @param {object} [options.env] - environment (defaults to process.env).
 * @param {string} [options.platform] - platform override (tests).
 * @param {string} [options.electronPath] - explicit Electron candidate.
 * @param {{ command: string, args?: string[] }} [options.launch] - override the helper command (tests).
 * @param {string} [options.helperMainPath] - helper entry override.
 * @param {Record<string, string|undefined>} [options.helperEnv] - extra helper env (tests/smoke).
 * @param {Function} [options.spawnProcess] - spawn injection (tests).
 * @param {Function} [options.resolveElectron] - resolver injection (tests).
 * @param {Function} [options.ensureElectron] - downloader injection (tests).
 * @param {Function} [options.hasDisplay] - display check injection (tests).
 * @param {Function} [options.onSpawn] - called with the ChildProcess after spawn.
 * @param {Function} [options.clock] - clock injection for focusAt.
 * @param {number} [options.pollMs]
 * @param {number} [options.idleStopMs]
 * @param {number} [options.readyTimeoutMs]
 */
export function createDesktopManager(options = {}) {
  const store = options.store
  if (store === null || typeof store !== 'object' || typeof store.list !== 'function' || typeof store.update !== 'function') {
    throw new Error('dsh-tips desktop: a note store is required')
  }
  const logger = options.logger ?? console
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const home = typeof options.home === 'string' && options.home.trim() !== '' ? options.home.trim() : ''
  const resolvedHome = resolveHome(home)
  const file = desktopFilePath({ home, desktopFile: options.desktopFile })
  const spawnProcess = typeof options.spawnProcess === 'function' ? options.spawnProcess : spawn
  const clock = typeof options.clock === 'function' ? options.clock : () => Date.now()
  const pollMs = Number.isFinite(options.pollMs) && options.pollMs >= 100 ? Math.round(options.pollMs) : HELPER_POLL_MS
  const idleStopMs = Number.isFinite(options.idleStopMs) && options.idleStopMs >= 0
    ? Math.round(options.idleStopMs)
    : HELPER_IDLE_STOP_MS
  const readyTimeoutMs = Number.isFinite(options.readyTimeoutMs) && options.readyTimeoutMs >= 100
    ? Math.round(options.readyTimeoutMs)
    : HELPER_READY_TIMEOUT_MS
  const hasDisplay = typeof options.hasDisplay === 'function'
    ? options.hasDisplay
    : () => hasGraphicalDisplay({ env, platform })
  const resolveElectronFn = typeof options.resolveElectron === 'function'
    ? options.resolveElectron
    : () => resolveElectronPath({
        candidates: typeof options.electronPath === 'string' && options.electronPath !== '' ? [options.electronPath] : [],
        home,
        env,
        platform,
      })
  const ensureElectronFn = typeof options.ensureElectron === 'function'
    ? options.ensureElectron
    : (overrides = {}) => ensureElectron({ home, env, platform, logger, ...overrides })
  const helperMainPath = typeof options.helperMainPath === 'string' && options.helperMainPath !== ''
    ? options.helperMainPath
    : defaultHelperMain
  const helperEnvExtra = isRecord(options.helperEnv) ? options.helperEnv : {}

  // ── state ────────────────────────────────────────────────────────────────
  let state = null
  let loaded = false
  let loading = null
  let chain = Promise.resolve()
  let lastFocusAt = 0
  let needsMigrationSave = false

  // ── helper / bridge ──────────────────────────────────────────────────────
  let bridge = null
  let token = ''
  let child = null
  let helperPidValue = null
  let helperReady = false
  let starting = null
  let startingAllowDownload = false
  let stopping = null
  let readyWaiter = null
  let readyTimer = null
  let idleTimer = null
  let activeOpens = 0
  let disposed = false
  let lastError = ''
  const stoppingChildren = new Set()

  function maxFocusAt(current) {
    let max = 0
    for (const entry of Object.values(current.windows ?? {})) {
      if (typeof entry.focusAt === 'number' && entry.focusAt > max) max = entry.focusAt
    }
    return max
  }

  function nextFocusAt() {
    lastFocusAt = Math.max(clock(), lastFocusAt + 1)
    return lastFocusAt
  }

  async function loadState() {
    if (loaded) return state
    if (loading !== null) return loading
    loading = (async () => {
      let text
      try {
        text = await fs.readFile(file, 'utf8')
      } catch (error) {
        if (error?.code === 'ENOENT') {
          state = createEmptyDesktopState()
          loaded = true
          return state
        }
        throw new TipsError('unavailable', `无法读取桌面状态文件：${file}（${error?.message ?? error}）`, 500)
      }
      try {
        state = parseDesktopState(text)
        if (state.migrated === true) needsMigrationSave = true
      } catch (error) {
        logger.warn?.(`dsh-tips: 桌面状态文件无效，已按空状态处理（不会影响便笺）：${error?.message ?? error}`)
        state = createEmptyDesktopState()
      }
      loaded = true
      lastFocusAt = maxFocusAt(state)
      return state
    })().finally(() => {
      loading = null
    })
    return loading
  }

  async function saveState(next) {
    try {
      await atomicWriteJson(file, next)
      needsMigrationSave = false
    } catch (error) {
      throw new TipsError('unavailable', `无法保存桌面状态文件：${file}（${error?.message ?? error}）`, 500)
    }
  }

  function enqueue(operation) {
    const run = chain.then(operation, operation)
    chain = run.then(() => undefined, () => undefined)
    return run
  }

  /** Serialised state mutation: a failed validation or write leaves state unchanged. */
  function mutateState(mutator) {
    return enqueue(async () => {
      await loadState()
      const before = clone(state)
      try {
        const result = await mutator(state)
        await saveState(state)
        lastFocusAt = Math.max(lastFocusAt, maxFocusAt(state))
        return result
      } catch (error) {
        state = before
        throw error
      }
    })
  }

  /** Like mutateState, but skips the disk write when nothing actually changed. */
  function mutateStateIfChanged(mutator) {
    return enqueue(async () => {
      await loadState()
      const before = clone(state)
      let result
      try {
        result = await mutator(state)
      } catch (error) {
        state = before
        throw error
      }
      if (JSON.stringify(state) === JSON.stringify(before)) {
        state = before
        return { changed: false, result }
      }
      try {
        await saveState(state)
      } catch (error) {
        state = before
        throw error
      }
      lastFocusAt = Math.max(lastFocusAt, maxFocusAt(state))
      return { changed: true, result }
    })
  }

  /** Current state after all queued mutations have settled. */
  async function snapshot() {
    await loadState()
    await chain
    return clone(state)
  }

  /** Drop open entries whose note no longer exists (deleted outside the routes, etc.). */
  function reconcileWithNotes() {
    return enqueue(async () => {
      await loadState()
      let notes
      try {
        notes = await store.list()
      } catch (error) {
        throw error instanceof TipsError
          ? error
          : new TipsError('unavailable', `无法读取便笺列表：${error?.message ?? error}`, 500)
      }
      const existing = new Set(notes.filter(note => note !== null && typeof note === 'object' && typeof note.id === 'string').map(note => note.id))
      const nextOpen = state.open.filter(id => existing.has(id))
      const nextWindows = {}
      for (const id of nextOpen) nextWindows[id] = state.windows[id] ?? normalizeWindowEntry(undefined)
      const next = { version: DESKTOP_VERSION, open: nextOpen, windows: nextWindows }
      const cleaned = JSON.stringify(next) !== JSON.stringify(state)
      if (cleaned || needsMigrationSave) {
        const before = state
        state = next
        try {
          await saveState(state)
        } catch (error) {
          state = before
          throw error
        }
        lastFocusAt = Math.max(lastFocusAt, maxFocusAt(state))
        if (cleaned) logger.info?.(`dsh-tips: 已清理失效的桌面便笺记录（剩余 ${nextOpen.length} 篇）`)
        else logger.info?.('dsh-tips: 已把旧桌面状态文件迁移为 mode/分模式尺寸格式')
      }
      // If reconciliation emptied the desktop (e.g. notes were deleted outside
      // the DELETE route), do not leave an idle Helper behind.
      if (state.open.length === 0) scheduleIdleStopIfIdle()
      return clone(state)
    })
  }

  // ── helper lifecycle ─────────────────────────────────────────────────────

  function clearIdleTimer() {
    if (idleTimer !== null) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
  }

  function settleReady(error, value) {
    if (readyWaiter === null) return
    const waiter = readyWaiter
    readyWaiter = null
    if (readyTimer !== null) {
      clearTimeout(readyTimer)
      readyTimer = null
    }
    if (error) waiter.reject(error)
    else waiter.resolve(value)
  }

  async function closeBridge() {
    const current = bridge
    bridge = null
    token = ''
    if (current === null) return
    try {
      await current.close()
    } catch {
      /* closing is best effort */
    }
  }

  function waitForChildExit(proc, timeoutMs) {
    if (proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve(true)
    return new Promise(resolve => {
      let done = false
      const finish = value => {
        if (done) return
        done = true
        clearTimeout(timer)
        proc.removeListener?.('exit', onExit)
        resolve(value)
      }
      const onExit = () => finish(true)
      proc.once('exit', onExit)
      const timer = setTimeout(() => finish(proc.exitCode !== null || proc.signalCode !== null), timeoutMs)
      timer.unref?.()
    })
  }

  function attachOutput(proc, stream, label) {
    let buffer = ''
    stream?.on?.('data', chunk => {
      buffer += String(chunk)
      if (buffer.length > 32_000 && buffer.indexOf('\n') === -1) buffer = buffer.slice(-16_000)
      let newline = buffer.indexOf('\n')
      while (newline !== -1) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        newline = buffer.indexOf('\n')
        if (line === '') continue
        if (line.startsWith('[dsh-tips-helper]') || line.startsWith('[dsh-tips-smoke]')) {
          if (/error|失败|warn/i.test(line)) logger.warn?.(line)
          else logger.info?.(line)
        } else {
          logger.debug?.(`[dsh-tips electron ${label}] ${line}`)
        }
      }
    })
    stream?.on?.('error', () => {})
  }

  function handleChildGone(proc, code, signal, spawnError) {
    if (child !== proc) return
    child = null
    helperPidValue = null
    helperReady = false
    const expected = stoppingChildren.has(proc) || disposed
    if (readyWaiter !== null) {
      const message = spawnError
        ? `桌面 Helper 启动失败：${spawnError.message}`
        : code === 0 && !signal && !expected
          ? '桌面 Helper 未能启动（可能已有另一个 Helper 实例在运行）'
        : `桌面 Helper 在就绪前退出（${describeExit(code, signal)}）`
      settleReady(new Error(message))
    }
    void closeBridge()
    const cleanExit = code === 0 && !signal
    if (expected || cleanExit) {
      if (!disposed) logger.info?.(`dsh-tips: 桌面便笺 Helper 已退出（${describeExit(code, signal)}）`)
      return
    }
    const message = spawnError
      ? `桌面 Helper 启动失败：${spawnError.message}`
      : `桌面 Helper 意外退出（${describeExit(code, signal)}），可重新点击“钉到桌面”重试`
    lastError = message
    logger.warn?.(`dsh-tips: ${message}`)
  }

  async function stopFailedChild(proc) {
    if (child === proc) {
      child = null
      helperPidValue = null
      helperReady = false
    }
    if (proc.pid !== undefined && proc.exitCode === null && proc.signalCode === null) {
      stoppingChildren.add(proc)
      try {
        proc.kill()
      } catch {
        /* already gone */
      }
      const exited = await waitForChildExit(proc, 800)
      if (!exited) {
        try {
          proc.kill('SIGKILL')
        } catch {
          /* already gone */
        }
        await waitForChildExit(proc, 500)
      }
      stoppingChildren.delete(proc)
    }
    await closeBridge()
  }

  async function startHelper({ allowDownload }) {
    if (disposed) throw new Error('桌面便笺已停用')
    clearIdleTimer()
    // Never let a stale child survive a new launch.
    if (child !== null) {
      try {
        child.kill()
      } catch {
        /* ignore */
      }
      child = null
      helperPidValue = null
      helperReady = false
    }
    let command
    let args
    let identity = ''
    if (isRecord(options.launch) && typeof options.launch.command === 'string' && options.launch.command !== '') {
      command = options.launch.command
      args = Array.isArray(options.launch.args) ? [...options.launch.args] : []
    } else {
      let exePath = resolveElectronFn()
      if (!exePath) {
        if (!allowDownload) {
          throw new ElectronMissingError(
            `未找到 Electron 运行时（缓存路径 ${defaultElectronExe({ home, env, platform })}）。首次钉到桌面时会自动下载，或设置 DSH_TIPS_ELECTRON_PATH。`,
          )
        }
        logger.info?.('dsh-tips: 未找到 Electron，开始按需下载（仅首次需要，请稍候）')
        const ensured = await ensureElectronFn({ home, env, platform, logger })
        if (disposed) throw new Error('桌面便笺已停用')
        exePath = typeof ensured === 'string' ? ensured : ensured?.exePath
      }
      if (typeof exePath !== 'string' || !isNonEmptyFile(exePath)) {
        throw new Error(`Electron 可执行文件不存在：${String(exePath ?? '')}`)
      }
      command = exePath
      args = helperLaunchArgs(helperMainPath, { env, platform })
      const version = readElectronVersion(exePath)
      identity = ` · electron=${exePath}${version ? ` (${version})` : ''}`
    }
    if (disposed) throw new Error('桌面便笺已停用')

    if (bridge === null) {
      const nextToken = randomBytes(32).toString('hex')
      const instance = createDesktopBridge({
        token: nextToken,
        logger,
        handlers: {
          bootstrap: () => bootstrap(),
          window: body => updateWindow(body),
          note: body => saveNote(body),
          ready: body => handleReady(body),
        },
      })
      try {
        await instance.start()
      } catch (error) {
        await instance.close().catch(() => {})
        throw new Error(`无法启动本机桌面桥接服务：${describeError(error)}`)
      }
      if (disposed) {
        await instance.close().catch(() => {})
        throw new Error('桌面便笺已停用')
      }
      bridge = instance
      token = nextToken
    }

    const childEnv = helperSpawnEnv({
      env,
      home: resolvedHome,
      bridgeUrl: bridge.url,
      token,
      hostPid: process.pid,
      pollMs,
      extra: helperEnvExtra,
    })
    try {
      await fs.mkdir(path.join(resolvedHome, 'dsh-tips'), { recursive: true })
    } catch {
      /* Electron's userData setup has its own fallbacks; spawn will report a hard failure */
    }
    logger.info?.(`dsh-tips: 正在启动桌面便笺 Helper${identity}`)
    let proc
    try {
      proc = spawnProcess(command, args, {
        cwd: resolvedHome,
        env: childEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (error) {
      await closeBridge()
      throw new Error(`无法启动桌面 Helper：${describeError(error)}`)
    }

    child = proc
    helperPidValue = proc.pid ?? null
    helperReady = false
    attachOutput(proc, proc.stdout, 'stdout')
    attachOutput(proc, proc.stderr, 'stderr')
    options.onSpawn?.(proc)

    const readyPromise = new Promise((resolve, reject) => {
      readyWaiter = { resolve, reject }
    })
    readyTimer = setTimeout(() => {
      settleReady(new Error(`桌面 Helper 启动超时（${Math.round(readyTimeoutMs / 1000)} 秒），请稍后重试`))
      try {
        proc.kill()
      } catch {
        /* already gone */
      }
    }, readyTimeoutMs)
    readyTimer.unref?.()

    proc.once('error', error => {
      handleChildGone(proc, null, null, error)
    })
    proc.once('exit', (code, signal) => {
      handleChildGone(proc, code, signal, null)
    })

    try {
      await readyPromise
    } catch (error) {
      await stopFailedChild(proc)
      throw error
    }
    if (disposed) {
      await stopFailedChild(proc)
      throw new Error('桌面便笺已停用')
    }
    logger.info?.(`dsh-tips: 桌面便笺 Helper 已就绪（PID ${proc.pid ?? '?'}）`)
  }

  function ensureHelper(allowDownload) {
    if (disposed) return Promise.reject(new Error('桌面便笺已停用'))
    if (child !== null && helperReady) return Promise.resolve()
    if (stopping !== null) {
      return stopping.catch(() => {}).then(() => ensureHelper(allowDownload))
    }
    if (starting !== null) {
      if (allowDownload && !startingAllowDownload) {
        return starting.catch(() => {}).then(() => ensureHelper(true))
      }
      return starting
    }
    clearIdleTimer()
    startingAllowDownload = allowDownload
    let run
    run = startHelper({ allowDownload }).finally(() => {
      if (starting === run) {
        starting = null
        startingAllowDownload = false
      }
    })
    starting = run
    return run
  }

  async function stopHelper(reason = 'idle') {
    clearIdleTimer()
    if (stopping !== null) return stopping
    if (readyWaiter !== null) settleReady(new Error('桌面 Helper 已停止'))
    const proc = child
    const work = (async () => {
      if (proc !== null && proc.pid !== undefined) {
        stoppingChildren.add(proc)
        try {
          proc.kill()
        } catch {
          /* already gone */
        }
        const exited = await waitForChildExit(proc, 1500)
        if (!exited) {
          try {
            proc.kill('SIGKILL')
          } catch {
            /* already gone */
          }
          await waitForChildExit(proc, 800)
        }
        stoppingChildren.delete(proc)
        if (child === proc) {
          child = null
          helperPidValue = null
          helperReady = false
        }
      }
      await closeBridge()
      if (!disposed) logger.info?.(`dsh-tips: 桌面便笺 Helper 已停止（${reason}）`)
    })()
    let tracked
    tracked = work.finally(() => {
      if (stopping === tracked) stopping = null
    })
    stopping = tracked
    try {
      await tracked
    } catch {
      /* stopping is best effort */
    }
  }

  function scheduleIdleStopIfIdle() {
    if (disposed) return
    if (activeOpens > 0 || starting !== null || stopping !== null) return
    if (state === null || state.open.length > 0) return
    if (child === null && bridge === null) return
    if (idleTimer !== null) return
    idleTimer = setTimeout(() => {
      idleTimer = null
      void idleStopNow()
    }, idleStopMs)
    idleTimer.unref?.()
  }

  async function idleStopNow() {
    if (disposed || activeOpens > 0 || starting !== null) return
    let current
    try {
      current = await snapshot()
    } catch {
      return
    }
    if (current.open.length > 0) return
    logger.info?.('dsh-tips: 没有便笺留在桌面，停止 Helper')
    await stopHelper('idle')
  }

  // ── bridge handlers ──────────────────────────────────────────────────────

  /** `/ready`: the Helper reached Electron's ready state. */
  function handleReady() {
    if (disposed || child === null) return { ready: false }
    if (readyWaiter !== null) {
      helperReady = true
      lastError = ''
      settleReady(null, { pid: helperPidValue })
    }
    return { ready: true }
  }

  /** `GET /bootstrap`: only the open notes' content plus window state. */
  async function bootstrap() {
    const current = await reconcileWithNotes()
    if (current.open.length === 0) return { notes: [], open: [], windows: {} }
    const allNotes = await store.list()
    const byId = new Map(allNotes.map(note => [note.id, note]))
    const notes = []
    const open = []
    const windows = {}
    for (const id of current.open) {
      const note = byId.get(id)
      if (note === undefined) continue
      open.push(id)
      notes.push({ id: note.id, title: note.title, body: note.body, color: note.color, updatedAt: note.updatedAt })
      windows[id] = clone(current.windows[id] ?? normalizeWindowEntry(undefined))
    }
    return { notes, open, windows }
  }

  /** `POST /window`: bounds/pin/opacity reports and window-close requests. */
  async function updateWindow(patch) {
    if (!isRecord(patch)) throw new TipsError('invalid-window', '窗口更新必须是 JSON 对象')
    const noteId = validateNoteId(patch.id)
    const normalized = normalizeWindowPatch(patch)
    if (normalized.closed) return closeNote(noteId)
    const updated = await mutateState(draft => {
      if (!draft.open.includes(noteId) || !Object.hasOwn(draft.windows, noteId)) {
        throw new TipsError('not-open', '该便笺当前不在桌面显示', 409)
      }
      const current = draft.windows[noteId]
      const fields = { ...normalized.fields }
      const nextMode = fields.mode ?? current.mode ?? DEFAULT_MODE
      // A geometry report describes the active mode's window: remember it as
      // that mode's size so switching later restores each mode's own size.
      if (WINDOW_FIELDS.every(key => fields[key] !== undefined)) {
        if (nextMode === 'full') {
          fields.fullWidth = fields.width
          fields.fullHeight = fields.height
        } else {
          fields.titleWidth = fields.width
          fields.titleHeight = fields.height
        }
      }
      const merged = { ...current, ...fields }
      draft.windows[noteId] = normalizeWindowEntry(merged)
      return clone(draft.windows[noteId])
    })
    return { id: noteId, open: true, window: updated }
  }

  /** `POST /note`: save a desktop edit through the note store (backup/atomic semantics kept). */
  async function saveNote(payload) {
    if (!isRecord(payload)) throw new TipsError('invalid-body', '请求体必须是一个 JSON 对象')
    const noteId = validateNoteId(payload.id)
    const patch = {}
    if (payload.title !== undefined) {
      if (typeof payload.title !== 'string') throw new TipsError('invalid-title', '标题必须是文本')
      patch.title = payload.title
    }
    if (payload.body !== undefined) {
      if (typeof payload.body !== 'string') throw new TipsError('invalid-body', '正文必须是文本')
      if (payload.body.length > MAX_BODY) throw new TipsError('invalid-body', `正文不能超过 ${MAX_BODY} 个字符`)
      patch.body = payload.body
    }
    if (Object.keys(patch).length === 0) throw new TipsError('invalid-body', '没有可保存的内容')
    let expectedUpdatedAt
    if (payload.baseUpdatedAt !== undefined && payload.baseUpdatedAt !== null) {
      if (typeof payload.baseUpdatedAt !== 'number' || !Number.isFinite(payload.baseUpdatedAt)) {
        throw new TipsError('invalid-body', 'baseUpdatedAt 必须是数字')
      }
      expectedUpdatedAt = payload.baseUpdatedAt
    }
    let note
    try {
      note = await store.update(
        noteId,
        patch,
        expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt },
      )
    } catch (error) {
      if (error instanceof TipsError && error.code === 'conflict') {
        let latest = null
        try {
          latest = (await store.list()).find(item => item.id === noteId) ?? null
        } catch {
          /* the conflict still stands without the latest body */
        }
        const wrapped = new TipsError('conflict', '便笺已在 DSH 或其它窗口更新，请先载入最新内容', 409)
        wrapped.extra = latest === null ? {} : { latest }
        throw wrapped
      }
      throw error
    }
    if (note === null) throw new TipsError('not-found', '便笺不存在或已被删除', 404)
    logger.info?.(`dsh-tips: 桌面窗口保存了便笺 ${noteId}`)
    return { note }
  }

  // ── public API ───────────────────────────────────────────────────────────

  /** `GET /api/dsh-tips/desktop` → `{ open, available, error? }`. */
  async function status() {
    if (disposed) return { open: [], available: false, error: '桌面便笺已停用' }
    const display = hasDisplay()
    let current
    try {
      current = await reconcileWithNotes()
    } catch (error) {
      const message = describeError(error)
      logger.warn?.(`dsh-tips: 读取桌面状态失败：${message}`)
      return { open: [], available: display, error: message }
    }
    const value = { open: [...current.open], available: display }
    const message = !display ? desktopUnavailableMessage({ platform }) : lastError
    if (message) value.error = message
    return value
  }

  /** Pin a note to the desktop (starts the Helper on demand). */
  async function openNote(id) {
    if (disposed) throw new TipsError('desktop-unavailable', '桌面便笺已停用', 503)
    const noteId = validateNoteId(id)
    const notes = await store.list()
    if (!notes.some(note => note.id === noteId)) throw new TipsError('not-found', '便笺不存在或已被删除', 404)
    if (!hasDisplay()) {
      lastError = desktopUnavailableMessage({ platform })
      throw new TipsError('desktop-unavailable', lastError, 503)
    }
    let before
    try {
      before = await reconcileWithNotes()
    } catch (error) {
      throw error instanceof TipsError ? error : new TipsError('unavailable', describeError(error), 500)
    }
    if (!before.open.includes(noteId) && before.open.length >= MAX_OPEN_WINDOWS) {
      throw new TipsError('too-many', `桌面最多同时显示 ${MAX_OPEN_WINDOWS} 篇便笺`, 409)
    }
    activeOpens += 1
    clearIdleTimer()
    let helperOk = false
    try {
      await ensureHelper(true)
      helperOk = true
    } catch (error) {
      const message = describeError(error)
      lastError = message
      logger.warn?.(`dsh-tips: 桌面便笺启动失败：${message}`)
      throw new TipsError('desktop-unavailable', message, 503)
    } finally {
      activeOpens -= 1
      if (!helperOk && !disposed) scheduleIdleStopIfIdle()
    }
    try {
      await mutateState(draft => {
        if (!draft.open.includes(noteId)) draft.open.push(noteId)
        const existing = draft.windows[noteId] ?? normalizeWindowEntry(undefined)
        draft.windows[noteId] = normalizeWindowEntry({ ...existing, focusAt: nextFocusAt() })
      })
    } catch (error) {
      if (!disposed) scheduleIdleStopIfIdle()
      if (error instanceof TipsError) throw error
      throw new TipsError('unavailable', `无法保存桌面状态：${describeError(error)}`, 500)
    }
    lastError = ''
    clearIdleTimer()
    logger.info?.(`dsh-tips: 便笺已钉到桌面（${noteId}）`)
    return { id: noteId, open: true }
  }

  /** Unpin a note; the Helper closes its window on the next poll. Idempotent. */
  async function closeNote(id) {
    const noteId = validateNoteId(id)
    let wasOpen = false
    try {
      const outcome = await mutateStateIfChanged(draft => {
        wasOpen = draft.open.includes(noteId)
        if (wasOpen) draft.open = draft.open.filter(item => item !== noteId)
        if (Object.hasOwn(draft.windows, noteId)) delete draft.windows[noteId]
        return wasOpen
      })
      wasOpen = outcome.changed && wasOpen
    } catch (error) {
      if (error instanceof TipsError) throw error
      throw new TipsError('unavailable', `无法保存桌面状态：${describeError(error)}`, 500)
    }
    if (wasOpen) logger.info?.(`dsh-tips: 便笺已从桌面移除（${noteId}）`)
    scheduleIdleStopIfIdle()
    return { id: noteId, open: false }
  }

  /** Clean desktop state after a note is deleted (called by the notes DELETE route). */
  async function forgetNote(id) {
    if (disposed) return false
    const noteId = validateNoteId(id)
    let had = false
    try {
      const outcome = await mutateStateIfChanged(draft => {
        const hadOpen = draft.open.includes(noteId)
        const hadWindow = Object.hasOwn(draft.windows, noteId)
        if (hadOpen) draft.open = draft.open.filter(item => item !== noteId)
        if (hadWindow) delete draft.windows[noteId]
        had = hadOpen || hadWindow
        return had
      })
      return outcome.changed && had
    } finally {
      scheduleIdleStopIfIdle()
    }
  }

  /**
   * Restore pinned notes when the plugin starts. Never blocks DSH startup and
   * never downloads Electron here: if the runtime is missing, the state stays
   * and the user's next "pin to desktop" action triggers the download.
   */
  async function restore() {
    if (disposed) return { started: false }
    let current
    try {
      current = await reconcileWithNotes()
    } catch (error) {
      lastError = describeError(error)
      logger.warn?.(`dsh-tips: 启动时读取桌面状态失败（不影响 DSH）：${lastError}`)
      return { started: false }
    }
    if (current.open.length === 0) return { started: false }
    if (!hasDisplay()) {
      lastError = desktopUnavailableMessage({ platform })
      logger.warn?.(`dsh-tips: ${lastError}；已保留 ${current.open.length} 篇桌面便笺记录`)
      return { started: false }
    }
    try {
      await ensureHelper(false)
    } catch (error) {
      lastError = describeError(error)
      logger.warn?.(`dsh-tips: 启动时恢复桌面便笺失败（不影响 DSH）：${lastError}`)
      return { started: false }
    }
    logger.info?.(`dsh-tips: 已恢复 ${current.open.length} 篇桌面便笺`)
    return { started: true }
  }

  /** Stop the Helper and close the bridge; safe to call repeatedly. */
  async function dispose() {
    if (disposed) {
      await Promise.race([Promise.allSettled([starting, stopping]), delay(1000)])
      return
    }
    disposed = true
    clearIdleTimer()
    if (readyWaiter !== null) settleReady(new Error('桌面便笺已停用'))
    try {
      await stopHelper('dispose')
    } catch {
      /* best effort */
    }
    // An in-flight Electron download must not hold up plugin unload; it checks
    // `disposed` at its next boundary and cleans up after itself.
    await Promise.race([Promise.allSettled([starting, stopping]), delay(1500)])
  }

  /** Read the persisted state (diagnostics / tests). */
  async function readState() {
    return snapshot()
  }

  return {
    file,
    home: resolvedHome,
    status,
    openNote,
    closeNote,
    forgetNote,
    restore,
    dispose,
    updateWindow,
    saveNote,
    bootstrap,
    readState,
    helperPid: () => helperPidValue,
    isHelperRunning: () => child !== null && helperReady,
    desktopAvailable: () => hasDisplay(),
  }
}
