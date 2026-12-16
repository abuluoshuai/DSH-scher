/**
 * sch-skills — HTTP API under `/api/sch-skills`.
 *
 *   GET    /api/sch-skills/overview?refresh=1
 *   POST   /api/sch-skills/catalog            { github }
 *   DELETE /api/sch-skills/catalog/:id
 *   POST   /api/sch-skills/install            { kind, github?, content?, overwrite? }
 *   POST   /api/sch-skills/update             { name, force? }
 *   POST   /api/sch-skills/delete             { name }
 *
 * Same-origin/loopback/Connection fence semantics mirror dsh-tips: plugin
 * routes are outside Connection's authenticated `/api` handshake, so a
 * cross-site page must never reach the skill store or filesystem.
 *
 * @module sch-skills/routes
 */

import { SchSkillsError } from './errors.js'

/** Absolute route prefix; the Client calls it with a document-relative path. */
export const ROUTE_BASE = '/api/sch-skills'
const MAX_REQUEST_BYTES = 2 * 1024 * 1024

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1'])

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

function envelopeError(code, message, details) {
  const error = { code, message }
  if (details !== undefined) {
    error.details = details
    for (const [key, value] of Object.entries(details)) {
      if (key === 'code' || key === 'message' || key === 'details' || key === 'stack') continue
      if (!(key in error)) error[key] = value
    }
  }
  return { ok: false, error }
}

function writeOk(response, value, status = 200) {
  writeJson(response, status, { ok: true, value })
}

function writeError(response, status, code, message, details) {
  writeJson(response, status, envelopeError(code, message, details))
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
    if (size > MAX_REQUEST_BYTES) {
      throw new SchSkillsError('too-large', `请求体超过 ${MAX_REQUEST_BYTES} 字节上限`, 413, { limit: MAX_REQUEST_BYTES })
    }
    chunks.push(buffer)
  }
  if (size === 0) return {}
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new SchSkillsError('invalid-json', '请求体不是合法 JSON', 400)
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SchSkillsError('invalid-json', '请求体必须是 JSON 对象', 400)
  }
  return parsed
}

function skillServicePresent(ctx) {
  try {
    if (typeof ctx?.get === 'function') return Boolean(ctx.get('skills'))
    return Boolean(ctx?.skills)
  } catch {
    return false
  }
}

function refreshRequested(url) {
  const raw = url.searchParams.get('refresh')
  if (raw === null) return false
  return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase())
}

/**
 * Register the skills API.
 *
 * @param {object} ctx - a context carrying `webServer` (and optionally `get`).
 * @param {ReturnType<import('./manager.js').createSchSkills>} manager
 * @param {{ version?: string }} [info]
 * @param {{ warn?: (message: string) => void, error?: (message: string) => void }} [logger]
 * @returns {() => void} route disposer.
 */
export function registerRoutes(ctx, manager, info = {}, logger) {
  let fenceWarned = false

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
        logger?.warn?.(`sch-skills: 连接围栏异常，按本机规则处理：${error?.message ?? error}`)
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
        writeError(response, 403, 'forbidden', '技能接口只接受同源页面或本机请求')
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
      let rest
      if (url.pathname === ROUTE_BASE) rest = ''
      else if (url.pathname.startsWith(`${ROUTE_BASE}/`)) rest = url.pathname.slice(ROUTE_BASE.length + 1)
      else {
        writeError(response, 404, 'not-found', '接口不存在')
        return
      }
      const parts = rest.split('/').filter(segment => segment !== '')
      if (parts.length === 0) {
        writeError(response, 404, 'not-found', '接口不存在')
        return
      }

      try {
        if (parts.length === 1 && parts[0] === 'overview') {
          if (method !== 'GET') {
            writeError(response, 405, 'method', 'overview 只接受 GET')
            return
          }
          const value = await manager.overview({
            refresh: refreshRequested(url),
            skillService: skillServicePresent(ctx),
          })
          writeOk(response, value)
          return
        }

        if (parts.length === 1 && parts[0] === 'catalog') {
          if (method !== 'POST') {
            writeError(response, 405, 'method', 'catalog 只接受 POST')
            return
          }
          const body = await readJsonBody(request)
          const entry = await manager.addCatalog(body)
          writeOk(response, entry)
          return
        }

        if (parts.length === 2 && parts[0] === 'catalog') {
          if (method !== 'DELETE') {
            writeError(response, 405, 'method', 'catalog/:id 只接受 DELETE')
            return
          }
          let id
          try {
            id = decodeURIComponent(parts[1])
          } catch {
            writeError(response, 400, 'invalid-id', '目录条目 id 无效')
            return
          }
          const value = await manager.removeCatalog(id)
          writeOk(response, value)
          return
        }

        if (parts.length === 1 && parts[0] === 'install') {
          if (method !== 'POST') {
            writeError(response, 405, 'method', 'install 只接受 POST')
            return
          }
          const body = await readJsonBody(request)
          const entry = await manager.install(body)
          writeOk(response, entry)
          return
        }

        if (parts.length === 1 && parts[0] === 'update') {
          if (method !== 'POST') {
            writeError(response, 405, 'method', 'update 只接受 POST')
            return
          }
          const body = await readJsonBody(request)
          const value = await manager.update(body)
          writeOk(response, value)
          return
        }

        if (parts.length === 1 && parts[0] === 'delete') {
          if (method !== 'POST') {
            writeError(response, 405, 'method', 'delete 只接受 POST')
            return
          }
          const body = await readJsonBody(request)
          const value = await manager.remove(body)
          writeOk(response, value)
          return
        }

        writeError(response, 404, 'not-found', '接口不存在')
      } catch (error) {
        if (error instanceof SchSkillsError) {
          writeError(response, error.status, error.code, error.message, error.details)
          return
        }
        logger?.error?.(`sch-skills v${info.version ?? '?'}: 接口处理失败：${error?.stack ?? error}`)
        writeError(response, 500, 'internal', '技能操作失败，请稍后重试')
      }
    },
  })
}
