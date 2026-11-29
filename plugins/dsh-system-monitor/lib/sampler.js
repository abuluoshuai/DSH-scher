/**
 * dsh-system-monitor — one snapshot of the machine the session lives on.
 *
 * The sampler is the only place that knows how fresh a reading may be: several
 * browser tabs poll the same route, and each GPU probe costs a process spawn.
 * A snapshot is therefore cached for `cacheMs` and concurrent callers share one
 * in-flight collection.
 *
 * When dsh-remote is installed and the current session's cwd is a remote mirror,
 * the remote probe wins: the dock must describe the SSH host the agent works on,
 * not the laptop running the browser.
 *
 * @module dsh-system-monitor/sampler
 */

import os from 'node:os'
import { createGpuProbe } from './gpu.js'
import { createCpuMeter, fallbackMemory, readMemory } from './metrics.js'
import { createRemoteProbe } from './remote.js'

/** How long a failed remote attempt is skipped before trying SSH again. */
const REMOTE_MISS_RETRY_MS = 60_000

/** Load averages, which Windows does not provide. */
function loadAverage(platform) {
  if (platform === 'win32') return null
  const values = os.loadavg()
  if (!Array.isArray(values) || values.length === 0) return null
  return values.map((value) => (Number.isFinite(value) ? Math.round(value * 100) / 100 : null))
}

/**
 * Build the sampler for one plugin instance.
 *
 * @param {{ config: { intervalMs: number, cacheMs: number, gpuCacheMs: number,
 *   gpuIndex: number | null, commandTimeoutMs: number },
 *   platform?: string, logger?: { warn?: (message: string) => void },
 *   remoteExec?: Function, sessionCwd?: (sessionId: string) => string }} options
 */
export function createSampler(options) {
  const { config, logger } = options
  const platform = options.platform ?? process.platform
  const cpu = createCpuMeter()
  const gpu = createGpuProbe({
    platform,
    gpuIndex: config.gpuIndex,
    cacheMs: config.gpuCacheMs,
    timeoutMs: config.commandTimeoutMs,
    logger,
  })
  const remote = createRemoteProbe({ exec: options.remoteExec })
  const sessionCwd = typeof options.sessionCwd === 'function' ? options.sessionCwd : () => ''
  const cache = new Map()
  const inflight = new Map()
  const remoteMisses = new Map()

  /** Sample the local Host once; a single failing metric must not fail the rest. */
  async function collectLocal() {
    const [usage, memory, gpuReading] = await Promise.all([
      cpu.sample().catch(() => null),
      readMemory(platform).catch(() => fallbackMemory()),
      gpu.sample(),
    ])
    const cpus = os.cpus()
    const cpuModel = typeof cpus[0]?.model === 'string' ? cpus[0].model.trim() : null
    return {
      at: Date.now(),
      intervalMs: config.intervalMs,
      platform,
      remote: false,
      host: {
        name: os.hostname(),
        arch: process.arch,
        cores: cpus.length,
        cpuModel,
        uptimeMs: Math.round(os.uptime() * 1000),
      },
      cpu: { usage, load: loadAverage(platform) },
      memory,
      gpu: gpuReading,
      gpuError: gpuReading === null ? gpu.lastError() : null,
    }
  }

  /** Try the session's remote host; null means "use the local snapshot". */
  async function collectRemote(sessionId) {
    if (!remote.available() || sessionId === '') return null
    const cwd = sessionCwd(sessionId)
    if (typeof cwd !== 'string' || cwd === '') return null
    const missAt = remoteMisses.get(cwd)
    if (missAt !== undefined && Date.now() - missAt < REMOTE_MISS_RETRY_MS) return null
    try {
      const value = await remote.sample({ cwd, timeoutMs: Math.max(config.commandTimeoutMs, 5000) })
      if (value !== null) {
        remoteMisses.delete(cwd)
        return { ...value, intervalMs: config.intervalMs }
      }
    } catch (error) {
      remoteMisses.set(cwd, Date.now())
      logger?.warn?.(`dsh-system-monitor: 远程采集失败，回退本机：${error?.message ?? error}`)
      return null
    }
    remoteMisses.set(cwd, Date.now())
    return null
  }

  /**
   * @param {{ sessionId?: string }} [request]
   * @returns {Promise<object>} the cached or freshly collected snapshot.
   */
  return {
    async snapshot(request = {}) {
      const sessionId = typeof request.sessionId === 'string' ? request.sessionId : ''
      const key = sessionId === '' ? 'local' : `session:${sessionId}`
      const cached = cache.get(key)
      if (cached !== undefined && Date.now() - cached.at < config.cacheMs) return cached.value
      const running = inflight.get(key)
      if (running !== undefined) return running
      const attempt = (async () => {
        try {
          const remoteValue = sessionId === '' ? null : await collectRemote(sessionId)
          const value = remoteValue ?? (await collectLocal())
          cache.set(key, { at: value.at, value })
          return value
        } finally {
          inflight.delete(key)
        }
      })()
      inflight.set(key, attempt)
      return attempt
    },
  }
}
