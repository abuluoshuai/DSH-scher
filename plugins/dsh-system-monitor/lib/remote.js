/**
 * dsh-system-monitor — remote host probes through dsh-remote.
 *
 * The sampler cannot assume the Host's own `/proc`, `ioreg`, or `nvidia-smi`
 * describes a remote SSH workspace. It asks dshRemote to run one POSIX shell
 * report on the machine bound to the current session.
 *
 * The report is deliberately one exec: SSH channels are expensive and the dock
 * polls every couple of seconds. CPU needs two /proc/stat readings, so the
 * script sleeps briefly between them; Darwin uses `top -l 2` for the same
 * interval. GPU probes try NVIDIA, AMD sysfs, and the Apple ioreg accelerator.
 *
 * @module dsh-system-monitor/remote
 */

import { parseMeminfo, parseVmStat } from './metrics.js'
import { parseIoregAccelerator, parseNvidiaSmiCsv } from './gpu.js'

/** Delimiter lines the shell report uses. */
const MARK = {
  os: '@@OS@@',
  host: '@@HOST@@',
  arch: '@@ARCH@@',
  cores: '@@CORES@@',
  cpu: '@@CPU@@',
  mem: '@@MEM@@',
  memsize: '@@MEMSIZE@@',
  gpu: '@@GPU@@',
  end: '@@END@@',
}

/**
 * One POSIX report. Keep it shell-portable: Linux and macOS both provide sh,
 * uname, and the probes below; missing commands are silenced and produce empty
 * sections instead of failing the whole sample.
 */
const REPORT_SCRIPT = [
  "OS=$(uname -s 2>/dev/null || echo unknown)",
  `echo "${MARK.os}"`,
  'echo "$OS"',
  `echo "${MARK.host}"`,
  'uname -n 2>/dev/null || hostname 2>/dev/null || true',
  `echo "${MARK.arch}"`,
  'uname -m 2>/dev/null || true',
  `echo "${MARK.cores}"`,
  '(getconf _NPROCESSORS_ONLN 2>/dev/null || /usr/sbin/sysctl -n hw.ncpu 2>/dev/null || nproc 2>/dev/null || true)',
  `echo "${MARK.cpu}"`,
  'if [ -r /proc/stat ]; then',
  '  grep "^cpu " /proc/stat',
  '  sleep 0.25',
  '  grep "^cpu " /proc/stat',
  'elif [ "$OS" = "Darwin" ]; then',
  "  /usr/bin/top -l 2 -n 0 -s 1 2>/dev/null | grep 'CPU usage' | tail -1",
  'fi',
  `echo "${MARK.mem}"`,
  'if [ -r /proc/meminfo ]; then',
  '  cat /proc/meminfo',
  'elif [ "$OS" = "Darwin" ]; then',
  '  /usr/bin/vm_stat 2>/dev/null',
  'fi',
  `echo "${MARK.memsize}"`,
  'if [ "$OS" = "Darwin" ]; then /usr/sbin/sysctl -n hw.memsize 2>/dev/null; fi',
  `echo "${MARK.gpu}"`,
  'nvidia-smi --query-gpu=index,name,driver_version,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits 2>/dev/null || true',
  'for d in /sys/class/drm/card*/device; do',
  '  if [ -r "$d/gpu_busy_percent" ]; then',
  '    echo "AMD|$d|$(cat "$d/gpu_busy_percent" 2>/dev/null)|$(cat "$d/mem_info_vram_used" 2>/dev/null)|$(cat "$d/mem_info_vram_total" 2>/dev/null)|$(cat "$d/product_name" 2>/dev/null)"',
  '  fi',
  'done 2>/dev/null || true',
  'if [ "$OS" = "Darwin" ]; then',
  '  /usr/sbin/ioreg -r -d 1 -w 0 -c IOAccelerator 2>/dev/null | grep -E \'"(Device Utilization %|In use system memory|model)"\' | head -80 || true',
  '  /usr/sbin/ioreg -r -d 1 -w 0 -c AGXAccelerator 2>/dev/null | grep -E \'"(Device Utilization %|In use system memory|model)"\' | head -80 || true',
  'fi',
  `echo "${MARK.end}"`,
].join('\n')

/** @returns {string} the report command used by tests and the sampler. */
export function remoteReportCommand() {
  return REPORT_SCRIPT
}

/** Split a delimited report into its sections. */
function sections(text) {
  const output = new Map()
  let current = 'preamble'
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const marker = Object.values(MARK).find((value) => line.trim() === value)
    if (marker !== undefined) {
      current = marker
      output.set(current, [])
      continue
    }
    const bucket = output.get(current)
    if (bucket !== undefined) bucket.push(line)
  }
  return output
}

/** @returns {string} trimmed joined lines */
function sectionText(sectionsMap, marker) {
  return (sectionsMap.get(marker) ?? []).join('\n').trim()
}

/** Parse the two `/proc/stat` cpu lines from a Linux report. */
function linuxCpuUsage(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line.startsWith('cpu '))
  if (lines.length < 2) return null
  const read = (line) => {
    const values = line.split(/\s+/).slice(1).map(Number)
    if (values.length < 4 || values.some((value) => !Number.isFinite(value))) return null
    const idle = values[3] + (values[4] ?? 0)
    const total = values.reduce((sum, value) => sum + value, 0)
    return { idle, total }
  }
  const first = read(lines[0])
  const second = read(lines[1])
  if (first === null || second === null) return null
  const total = second.total - first.total
  const idle = second.idle - first.idle
  if (total <= 0) return null
  return Math.min(1, Math.max(0, 1 - idle / total))
}

/** Parse macOS `top` CPU usage: "CPU usage: 5.0% user, 3.0% sys, 92.0% idle". */
function darwinCpuUsage(text) {
  const match = String(text ?? '').match(/CPU usage:\s*([\d.]+)%\s*user,\s*([\d.]+)%\s*sys,\s*([\d.]+)%\s*idle/i)
  if (match === null) return null
  const idle = Number(match[3])
  return Number.isFinite(idle) ? Math.min(1, Math.max(0, 1 - idle / 100)) : null
}

/** NVIDIA rows → one aggregate reading in the dock's shape. */
function nvidiaReading(text, totalMemory) {
  const rows = parseNvidiaSmiCsv(text)
  if (rows.length === 0) return null
  let utilization = null
  let used = null
  let total = null
  for (const row of rows) {
    if (row.utilization !== null) utilization = utilization === null ? row.utilization : Math.max(utilization, row.utilization)
    if (row.memory?.used !== null && row.memory?.used !== undefined) used = (used ?? 0) + row.memory.used
    if (row.memory?.total !== null && row.memory?.total !== undefined) total = (total ?? 0) + row.memory.total
  }
  if (used !== null) used *= 1024 ** 2
  if (total !== null) total *= 1024 ** 2
  return {
    name: rows.length > 1 ? `${rows[0].name} +${rows.length - 1}` : rows[0].name,
    vendor: 'nvidia',
    driver: rows[0].driver,
    utilization,
    memory: used === null && total === null ? null : { used, total },
    source: 'remote:nvidia-smi',
    count: rows.length,
  }
}

/** AMD sysfs lines → the best adapter. */
function amdReading(text) {
  let best = null
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.startsWith('AMD|')) continue
    const [, path, busy, usedText, totalText, name] = line.split('|')
    const busyValue = Number(busy)
    const used = Number(usedText)
    const total = Number(totalText)
    const reading = {
      name: name && name.trim() !== '' ? name.trim() : (path ? path.split('/').pop() : null),
      vendor: 'amd',
      driver: null,
      utilization: Number.isFinite(busyValue) ? Math.min(1, Math.max(0, busyValue / 100)) : null,
      memory: Number.isFinite(used) || Number.isFinite(total)
        ? { used: Number.isFinite(used) ? used : null, total: Number.isFinite(total) ? total : null }
        : null,
      source: 'remote:sysfs',
    }
    if (best === null || (reading.memory?.total ?? 0) > (best.memory?.total ?? 0)) best = reading
  }
  return best
}

/** Apple ioreg text → reading; total memory is unified memory. */
function appleReading(text, totalMemory) {
  const reading = parseIoregAccelerator(text, totalMemory)
  if (reading === null) return null
  return {
    name: reading.name ?? 'Apple GPU',
    vendor: 'apple',
    driver: null,
    utilization: reading.utilization,
    memory: reading.memory,
    source: 'remote:ioreg',
  }
}

/**
 * Parse one remote report.
 *
 * @param {string} text - shell stdout.
 * @returns {object | null} a snapshot-shaped object, or null when the report did not run.
 */
export function parseRemoteReport(text) {
  const parts = sections(text)
  const osName = sectionText(parts, MARK.os)
  if (osName === '') return null
  const platform = osName === 'Darwin' ? 'darwin' : osName === 'Linux' ? 'linux' : osName.toLowerCase()
  const hostName = sectionText(parts, MARK.host) || 'remote'
  const arch = sectionText(parts, MARK.arch)
  const coresValue = Number(sectionText(parts, MARK.cores))
  const memsize = Number(sectionText(parts, MARK.memsize))
  const memoryText = sectionText(parts, MARK.mem)
  const cpuText = sectionText(parts, MARK.cpu)
  const hostTotalMemory = Number.isFinite(memsize) && memsize > 0 ? memsize : undefined
  const memory = platform === 'linux'
    ? parseMeminfo(memoryText)
    : platform === 'darwin'
      ? parseVmStat(memoryText, hostTotalMemory)
      : null
  const cpuUsage = platform === 'linux' ? linuxCpuUsage(cpuText) : platform === 'darwin' ? darwinCpuUsage(cpuText) : null
  const gpuText = sectionText(parts, MARK.gpu)
  let gpu = nvidiaReading(gpuText, hostTotalMemory)
  if (gpu === null) gpu = amdReading(gpuText)
  if (gpu === null && platform === 'darwin') {
    gpu = appleReading(gpuText, hostTotalMemory ?? (Number.isFinite(memory?.total) ? memory.total : undefined))
  }
  return {
    at: Date.now(),
    intervalMs: 2000,
    platform,
    remote: true,
    host: {
      name: hostName,
      arch: arch || process.arch,
      cores: Number.isFinite(coresValue) && coresValue > 0 ? coresValue : null,
      cpuModel: null,
      uptimeMs: null,
    },
    cpu: { usage: cpuUsage, load: null },
    memory: memory ?? { used: 0, total: hostTotalMemory ?? 0, source: 'remote' },
    gpu,
    gpuError: gpu === null ? 'remote: 未检测到可用的 GPU 采集方式' : null,
  }
}

/**
 * Build the remote probe used by the sampler. The caller supplies an `exec`
 * that runs one shell command on the Session's remote host.
 *
 * @param {{ exec?: (request: { cwd: string, command: string, timeoutMs: number }) => Promise<{ stdout?: string } | string> }} [options]
 */
export function createRemoteProbe(options = {}) {
  const exec = typeof options.exec === 'function' ? options.exec : null
  return {
    /** @returns {boolean} whether remote probing is wired at all. */
    available() {
      return exec !== null
    },
    /**
     * @param {{ cwd?: string, timeoutMs?: number }} request
     * @returns {Promise<object | null>}
     */
    async sample(request = {}) {
      if (exec === null) return null
      const cwd = typeof request.cwd === 'string' ? request.cwd : ''
      if (cwd === '') return null
      const result = await exec({
        cwd,
        command: REPORT_SCRIPT,
        timeoutMs: Number.isFinite(request.timeoutMs) ? request.timeoutMs : 6000,
      })
      const stdout = typeof result === 'string' ? result : String(result?.stdout ?? '')
      return parseRemoteReport(stdout)
    },
  }
}
