import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createDesktopBridge, tokenFromRequest, tokenMatches } from '../lib/bridge.js'

function httpJson(port, options = {}) {
  const { method = 'GET', path: requestPath = '/', headers = {}, body } = options
  return new Promise((resolve, reject) => {
    const payload =
      body === undefined
        ? null
        : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8')
    const merged = { ...(payload === null ? {} : { 'content-length': String(payload.length) }), ...headers }
    const req = http.request(
      { host: '127.0.0.1', port, path: requestPath, method, headers: merged, agent: false },
      response => {
        const chunks = []
        response.on('data', chunk => chunks.push(chunk))
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let json = null
          try {
            json = JSON.parse(text)
          } catch {
            json = null
          }
          resolve({ status: response.statusCode, body: json, text })
        })
      },
    )
    req.on('error', reject)
    req.setTimeout(5000, () => req.destroy(new Error('request timed out')))
    if (payload !== null) req.write(payload)
    req.end()
  })
}

test('token matching is constant-time-safe against wrong, missing and differently-sized values', () => {
  const token = 'a'.repeat(64)
  assert.equal(tokenMatches(token, token), true)
  assert.equal(tokenMatches('b'.repeat(64), token), false)
  assert.equal(tokenMatches(token.slice(0, 32), token), false)
  assert.equal(tokenMatches(`${token}x`, token), false)
  assert.equal(tokenMatches('', token), false)
  assert.equal(tokenMatches(undefined, token), false)
  assert.equal(tokenMatches(token, ''), false)
  assert.equal(tokenMatches(token, undefined), false)

  assert.equal(tokenFromRequest({ headers: { authorization: `Bearer ${token}` } }), token)
  assert.equal(tokenFromRequest({ headers: { authorization: `bearer   ${token}` } }), token)
  assert.equal(tokenFromRequest({ headers: { 'x-dsh-tips-token': token } }), token)
  assert.equal(tokenFromRequest({ headers: { authorization: 'Basic abc' } }), '')
  assert.equal(tokenFromRequest({ headers: {} }), '')
})

test('bridge validates the token before routing, validates JSON, and serializes handler errors', async t => {
  const token = 'a'.repeat(64)
  const other = 'b'.repeat(64)
  const calls = []
  const logs = []
  const logger = {
    info: message => logs.push(String(message)),
    warn: message => logs.push(String(message)),
    error: message => logs.push(String(message)),
    debug: message => logs.push(String(message)),
  }
  const bridge = createDesktopBridge({
    token,
    logger,
    maxBodyBytes: 512,
    handlers: {
      bootstrap: async () => {
        calls.push(['bootstrap'])
        return { notes: [], open: ['n1'], windows: { n1: { pinned: true, opacity: 0.68 } } }
      },
      window: async body => {
        calls.push(['window', body])
        if (body.id === 'gone') {
          const error = new Error('该便笺当前不在桌面显示')
          error.status = 409
          error.code = 'not-open'
          throw error
        }
        if (body.id === 'boom') throw new Error('secret internal detail')
        return { id: body.id, open: true, window: { pinned: true, opacity: 0.68 } }
      },
      note: async body => {
        calls.push(['note', body])
        if (body.id === 'conflict') {
          const error = new Error('便笺已在 DSH 或其它窗口更新')
          error.status = 409
          error.code = 'conflict'
          error.extra = { latest: { id: 'conflict', title: 'latest title' } }
          throw error
        }
        return { note: { id: body.id, title: body.title } }
      },
      ready: async body => {
        calls.push(['ready', body])
        return { ready: true }
      },
    },
  })
  await bridge.start()
  t.after(() => bridge.close())
  assert.equal(bridge.url, `http://127.0.0.1:${bridge.port}`)
  assert.match(bridge.url, /^http:\/\/127\.0\.0\.1:\d+$/)

  const auth = { authorization: `Bearer ${token}` }
  const jsonHeaders = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }

  // Missing / wrong tokens are refused before any handler runs.
  let result = await httpJson(bridge.port, { path: '/bootstrap' })
  assert.equal(result.status, 403)
  assert.equal(result.body.ok, false)
  assert.equal(result.body.error.code, 'forbidden')
  result = await httpJson(bridge.port, { path: '/bootstrap', headers: { authorization: `Bearer ${other}` } })
  assert.equal(result.status, 403)
  result = await httpJson(bridge.port, { path: '/bootstrap?token=' + token })
  assert.equal(result.status, 403)
  result = await httpJson(bridge.port, { path: '/does-not-exist', headers: { authorization: `Bearer ${other}` } })
  assert.equal(result.status, 403, 'auth is checked before route existence')
  assert.deepEqual(calls, [])

  // Bearer and x-dsh-tips-token both work.
  result = await httpJson(bridge.port, { path: '/bootstrap', headers: auth })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { notes: [], open: ['n1'], windows: { n1: { pinned: true, opacity: 0.68 } } } })
  result = await httpJson(bridge.port, { path: '/bootstrap', headers: { 'x-dsh-tips-token': token } })
  assert.equal(result.status, 200)

  // POST /window with JSON.
  result = await httpJson(bridge.port, {
    method: 'POST',
    path: '/window',
    headers: jsonHeaders,
    body: { id: 'n1', pinned: false, opacity: 0.42, x: 1, y: 2, width: 380, height: 460 },
  })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { id: 'n1', open: true, window: { pinned: true, opacity: 0.68 } } })
  assert.deepEqual(calls.find(entry => entry[0] === 'window')[1], {
    id: 'n1',
    pinned: false,
    opacity: 0.42,
    x: 1,
    y: 2,
    width: 380,
    height: 460,
  })

  // Errors with status/code/extra are serialized; generic errors are not leaked.
  result = await httpJson(bridge.port, { method: 'POST', path: '/window', headers: jsonHeaders, body: { id: 'gone' } })
  assert.equal(result.status, 409)
  assert.deepEqual(result.body, { ok: false, error: { code: 'not-open', message: '该便笺当前不在桌面显示' } })
  result = await httpJson(bridge.port, { method: 'POST', path: '/note', headers: jsonHeaders, body: { id: 'conflict', title: 'x' } })
  assert.equal(result.status, 409)
  assert.deepEqual(result.body, {
    ok: false,
    error: { code: 'conflict', message: '便笺已在 DSH 或其它窗口更新' },
    latest: { id: 'conflict', title: 'latest title' },
  })
  result = await httpJson(bridge.port, { method: 'POST', path: '/window', headers: jsonHeaders, body: { id: 'boom' } })
  assert.equal(result.status, 500)
  assert.deepEqual(result.body, { ok: false, error: { code: 'internal', message: '桌面 Helper 请求处理失败' } })
  assert.equal(result.text.includes('secret internal detail'), false)
  assert.ok(logs.some(line => line.includes('secret internal detail')), 'the Host log keeps the real cause')

  // Request validation.
  result = await httpJson(bridge.port, { method: 'POST', path: '/window', headers: { authorization: `Bearer ${token}` }, body: { id: 'n1' } })
  assert.equal(result.status, 415)
  result = await httpJson(bridge.port, { method: 'POST', path: '/window', headers: { ...jsonHeaders, 'content-type': 'text/plain' }, body: '{}' })
  assert.equal(result.status, 415)
  result = await httpJson(bridge.port, { method: 'POST', path: '/window', headers: jsonHeaders, body: '{bad json' })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-json')
  result = await httpJson(bridge.port, { method: 'POST', path: '/window', headers: jsonHeaders, body: [] })
  assert.equal(result.status, 400)
  result = await httpJson(bridge.port, { method: 'POST', path: '/window', headers: jsonHeaders, body: JSON.stringify({ id: 'n1', pad: 'x'.repeat(700) }) })
  assert.equal(result.status, 413)
  assert.equal(result.body.error.code, 'too-large')

  // Method and path handling.
  result = await httpJson(bridge.port, { path: '/window', headers: auth })
  assert.equal(result.status, 405)
  result = await httpJson(bridge.port, { method: 'POST', path: '/bootstrap', headers: jsonHeaders, body: {} })
  assert.equal(result.status, 405)
  result = await httpJson(bridge.port, { path: '/unknown', headers: auth })
  assert.equal(result.status, 404)
  result = await httpJson(bridge.port, { method: 'POST', path: '/ready', headers: jsonHeaders, body: { pid: 123 } })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { ready: true } })
  assert.deepEqual(calls.find(entry => entry[0] === 'ready')[1], { pid: 123 })

  // The token never appears in any response or log.
  for (const line of logs) assert.equal(line.includes(token), false)
  assert.equal(result.text.includes(token), false)

  await bridge.close()
  await bridge.close() // idempotent
  await assert.rejects(() => httpJson(bridge.port, { path: '/bootstrap', headers: auth }), /ECONNREFUSED/)
})

test('bridge refuses weak tokens and incomplete handler sets', () => {
  const handlers = { bootstrap: async () => null, window: async () => null, note: async () => null, ready: async () => null }
  assert.throws(() => createDesktopBridge({ token: 'short', handlers }), /at least 32/)
  assert.throws(() => createDesktopBridge({ token: 'a'.repeat(32), handlers: { bootstrap: handlers.bootstrap } }), /missing handler/)
  assert.throws(() => createDesktopBridge({ token: 'a'.repeat(32), handlers: { ...handlers, note: undefined } }), /missing handler/)
})
