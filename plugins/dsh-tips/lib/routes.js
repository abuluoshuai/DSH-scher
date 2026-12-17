/**
 * dsh-tips — HTTP API for the note wall.
 *
 * Routes on `ctx.webServer` under `/api/dsh-tips`:
 *
 *   GET    /api/dsh-tips/notes        list (newest first)
 *   POST   /api/dsh-tips/notes        create
 *   PATCH  /api/dsh-tips/notes/:id    update
 *   DELETE /api/dsh-tips/notes/:id    remove
 *
 * Desktop sticky-note routes (optional; present when the desktop manager is
 * passed in via `options.desktop`):
 *
 *   GET    /api/dsh-tips/desktop       → { open: string[], available: boolean, error? }
 *   POST   /api/dsh-tips/desktop/open  { id } → { id, open: true }
 *   POST   /api/dsh-tips/desktop/close { id } → { id, open: false }
 *
 * A plugin route is outside Connection's authenticated `/api` handshake, so
 * each request is admitted by Connection's fence when present, then direct
 * loopback, then a same-origin browser request. Notes are local user data:
 * cross-site requests never reach the store.
 *
 * @module dsh-tips/routes
 */

import { TipsError } from './store.js'

/** Absolute route prefix; the Client calls it with a document-relative path. */
export const ROUTE_BASE = '/api/dsh-tips'
const MAX_REQUEST_BYTES = 1024 * 1024

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1'])

/** Write one JSON response. */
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
  })
  response.end(payload)
}

function writeOk(response, value, status = 200) {
  writeJson(response, status, { ok: true, value })
}

function writeError(response, status, code, message) {
  writeJson(response, status, { ok: false, error: { code, message } })
}

/** Direct loopback only: a forwarded request has the proxy's address. */
function directLoopback(request) {
  const address = String(request?.socket?.remoteAddress ?? '')
  if (!LOOPBACK.has(address)) return false
  const headers = request?.headers ?? {}
  return headers['x-forwarded-for'] === undefined && headers['x-real-ip'] === undefined
}

/** A request made by the page itself, on any trusted host. */
function sameOriginPage(request) {
  const headers = request?.headers ?? {}
  const site = String(headers['sec-fetch-site'] ?? '').toLowerCase()
  if (site !== 'same-origin' && site !== 'none') return false
  const host = String(headers.host ?? '')
  if (host === '') return false
  const origin = headers.origin
  if (typeof origin === 'string' && origin !== '') {
    try {
      return new URL(origin).host === host
    } catch {
      return false
    }
  }
  return true
}

async function readJsonBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.byteLength
    if (size > MAX_REQUEST_BYTES) throw new TipsError('too-large', '请求体过大', 413)
    chunks.push(buffer)
  }
  if (size === 0) return {}
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new TipsError('invalid-json', '请求体不是合法 JSON')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TipsError('invalid-json', '请求体必须是 JSON 对象')
  }
  return parsed
}

/**
 * Register the notes API.
 *
 * @param {object} ctx - a context carrying `webServer`.
 * @param {ReturnType<import('./store.js').createTipsStore>} store
 * @param {{ version?: string, desktop?: object }} [info]
 * @param {{ warn?: (message: string) => void, error?: (message: string) => void }} [logger]
 * @param {{ desktop?: object }} [options] - optional desktop manager (same object may be passed via `info.desktop`).
 * @returns {() => void} route disposer.
 */
export function registerRoutes(ctx, store, info = {}, logger, options = {}) {
  let fenceWarned = false
  const desktop = options?.desktop ?? (info !== null && typeof info === 'object' ? info.desktop : undefined) ?? null

  const admitted = (request) => {
    try {
      const connection = ctx.connection ?? ctx.get?.('connection')
      if (connection !== null && connection !== undefined && typeof connection.requestRejection === 'function') {
        const rejection = connection.requestRejection(request)
        // A fenced Host has already decided; do not fall through to loopback.
        return rejection === undefined || rejection === null
      }
    } catch (error) {
      if (!fenceWarned) {
        fenceWarned = true
        logger?.warn?.(`dsh-tips: 连接围栏异常，按本机规则处理：${error?.message ?? error}`)
      }
    }
    if (directLoopback(request)) return true
    return sameOriginPage(request)
  }

  return ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_BASE,
    handler: async (request, response) => {
      if (!admitted(request)) {
        writeError(response, 403, 'forbidden', '便笺接口只接受同源页面或本机请求')
        return
      }
      const method = String(request.method ?? 'GET').toUpperCase()
      let url
      try {
        url = new URL(request.url ?? '/', 'http://dsh.internal')
      } catch {
        writeError(response, 400, 'invalid-url', '请求 URL 无效')
        return
      }
      const rest = url.pathname.startsWith(`${ROUTE_BASE}/`) ? url.pathname.slice(ROUTE_BASE.length + 1) : ''
      const parts = rest.split('/').filter(segment => segment !== '')
      const isNotes = parts[0] === 'notes'
      const isDesktop = parts[0] === 'desktop'
      if (parts.length === 0 || (!isNotes && !isDesktop) || parts.length > 2) {
        writeError(response, 404, 'not-found', '接口不存在')
        return
      }
      let segment = ''
      if (parts.length === 2) {
        try {
          segment = decodeURIComponent(parts[1])
        } catch {
          writeError(response, 400, 'invalid-id', isDesktop ? '桌面操作无效' : '便笺 id 无效')
          return
        }
      }

      try {
        if (isDesktop) {
          if (desktop === null) {
            if (parts.length === 1 && method === 'GET') {
              writeOk(response, { open: [], available: false, error: '桌面便笺功能未启用' })
              return
            }
            writeError(response, 503, 'desktop-unavailable', '桌面便笺功能未启用')
            return
          }
          if (parts.length === 1) {
            if (method !== 'GET') {
              writeError(response, 405, 'method', '只接受 GET')
              return
            }
            writeOk(response, await desktop.status())
            return
          }
          if (segment !== 'open' && segment !== 'close') {
            writeError(response, 404, 'not-found', '接口不存在')
            return
          }
          if (method !== 'POST') {
            writeError(response, 405, 'method', '只接受 POST')
            return
          }
          const body = await readJsonBody(request)
          if (body.id === undefined) throw new TipsError('invalid-id', '缺少便笺 id')
          const result = segment === 'open' ? await desktop.openNote(body.id) : await desktop.closeNote(body.id)
          writeOk(response, result)
          return
        }

        const id = segment
        if (id === '') {
          if (method === 'GET') {
            writeOk(response, { notes: await store.list() })
            return
          }
          if (method === 'POST') {
            const body = await readJsonBody(request)
            const note = await store.create(body)
            writeOk(response, { note }, 201)
            return
          }
          writeError(response, 405, 'method', '只接受 GET 或 POST')
          return
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(request)
          const note = await store.update(id, body)
          if (note === null) {
            writeError(response, 404, 'not-found', '便笺不存在或已被删除')
            return
          }
          writeOk(response, { note })
          return
        }
        if (method === 'DELETE') {
          const removed = await store.remove(id)
          if (!removed) {
            writeError(response, 404, 'not-found', '便笺不存在或已被删除')
            return
          }
          if (desktop !== null) {
            try {
              await desktop.forgetNote(id)
            } catch (error) {
              logger?.warn?.(`dsh-tips: 删除便笺后清理桌面状态失败：${error?.message ?? error}`)
            }
          }
          writeOk(response, { id })
          return
        }
        writeError(response, 405, 'method', '只接受 PATCH 或 DELETE')
      } catch (error) {
        if (error instanceof TipsError) {
          writeError(response, error.status, error.code, error.message)
          return
        }
        logger?.error?.(`dsh-tips v${info.version ?? '?'}: 接口处理失败：${error?.stack ?? error}`)
        writeError(response, 500, 'internal', '便笺操作失败，请稍后重试')
      }
    },
  })
}
