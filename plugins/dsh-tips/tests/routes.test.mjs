import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createTipsStore } from '../lib/store.js'
import { registerRoutes, ROUTE_BASE } from '../lib/routes.js'

function makeRequest({ method = 'GET', url, body, headers = {}, address = '127.0.0.1' } = {}) {
  const text = body === undefined ? '' : JSON.stringify(body)
  const stream = Readable.from(text === '' ? [] : [Buffer.from(text)])
  stream.method = method
  stream.url = url
  stream.headers = { host: 'dsh.test', 'sec-fetch-site': 'same-origin', ...headers }
  stream.socket = { remoteAddress: address }
  return stream
}

function makeResponse() {
  let resolve
  const done = new Promise(r => { resolve = r })
  const response = {
    headersSent: false,
    status: 0,
    headers: {},
    text: '',
    writeHead(status, headers) {
      this.status = status
      this.headers = headers
      this.headersSent = true
    },
    end(payload) {
      this.text = payload ?? ''
      resolve()
    },
    destroy() { resolve() },
  }
  return { response, done }
}

async function harness(t, options = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-routes-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const filePath = path.join(dir, 'notes.json')
  let seq = 0
  let now = 1000
  const store = createTipsStore({ filePath, id: () => `id-${++seq}`, clock: () => now++ })
  let registered
  const ctx = { webServer: { register(route) { registered = route; return () => { registered = undefined } } }, connection: options.connection }
  const dispose = registerRoutes(ctx, store, { version: '0.1.0' })
  assert.equal(registered.kind, 'prefix')
  assert.equal(registered.path, ROUTE_BASE)
  t.after(() => dispose?.())

  async function call(requestOptions) {
    const request = makeRequest(requestOptions)
    const { response, done } = makeResponse()
    await registered.handler(request, response)
    await done
    return { status: response.status, body: JSON.parse(response.text) }
  }
  return { call, store, filePath }
}

test('CRUD over the notes API', async t => {
  const { call } = await harness(t)

  let result = await call({ url: `${ROUTE_BASE}/notes` })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { notes: [] } })

  result = await call({
    method: 'POST', url: `${ROUTE_BASE}/notes`,
    body: { title: ' 第一张 ', body: '# 标题\n\n- 内容', color: 'mint' },
  })
  assert.equal(result.status, 201)
  assert.equal(result.body.value.note.title, '第一张')
  assert.equal(result.body.value.note.color, 'mint')
  const id = result.body.value.note.id

  result = await call({ method: 'PATCH', url: `${ROUTE_BASE}/notes/${id}`, body: { title: '改名', color: 'pink' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.note.title, '改名')
  assert.equal(result.body.value.note.color, 'pink')

  result = await call({ url: `${ROUTE_BASE}/notes` })
  assert.equal(result.body.value.notes[0].title, '改名')

  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/notes/${id}` })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body.value, { id })

  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/notes/${id}` })
  assert.equal(result.status, 404)
  assert.equal(result.body.error.code, 'not-found')
})

test('bad requests get real statuses', async t => {
  const { call } = await harness(t)
  let result = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { color: 'red' } })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-color')

  // A malformed JSON body is exercised through the raw request helper below.
  const request = Readable.from([Buffer.from('{ nope')])
  request.method = 'POST'
  request.url = `${ROUTE_BASE}/notes`
  request.headers = { host: 'dsh.test', 'sec-fetch-site': 'same-origin' }
  request.socket = { remoteAddress: '127.0.0.1' }
  const { response, done } = makeResponse()
  await harnessRoute(t, request, response)
  await done
  assert.equal(response.status, 400)
  assert.equal(JSON.parse(response.text).error.code, 'invalid-json')

  result = await call({ method: 'PUT', url: `${ROUTE_BASE}/notes` })
  assert.equal(result.status, 405)

  result = await call({ url: `${ROUTE_BASE}/nope` })
  assert.equal(result.status, 404)
})

// Small helper that mounts a fresh handler for one raw malformed-body request.
async function harnessRoute(t, request, response) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-raw-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const store = createTipsStore({ filePath: path.join(dir, 'notes.json') })
  let handler
  const configure = { webServer: { register(route) { handler = route.handler; return () => {} } } }
  registerRoutes(configure, store)
  await handler(request, response)
}

test('cross-site requests are refused; loopback and same-origin pass', async t => {
  const { call } = await harness(t)
  let result = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: 'cross' }, headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }, address: '192.168.1.20' })
  assert.equal(result.status, 403)
  assert.equal(result.body.error.code, 'forbidden')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: 'local' }, headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }, address: '127.0.0.1' })
  assert.equal(result.status, 201)
  assert.equal(result.body.value.note.title, 'local')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: 'same-origin' }, headers: { 'sec-fetch-site': 'same-origin', origin: 'http://dsh.test' }, address: '192.168.1.20' })
  assert.equal(result.status, 201)
})

test('Connection fence rejection wins over loopback', async t => {
  const { call } = await harness(t, { connection: { requestRejection: () => 403 } })
  const result = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: 'fenced' } })
  assert.equal(result.status, 403)
})
