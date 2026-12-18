import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createTipsStore, TipsError } from '../lib/store.js'
import { registerRoutes, ROUTE_BASE } from '../lib/routes.js'
import { createDesktopManager } from '../lib/desktop.js'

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

async function apiHarness(t, options = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-desktop-api-'))
  t.after(() => rm(dir, { recursive: true, force: true }).catch(() => {}))
  const store = options.store ?? createTipsStore({ filePath: path.join(dir, 'notes.json') })
  let registered
  const ctx = {
    webServer: {
      register(route) {
        registered = route
        return () => { registered = undefined }
      },
    },
  }
  const dispose = registerRoutes(
    ctx,
    store,
    { version: '0.2.3' },
    undefined,
    options.desktop === undefined ? undefined : { desktop: options.desktop },
  )
  t.after(() => dispose?.())

  async function call(requestOptions) {
    const request = makeRequest(requestOptions)
    const { response, done } = makeResponse()
    await registered.handler(request, response)
    await done
    return { status: response.status, body: JSON.parse(response.text) }
  }
  return { call, store, dir }
}

async function waitFor(check, timeout = 9000, label = 'condition') {
  const deadline = Date.now() + timeout
  let lastError = null
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  throw new Error(`timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`)
}

/** Tiny fake Helper used only for the route → manager → bridge integration test. */
const FAKE_HELPER = `
import http from 'node:http'
const base = new URL(process.env.DSH_TIPS_BRIDGE_URL)
const token = process.env.DSH_TIPS_BRIDGE_TOKEN
function request(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body))
    const headers = { authorization: 'Bearer ' + token }
    if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = String(payload.length) }
    const req = http.request({ hostname: '127.0.0.1', port: base.port, path: pathname, method, headers }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => { let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') } catch {} ; resolve(parsed) })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}
await request('POST', '/ready', { pid: process.pid }).catch(() => {})
const reported = new Set()
setInterval(async () => {
  try {
    const boot = await request('GET', '/bootstrap')
    if (!boot || !boot.ok) return
    for (const id of boot.value.open) {
      if (!reported.has(id)) { reported.add(id); await request('POST', '/window', { id, x: 120, y: 140, mode: 'title', width: 340, height: 140 }) }
    }
    for (const id of [...reported]) if (!boot.value.open.includes(id)) reported.delete(id)
  } catch {}
}, 80)
`

test('desktop routes expose the stable GET/open/close contract and readable errors', async t => {
  const calls = []
  const desktop = {
    async status() {
      calls.push(['status'])
      return { open: ['a'], available: true }
    },
    async openNote(id) {
      calls.push(['open', id])
      if (id === 'missing') throw new TipsError('not-found', '便笺不存在或已被删除', 404)
      if (id === 'headless') throw new TipsError('desktop-unavailable', '当前环境没有可用的图形桌面，无法创建桌面便笺窗口', 503)
      return { id, open: true }
    },
    async closeNote(id) {
      calls.push(['close', id])
      return { id, open: false }
    },
    async forgetNote(id) {
      calls.push(['forget', id])
      return true
    },
  }
  const { call } = await apiHarness(t, { desktop })

  let result = await call({ url: `${ROUTE_BASE}/desktop` })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { open: ['a'], available: true } })

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: { id: 'a' } })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { id: 'a', open: true } })

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/close`, body: { id: 'a' } })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { id: 'a', open: false } })

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: { id: 'missing' } })
  assert.equal(result.status, 404)
  assert.deepEqual(result.body, { ok: false, error: { code: 'not-found', message: '便笺不存在或已被删除' } })

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: { id: 'headless' } })
  assert.equal(result.status, 503)
  assert.equal(result.body.ok, false)
  assert.equal(result.body.error.code, 'desktop-unavailable')
  assert.match(result.body.error.message, /图形桌面/)

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: {} })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-id')

  result = await call({ url: `${ROUTE_BASE}/desktop/open` })
  assert.equal(result.status, 405)
  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop` })
  assert.equal(result.status, 405)
  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/unknown`, body: { id: 'a' } })
  assert.equal(result.status, 404)
  result = await call({ url: `${ROUTE_BASE}/desktop/a/b` })
  assert.equal(result.status, 404)

  assert.deepEqual(calls, [
    ['status'],
    ['open', 'a'],
    ['close', 'a'],
    ['open', 'missing'],
    ['open', 'headless'],
  ])

  // Deleting a note asks the desktop manager to drop it as well.
  const created = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: '删我', body: 'x' } })
  const id = created.body.value.note.id
  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/notes/${id}` })
  assert.equal(result.status, 200)
  assert.ok(calls.some(entry => entry[0] === 'forget' && entry[1] === id), 'DELETE cleans desktop state')

  // A failing cleanup must not break the note deletion itself.
  desktop.forgetNote = async () => {
    throw new Error('desktop state unavailable')
  }
  const created2 = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: '删我 2', body: 'x' } })
  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/notes/${created2.body.value.note.id}` })
  assert.equal(result.status, 200)
  result = await call({ url: `${ROUTE_BASE}/notes` })
  assert.equal(result.body.value.notes.length, 0)
})

test('desktop routes without a manager report unavailable instead of crashing', async t => {
  const { call } = await apiHarness(t)
  let result = await call({ url: `${ROUTE_BASE}/desktop` })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { open: [], available: false, error: '桌面便笺功能未启用' } })
  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: { id: 'a' } })
  assert.equal(result.status, 503)
  assert.equal(result.body.error.code, 'desktop-unavailable')
  // Existing notes API still behaves exactly as before.
  result = await call({ url: `${ROUTE_BASE}/notes` })
  assert.deepEqual(result.body, { ok: true, value: { notes: [] } })
})

test('real manager: 404 for unknown notes, headless 503, and no state written on refusal', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-desktop-api-real-'))
  t.after(() => rm(dir, { recursive: true, force: true }).catch(() => {}))
  const home = path.join(dir, 'home')
  await mkdir(home, { recursive: true })
  const store = createTipsStore({ home })
  const manager = createDesktopManager({
    store,
    home,
    hasDisplay: () => false,
    logger: { info() {}, warn() {}, error() {}, debug() {} },
  })
  t.after(() => manager.dispose())
  const { call } = await apiHarness(t, { desktop: manager, store })

  const created = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: '无桌面', body: 'x' } })
  const id = created.body.value.note.id

  let result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: { id: 'no-such-note' } })
  assert.equal(result.status, 404)
  assert.equal(result.body.error.code, 'not-found')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: { id } })
  assert.equal(result.status, 503)
  assert.equal(result.body.ok, false)
  assert.equal(result.body.error.code, 'desktop-unavailable')
  assert.match(result.body.error.message, /图形桌面/)

  result = await call({ url: `${ROUTE_BASE}/desktop` })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.available, false)
  assert.deepEqual(result.body.value.open, [])
  assert.match(result.body.value.error, /图形桌面/)

  await assert.rejects(() => readFile(path.join(home, 'dsh-tips', 'desktop.json'), 'utf8'), { code: 'ENOENT' })
})

test('routes + manager + fake helper: open, status, bounds, delete cleanup over the API', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-desktop-api-int-'))
  const home = path.join(dir, 'home')
  await mkdir(home, { recursive: true })
  const helperPath = path.join(dir, 'fake-helper.mjs')
  await writeFile(helperPath, FAKE_HELPER, 'utf8')
  const store = createTipsStore({ home })
  const manager = createDesktopManager({
    store,
    home,
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    launch: { command: process.execPath, args: [helperPath] },
    hasDisplay: () => true,
    idleStopMs: 300,
    readyTimeoutMs: 8000,
    pollMs: 100,
  })
  t.after(async () => {
    await manager.dispose()
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }).catch(() => {})
  })
  const { call } = await apiHarness(t, { desktop: manager, store })

  const created = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: '路由集成', body: '**hi**', color: 'mint' } })
  const id = created.body.value.note.id

  let result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: { id } })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { ok: true, value: { id, open: true } })

  result = await call({ url: `${ROUTE_BASE}/desktop` })
  assert.deepEqual(result.body, { ok: true, value: { open: [id], available: true } })

  const desktopFile = path.join(home, 'dsh-tips', 'desktop.json')
  const state = await waitFor(async () => {
    const snapshot = JSON.parse(await readFile(desktopFile, 'utf8'))
    return snapshot.windows[id]?.x === 120 ? snapshot : null
  }, 9000, 'bounds reported through the bridge')
  assert.equal(state.windows[id].y, 140)

  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/notes/${id}` })
  assert.equal(result.status, 200)
  const cleaned = await waitFor(async () => {
    const snapshot = JSON.parse(await readFile(desktopFile, 'utf8'))
    return snapshot.open.length === 0 && Object.keys(snapshot.windows).length === 0 ? snapshot : null
  }, 9000, 'desktop state cleaned after note deletion')
  assert.deepEqual(cleaned, { version: 1, open: [], windows: {} })
  await waitFor(() => manager.helperPid() === null, 9000, 'helper stopped after deletion')
  result = await call({ url: `${ROUTE_BASE}/notes` })
  assert.deepEqual(result.body.value.notes, [])
})

test('Host apply wires store + desktop manager + routes and disposes cleanly', async t => {
  const { apply, name, VERSION } = await import('../lib/index.js')
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(name, 'dsh-tips')
  assert.equal(VERSION, '0.2.3')
  assert.equal(pkg.version, VERSION)
  assert.ok(pkg.files.includes('runtime'), 'runtime/ must be published with the plugin')
  assert.equal(pkg.dependencies['@electron/get'] !== undefined, true)
  assert.equal(pkg.dependencies['@electron-internal/extract-zip'] !== undefined, true)

  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-index-'))
  t.after(() => rm(dir, { recursive: true, force: true }).catch(() => {}))
  const home = path.join(dir, 'home')
  await mkdir(home, { recursive: true })
  const logs = []
  let route = null
  let unload = null
  const ctx = {
    logger: {
      info: message => logs.push(['info', String(message)]),
      warn: message => logs.push(['warn', String(message)]),
      error: message => logs.push(['error', String(message)]),
    },
    inject(names, callback) {
      assert.deepEqual([...names], ['webServer'])
      unload = callback({
        webServer: {
          register(registered) {
            route = registered
            return () => { route = null }
          },
        },
      })
      assert.equal(typeof unload, 'function')
      return () => {}
    },
  }
  apply(ctx, { home })
  assert.ok(route !== null, 'routes were registered on webServer')
  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, ROUTE_BASE)

  async function call(requestOptions) {
    const request = makeRequest(requestOptions)
    const { response, done } = makeResponse()
    await route.handler(request, response)
    await done
    return { status: response.status, body: JSON.parse(response.text) }
  }

  let result = await call({ url: `${ROUTE_BASE}/notes` })
  assert.deepEqual(result.body, { ok: true, value: { notes: [] } })
  result = await call({ url: `${ROUTE_BASE}/desktop` })
  assert.equal(result.status, 200)
  assert.equal(typeof result.body.value.available, 'boolean')
  assert.deepEqual(result.body.value.open, [])
  result = await call({ method: 'POST', url: `${ROUTE_BASE}/desktop/open`, body: { id: 'no-such-note' } })
  assert.equal(result.status, 404)
  assert.equal(result.body.error.code, 'not-found')

  const created = await call({ method: 'POST', url: `${ROUTE_BASE}/notes`, body: { title: '索引测试', body: 'hello', color: 'pink' } })
  assert.equal(created.status, 201)
  const id = created.body.value.note.id
  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/notes/${id}` })
  assert.equal(result.status, 200)
  assert.ok(logs.some(([level, message]) => level === 'info' && message.includes('dsh-tips v0.2.3')))
  assert.ok(logs.some(([level, message]) => level === 'info' && message.includes('desktop.json')))

  const disposed = unload()
  if (disposed !== null && typeof disposed?.then === 'function') await disposed
  assert.equal(route, null, 'disposing the plugin releases the routes')
  await assert.rejects(() => readFile(path.join(home, 'dsh-tips', 'desktop.json'), 'utf8'), { code: 'ENOENT' })
  assert.equal(logs.some(([level]) => level === 'error'), false, `no error logs: ${JSON.stringify(logs)}`)
})
