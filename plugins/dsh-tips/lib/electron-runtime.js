/**
 * dsh-tips — Electron runtime discovery, on-demand download and Helper launch.
 *
 * The Helper is a separate Electron process. It shares the `$DSH_HOME/electron`
 * cache that dsh-pet already populates (version 45.5.0, downloaded on demand),
 * and can be pointed at any Electron binary with `DSH_TIPS_ELECTRON_PATH`.
 * Nothing here is imported by the browser Client.
 *
 * Environment (all optional):
 *   DSH_TIPS_ELECTRON_PATH        existing Electron executable
 *   DSH_TIPS_ELECTRON_DIR         override the `$DSH_HOME/electron` landing dir
 *   DSH_TIPS_ELECTRON_VERSION     cached/downloaded version (default 45.5.0)
 *   DSH_TIPS_ELECTRON_MIRROR      download mirror (default npmmirror)
 *   DSH_TIPS_ELECTRON_DOWNLOAD_TIMEOUT_MS
 *   DSH_TIPS_ELECTRON_NO_SANDBOX  `1` prepends --no-sandbox
 *   DSH_TIPS_DESKTOP_FORCE        `1` treats a headless Linux box as displayable
 *
 * @module dsh-tips/electron-runtime
 */

import { mkdirSync, readFileSync, statSync } from 'node:fs'
import os from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Electron version shared with the dsh-pet cache. */
export const DEFAULT_ELECTRON_VERSION = '45.5.0'
export const DEFAULT_ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000

/** Helper entry script shipped inside the plugin (`runtime/electron-helper/main.js`). */
export const defaultHelperMain = fileURLToPath(new URL('../runtime/electron-helper/main.js', import.meta.url))
export const defaultHelperDir = dirname(defaultHelperMain)

/** The `$DSH_HOME` used by the desktop half, honouring an injected env for tests. */
export function resolveTipsHome(home = '', env = process.env) {
  if (typeof home === 'string' && home.trim() !== '') return resolve(home.trim())
  const fromEnv = typeof env?.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  if (fromEnv !== '') return resolve(fromEnv)
  return join(os.homedir(), '.dsh')
}

/** Executable name relative to the Electron landing directory, per platform. */
export function electronExecutableName(platform = process.platform) {
  if (platform === 'win32') return 'electron.exe'
  if (platform === 'darwin') return join('Electron.app', 'Contents', 'MacOS', 'Electron')
  return 'electron'
}

/** Directory Electron is unpacked into: `DSH_TIPS_ELECTRON_DIR` or `$DSH_HOME/electron`. */
export function electronLandingDir(options = {}) {
  const env = options.env ?? process.env
  const override = typeof env.DSH_TIPS_ELECTRON_DIR === 'string' ? env.DSH_TIPS_ELECTRON_DIR.trim() : ''
  if (override !== '') return resolve(override)
  return join(resolveTipsHome(options.home, env), 'electron')
}

/** Default Electron executable path for one DSH home. */
export function defaultElectronExe(options = {}) {
  return join(electronLandingDir(options), electronExecutableName(options.platform ?? process.platform))
}

/** Basic file check only: regular, non-empty file. Never executes the candidate. */
export function isNonEmptyFile(file) {
  try {
    const stat = statSync(file)
    return stat.isFile() && stat.size > 0
  } catch {
    return false
  }
}

/**
 * Resolve an Electron executable by priority: explicit candidates →
 * `DSH_TIPS_ELECTRON_PATH` → `$DSH_HOME/electron/<platform exe>`.
 * Does not probe global installs and never touches the DSH installation.
 */
export function resolveElectronPath(options = {}) {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const seen = new Set()
  const list = []
  const push = value => {
    if (typeof value !== 'string' || value === '' || seen.has(value)) return
    seen.add(value)
    list.push(value)
  }
  for (const candidate of options.candidates ?? []) push(candidate)
  push(env.DSH_TIPS_ELECTRON_PATH)
  push(defaultElectronExe({ ...options, platform, env }))
  return list.find(isNonEmptyFile)
}

/**
 * Whether a graphical desktop can exist here. Windows and macOS always can;
 * Linux needs DISPLAY/WAYLAND_DISPLAY (or the explicit force escape hatch).
 */
export function hasGraphicalDisplay(options = {}) {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  if (env.DSH_TIPS_DESKTOP_FORCE === '1') return true
  if (platform === 'win32' || platform === 'darwin') return true
  if (platform === 'linux') return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY)
  return false
}

/** Read the `version` file next to the Electron executable (e.g. `45.5.0`). */
export function readElectronVersion(electronExe) {
  try {
    const version = readFileSync(join(dirname(electronExe), 'version'), 'utf8').trim()
    return /^\d+\.\d+\.\d+/.test(version) ? version : undefined
  } catch {
    return undefined
  }
}

/**
 * Electron launch arguments. Switches MUST precede the app entry because
 * Electron treats everything after the script path as application arguments.
 */
export function helperLaunchArgs(mainPath = defaultHelperMain, options = {}) {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const switches = []
  // Wayland native cannot position/topmost frameless windows reliably; XWayland can.
  if (platform === 'linux' && env.WAYLAND_DISPLAY && env.DISPLAY) switches.push('--ozone-platform=x11')
  if (env.DSH_TIPS_ELECTRON_NO_SANDBOX === '1') switches.push('--no-sandbox')
  return [...switches, mainPath]
}

/**
 * Build the Helper environment: the bridge URL/token, host pid, user-data and
 * poll interval are injected here. `ELECTRON_RUN_AS_NODE` must be REMOVED (not
 * emptied) or Electron starts in plain Node mode and `require('electron')` fails.
 * The token is only ever passed through this env — never argv, files or logs.
 */
export function helperSpawnEnv(options = {}) {
  const env = { ...(options.env ?? process.env) }
  delete env.ELECTRON_RUN_AS_NODE
  const home = resolveTipsHome(options.home, env)
  env.DSH_TIPS_BRIDGE_URL = options.bridgeUrl
  env.DSH_TIPS_BRIDGE_TOKEN = options.token
  env.DSH_TIPS_HOST_PID = String(options.hostPid ?? process.pid)
  env.DSH_TIPS_USER_DATA = join(home, 'dsh-tips', 'helper-profile')
  env.DSH_TIPS_HOME = home
  if (options.pollMs !== undefined) env.DSH_TIPS_POLL_MS = String(options.pollMs)
  for (const [key, value] of Object.entries(options.extra ?? {})) {
    if (value !== undefined) env[key] = String(value)
  }
  return env
}

function envPositiveInt(raw, fallback) {
  const value = Number.parseInt(String(raw ?? ''), 10)
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** Human-readable error for failure paths. */
export class ElectronSetupError extends Error {
  constructor(message, cause) {
    super(message)
    this.name = 'ElectronSetupError'
    this.cause = cause
  }
}

/**
 * Ensure Electron exists under the landing directory, downloading it on demand.
 *
 * Uses `@electron/get` (mirror + sha256 + download cache) and the official
 * `@electron-internal/extract-zip` (pure Node, cross-platform). Both are loaded
 * lazily so a browser-only user never evaluates native modules. The injected
 * `downloadArtifact` / `extractZip` options exist for tests.
 *
 * @returns {Promise<{ exePath: string, downloaded: boolean }>} throws ElectronSetupError.
 */
export async function ensureElectron(options = {}) {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const logger = options.logger ?? console
  const version = options.version || env.DSH_TIPS_ELECTRON_VERSION || DEFAULT_ELECTRON_VERSION
  const mirror = options.mirror || env.DSH_TIPS_ELECTRON_MIRROR || DEFAULT_ELECTRON_MIRROR
  const timeoutMs = options.timeoutMs
    ?? envPositiveInt(env.DSH_TIPS_ELECTRON_DOWNLOAD_TIMEOUT_MS, DEFAULT_DOWNLOAD_TIMEOUT_MS)
  const landing = electronLandingDir({ home: options.home, env, platform })
  const exePath = join(landing, electronExecutableName(platform))
  if (isNonEmptyFile(exePath)) return { exePath, downloaded: false }

  const startedAt = Date.now()
  const log = message => logger?.info?.(`dsh-tips: ${message}`)
  log(`未找到 Electron（${exePath}），开始下载 v${version}（${platform}-${options.arch ?? process.arch}）`)
  try {
    mkdirSync(landing, { recursive: true })
  } catch (error) {
    throw new ElectronSetupError(`无法创建 Electron 目录：${landing}（${error?.message ?? error}）`, error)
  }

  let controller
  let timer
  try {
    controller = new AbortController()
    timer = setTimeout(() => controller.abort(new Error(`download timed out after ${timeoutMs}ms`)), timeoutMs)
    timer.unref?.()
    let nextLogAt = Date.now() + 3000
    const getProgressCallback = async progress => {
      const now = Date.now()
      if (!progress?.total || now < nextLogAt) return
      nextLogAt = now + 3000
      const percent = Math.min(100, Math.floor((progress.transferred / progress.total) * 100))
      log(`Electron 下载 ${percent}%`)
    }

    let downloadArtifact = options.downloadArtifact
    if (typeof downloadArtifact !== 'function') {
      let mod
      try {
        mod = await import('@electron/get')
      } catch (error) {
        throw new ElectronSetupError(`缺少 @electron/get 依赖，无法下载 Electron（${error?.message ?? error}）`, error)
      }
      downloadArtifact = mod.downloadArtifact
    }
    const zipPath = await downloadArtifact({
      version: `v${version}`,
      artifactName: 'electron',
      mirrorOptions: { mirror: mirror.replace(/\/$/, '') + '/' },
      downloadOptions: { signal: controller.signal, quiet: true, getProgressCallback },
    })

    log(`Electron 下载完成（${((Date.now() - startedAt) / 1000).toFixed(1)}s），正在解压到 ${landing}`)
    let extractZip = options.extractZip
    if (typeof extractZip !== 'function') {
      let mod
      try {
        mod = await import('@electron-internal/extract-zip')
      } catch (error) {
        throw new ElectronSetupError(`缺少 @electron-internal/extract-zip 依赖，无法解压 Electron（${error?.message ?? error}）`, error)
      }
      extractZip = mod.default ?? mod
    }
    await extractZip(zipPath, { dir: landing })
    if (!isNonEmptyFile(exePath)) {
      throw new ElectronSetupError(`Electron 解压完成但未找到可执行文件：${exePath}`)
    }
    log(`Electron 就绪（${((Date.now() - startedAt) / 1000).toFixed(1)}s）：${exePath}`)
    return { exePath, downloaded: true }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    if (error instanceof ElectronSetupError) throw error
    throw new ElectronSetupError(
      `Electron 下载或解压失败：${reason}。请检查网络后重试，或设置 DSH_TIPS_ELECTRON_PATH 指向已有的 Electron。`,
      error,
    )
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
