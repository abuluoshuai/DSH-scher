/**
 * dsh-tips — Host ↔ Electron Helper bridge.
 *
 * A tiny HTTP server bound to 127.0.0.1 on an OS-assigned port. The Helper polls
 * it for note/window state and reports user changes back. Every request must
 * carry the per-launch token (32 random bytes, hex) in `Authorization: Bearer`
 * or `x-dsh-tips-token`; the token is passed to the Helper through its spawn
 * environment and is never sent to the renderer, written to disk or logged.
 * Token comparison hashes both sides first so `timingSafeEqual` also covers
 * different-length inputs.
 *
 * The bridge exists only while a Helper is running (the Host closes it on idle
 * stop / dispose).
 *
 * @module dsh-tips/bridge
 */

import { createHash, timingSafeEqual } from 'node:crypto'
import http from 'node:http'

/** Largest accepted JSON body from the Helper (covers a 200k-char note in UTF-8). */
export const MAX_BRIDGE_BODY_BYTES = 2 * 1024 * 1024

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1'])

/** Constant-time token comparison; hashing both sides removes length leakage. */
export function tokenMatches(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || expected === '') return false
  const left = createHash('sha256').update(provided, 'utf8').digest()
  const right = createHash('sha256').update(expected, 'utf8').digest()
  return timingSafeEqual(left, right)
}

/** Pull the token from either supported header form. */
export function tokenFromRequest(request, tokenHeader = 'x-dsh-tips-token') {
  const headers = request?.headers ?? {}
  const authorization = headers.authorization
  if (typeof authorization === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim())
    if (match !== null) return match[1].trim()
  }
  const direct = headers[tokenHeader]
  return typeof direct === 'string' ? direct.trim() : ''
}

class BridgeHttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function writeJson(response, status, body) {
  if (response.headersSent === true) {
    response.destroy?.()
    return
  }
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(Buffer.byteLength(payload)),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  response.end(payload)
}

async function readJsonBody(request, limit = MAX_BRIDGE_BODY_BYTES) {
  const declared = Number.parseInt(String(request.headers?.['content-length'] ?? ''), 10)
  if (Number.isFinite(declared) && declared > limit) {
    throw new BridgeHttpError(413, 'too-large', 'Helper 请求体过大')
  }
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.byteLength
    if (size > limit) throw new BridgeHttpError(413, 'too-large', 'Helper 请求体过大')
    chunks.push(buffer)
  }
  if (size === 0) return {}
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new BridgeHttpError(400, 'invalid-json', 'Helper 请求体不是合法 JSON')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BridgeHttpError(400, 'invalid-json', 'Helper 请求体必须是 JSON 对象')
  }
  return parsed
}

/**
 * Create the loopback bridge. Call `await bridge.start()` before spawning the
 * Helper; `await bridge.close()` when the Helper stops.
 *
 * @param {object} options
 * @param {string} options.token - per-launch secret (>= 32 chars).
 * @param {{ bootstrap: Function, window: Function, note: Function, ready: Function }} options.handlers
 * @param {{ info?: Function, warn?: Function, error?: Function, debug?: Function }} [options.logger]
 * @param {number} [options.maxBodyBytes] - body limit override (tests).
 */
export function createDesktopBridge(options = {}) {
  const { token, handlers = {}, logger } = options
  const maxBodyBytes =
    Number.isFinite(options.maxBodyBytes) && options.maxBodyBytes >= 64
      ? Math.floor(options.maxBodyBytes)
      : MAX_BRIDGE_BODY_BYTES
  if (typeof token !== 'string' || token.length < 32) {
    throw new Error('dsh-tips bridge: token must be at least 32 characters')
  }
  for (const name of ['bootstrap', 'window', 'note', 'ready']) {
    if (typeof handlers[name] !== 'function') throw new Error(`dsh-tips bridge: missing handler ${name}`)
  }

  let server = null
  let url = ''
  let port = 0
  let closing = null

  async function handle(request, response) {
    const remote = String(request?.socket?.remoteAddress ?? '')
    if (!LOOPBACK.has(remote)) {
      writeJson(response, 403, { ok: false, error: { code: 'forbidden', message: '仅接受本机 Helper 请求' } })
      return
    }
    if (!tokenMatches(tokenFromRequest(request), token)) {
      writeJson(response, 403, { ok: false, error: { code: 'forbidden', message: '无效的 Helper 令牌' } })
      return
    }
    let parsed
    try {
      parsed = new URL(request.url ?? '/', 'http://127.0.0.1')
    } catch {
      writeJson(response, 400, { ok: false, error: { code: 'invalid-url', message: '请求 URL 无效' } })
      return
    }
    const pathname = parsed.pathname
    const method = String(request.method ?? 'GET').toUpperCase()
    const route = {
      '/bootstrap': { method: 'GET', handler: () => handlers.bootstrap() },
      '/window': { method: 'POST', handler: body => handlers.window(body) },
      '/note': { method: 'POST', handler: body => handlers.note(body) },
      '/ready': { method: 'POST', handler: body => handlers.ready(body) },
    }[pathname]
    if (route === undefined) {
      writeJson(response, 404, { ok: false, error: { code: 'not-found', message: '接口不存在' } })
      return
    }
    if (method !== route.method) {
      writeJson(response, 405, { ok: false, error: { code: 'method', message: `只接受 ${route.method}` } })
      return
    }
    try {
      let value
      if (route.method === 'POST') {
        const contentType = String(request.headers['content-type'] ?? '').toLowerCase()
        if (!contentType.startsWith('application/json')) {
          throw new BridgeHttpError(415, 'content-type', '请求体必须是 application/json')
        }
        const body = await readJsonBody(request, maxBodyBytes)
        value = await route.handler(body)
      } else {
        value = await route.handler()
      }
      writeJson(response, 200, { ok: true, value: value === undefined ? null : value })
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 0
      if (status >= 400 && status < 600 && typeof error?.message === 'string') {
        writeJson(response, status, {
          ok: false,
          error: { code: typeof error.code === 'string' ? error.code : 'error', message: error.message },
          ...(error.extra !== null && typeof error.extra === 'object' ? error.extra : {}),
        })
      } else {
        logger?.error?.(`dsh-tips bridge: 处理 ${method} ${pathname} 失败：${error?.stack ?? error}`)
        writeJson(response, 500, { ok: false, error: { code: 'internal', message: '桌面 Helper 请求处理失败' } })
      }
    }
  }

  function start() {
    if (server !== null) return Promise.resolve({ url, port })
    return new Promise((resolvePromise, rejectPromise) => {
      const instance = http.createServer((request, response) => {
        void handle(request, response).catch(error => {
          logger?.error?.(`dsh-tips bridge: 请求处理异常：${error?.message ?? error}`)
          try {
            writeJson(response, 500, { ok: false, error: { code: 'internal', message: '桌面 Helper 请求处理失败' } })
          } catch {
            /* response already gone */
          }
        })
      })
      instance.requestTimeout = 20_000
      instance.headersTimeout = 10_000
      instance.keepAliveTimeout = 5_000
      instance.on('clientError', (_error, socket) => {
        try {
          socket.destroy()
        } catch {
          /* ignore */
        }
      })
      instance.once('error', error => rejectPromise(error))
      instance.listen(0, '127.0.0.1', () => {
        const address = instance.address()
        if (address === null || typeof address === 'string') {
          rejectPromise(new Error('dsh-tips bridge: 无法获取监听端口'))
          return
        }
        server = instance
        port = address.port
        url = `http://127.0.0.1:${port}`
        resolvePromise({ url, port })
      })
    })
  }

  async function close() {
    if (closing !== null) return closing
    const instance = server
    if (instance === null) return
    server = null
    url = ''
    port = 0
    closing = new Promise(resolvePromise => {
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        resolvePromise()
      }
      instance.close(() => finish())
      try {
        instance.closeAllConnections?.()
      } catch {
        /* best effort */
      }
      const timer = setTimeout(finish, 2000)
      timer.unref?.()
    }).finally(() => {
      closing = null
    })
    return closing
  }

  return {
    start,
    close,
    get url() {
      return url
    },
    get port() {
      return port
    },
  }
}
