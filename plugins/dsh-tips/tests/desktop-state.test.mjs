import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createTipsStore, TipsError } from '../lib/store.js'
import {
  createDesktopManager,
  createEmptyDesktopState,
  desktopFilePath,
  normalizeOpacity,
  normalizeWindowEntry,
  normalizeWindowPatch,
  parseDesktopState,
  validateNoteId,
} from '../lib/desktop.js'

/** Minimal stand-in for the Electron Helper: ready → poll → report bounds. */
const FAKE_HELPER = `
import http from 'node:http'

const base = process.env.DSH_TIPS_BRIDGE_URL
const token = process.env.DSH_TIPS_BRIDGE_TOKEN

function request(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body))
    const url = new URL(base)
    const headers = { authorization: 'Bearer ' + token }
    if (payload) {
      headers['content-type'] = 'application/json'
      headers['content-length'] = String(payload.length)
    }
    const req = http.request({ hostname: '127.0.0.1', port: url.port, path: pathname, method, headers }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => {
        let parsed = null
        try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') } catch {}
        resolve({ status: res.statusCode, body: parsed })
      })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

async function main() {
  const ready = await request('POST', '/ready', { pid: process.pid })
  if (!ready.body || !ready.body.ok) throw new Error('ready failed')
  const reported = new Set()
  for (;;) {
    await new Promise(resolve => setTimeout(resolve, 40))
    let snapshot
    try { snapshot = await request('GET', '/bootstrap') } catch { continue }
    if (!snapshot.body || !snapshot.body.ok) continue
    const open = snapshot.body.value.open || []
    for (const id of open) {
      if (!reported.has(id)) {
        reported.add(id)
        await request('POST', '/window', { id, x: 120, y: 140, mode: 'title', width: 340, height: 140 })
      }
    }
    for (const id of [...reported]) if (!open.includes(id)) reported.delete(id)
  }
}

main().catch(error => {
  process.stderr.write('fake helper failed: ' + (error && error.message ? error.message : error) + '\\n')
  process.exit(1)
})
`

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

async function exists(file) {
  try {
    await readFile(file)
    return true
  } catch {
    return false
  }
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

async function setup(t, options = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-desktop-'))
  const home = path.join(dir, 'home')
  await mkdir(home, { recursive: true })
  const helperPath = path.join(dir, 'fake-helper.mjs')
  await writeFile(helperPath, FAKE_HELPER, 'utf8')
  if (Array.isArray(options.seedNotes)) {
    await mkdir(path.join(home, 'dsh-tips'), { recursive: true })
    await writeFile(
      path.join(home, 'dsh-tips', 'notes.json'),
      `${JSON.stringify({ version: 1, notes: options.seedNotes }, null, 2)}\n`,
      'utf8',
    )
  }
  let tick = 1_800_000_000_000
  const clock = () => tick++
  const store = createTipsStore({ home, clock })
  const logs = []
  const logger = {
    info: message => logs.push(String(message)),
    warn: message => logs.push(String(message)),
    error: message => logs.push(String(message)),
    debug: message => logs.push(String(message)),
  }
  let spawnCount = 0
  let lastEnv = null
  let lastArgs = null
  const launch = options.launch === false ? undefined : { command: process.execPath, args: [helperPath] }
  const manager = createDesktopManager({
    store,
    home,
    logger,
    launch,
    hasDisplay: options.hasDisplay ?? (() => true),
    resolveElectron: options.resolveElectron,
    ensureElectron: options.ensureElectron,
    env: options.env ?? process.env,
    spawnProcess: (command, args, spawnOptions) => {
      spawnCount += 1
      lastEnv = spawnOptions.env
      lastArgs = args
      return spawn(command, args, spawnOptions)
    },
    idleStopMs: options.idleStopMs ?? 350,
    readyTimeoutMs: 8000,
    pollMs: 100,
    onSpawn: options.onSpawn,
  })
  t.after(async () => {
    try {
      await manager.dispose()
    } catch {
      /* ignore */
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }).catch(() => {})
  })
  return {
    dir,
    home,
    store,
    manager,
    logs,
    spawns: () => spawnCount,
    lastEnv: () => lastEnv,
    lastArgs: () => lastArgs,
    desktopFile: manager.file,
  }
}

test('desktop state parser normalizes loose data and refuses broken documents', () => {
  const state = parseDesktopState(JSON.stringify({
    version: 1,
    open: ['a', 'b', 'a', '', 7, '__proto__', 'x'.repeat(201)],
    windows: {
      a: { x: -50.6, y: -20.2, width: 10, height: 99999, pinned: false, opacity: 2, focusAt: 42 },
      b: { pinned: 'yes', opacity: 'nope', x: 1 },
      c: { x: 1, y: 2, width: 3, height: 4, pinned: true, opacity: 0.5 },
    },
  }))
  assert.deepEqual(state.open, ['a', 'b'])
  // Legacy width/height become the remembered full size; mode defaults to title
  // and the active geometry is the compact card size.
  assert.deepEqual(state.windows.a, {
    x: -51, y: -20, width: 340, height: 140,
    mode: 'title', titleWidth: 340, titleHeight: 140, fullWidth: 300, fullHeight: 1600,
    pinned: false, opacity: 0.95, focusAt: 42,
  })
  assert.deepEqual(state.windows.b, {
    mode: 'title', titleWidth: 340, titleHeight: 140, fullWidth: 380, fullHeight: 460,
    pinned: true, opacity: 0.68,
  })
  assert.equal(Object.hasOwn(state.windows, 'c'), false)
  assert.equal(state.migrated, true, 'a legacy document is flagged for a normalized rewrite')
  assert.deepEqual(parseDesktopState(JSON.stringify(createEmptyDesktopState())), createEmptyDesktopState())
  assert.throws(() => parseDesktopState('not json'), /不是合法 JSON/)
  assert.throws(() => parseDesktopState(JSON.stringify({ version: 2, open: [] })), /不支持的桌面状态版本/)
  assert.throws(() => parseDesktopState(JSON.stringify({ version: 1 })), /缺少 open/)
})

test('opacity, window entries and window patches are validated and clamped', () => {
  assert.equal(normalizeOpacity(undefined), 0.68)
  assert.equal(normalizeOpacity(0.01), 0.3)
  assert.equal(normalizeOpacity(2), 0.95)
  assert.equal(normalizeOpacity(0.417), 0.42)
  assert.deepEqual(normalizeWindowEntry({ opacity: 0.333, pinned: false }), {
    mode: 'title', titleWidth: 340, titleHeight: 140, fullWidth: 380, fullHeight: 460,
    pinned: false, opacity: 0.33,
  })
  assert.deepEqual(normalizeWindowEntry({ x: 1, y: 2, width: 3 }), {
    x: 1, y: 2, width: 340, height: 140,
    mode: 'title', titleWidth: 340, titleHeight: 140, fullWidth: 300, fullHeight: 460,
    pinned: true, opacity: 0.68,
  })

  // Legacy geometry is mapped to full sizes; the compact size defaults separately.
  const migrated = normalizeWindowEntry({ x: 20, y: 30, width: 420, height: 500, pinned: true, opacity: 0.68 })
  assert.equal(migrated.mode, 'title')
  assert.equal(migrated.width, 340)
  assert.equal(migrated.height, 140)
  assert.equal(migrated.fullWidth, 420)
  assert.equal(migrated.fullHeight, 500)
  // New shape: mode + separate sizes; active width/height follows mode.
  const full = normalizeWindowEntry({
    x: 20, y: 30, mode: 'full', titleWidth: 360, titleHeight: 150, fullWidth: 440, fullHeight: 520,
    pinned: true, opacity: 0.5,
  })
  assert.equal(full.mode, 'full')
  assert.equal(full.width, 440)
  assert.equal(full.height, 520)
  assert.equal(full.titleWidth, 360)
  assert.equal(full.fullHeight, 520)
  // Title-mode heights have a lower minimum than full-mode heights.
  assert.equal(normalizeWindowEntry({ mode: 'title', titleWidth: 340, titleHeight: 10 }).titleHeight, 124)
  assert.equal(normalizeWindowEntry({ mode: 'full', fullWidth: 380, fullHeight: 10 }).fullHeight, 240)
  assert.equal(normalizeWindowEntry({ mode: 'bogus', titleWidth: 340, titleHeight: 140 }).mode, 'title')

  assert.deepEqual(normalizeWindowPatch({ pinned: false }), { closed: false, fields: { pinned: false } })
  assert.deepEqual(normalizeWindowPatch({ opacity: 0.123 }), { closed: false, fields: { opacity: 0.3 } })
  assert.deepEqual(normalizeWindowPatch({ closed: true }), { closed: true })
  assert.deepEqual(normalizeWindowPatch({ mode: 'full' }), { closed: false, fields: { mode: 'full' } })
  assert.deepEqual(normalizeWindowPatch({ mode: 'title', pinned: false }), { closed: false, fields: { mode: 'title', pinned: false } })
  assert.deepEqual(normalizeWindowPatch({ x: 10, y: -20, width: 10, height: 5000 }), {
    closed: false,
    fields: { x: 10, y: -20, width: 300, height: 1600 },
  })
  assert.throws(() => normalizeWindowPatch({ x: 1 }), /必须同时提供/)
  assert.throws(() => normalizeWindowPatch({ x: 1, y: 2, width: 3, height: 4, pinned: 'yes' }), /pinned/)
  assert.throws(() => normalizeWindowPatch({ opacity: 'dark' }), /opacity/)
  assert.throws(() => normalizeWindowPatch({ closed: 'yes' }), /closed/)
  assert.throws(() => normalizeWindowPatch({ mode: 'large' }), /mode/)
  assert.throws(() => normalizeWindowPatch({ unknown: true }), /没有可更新/)
  assert.throws(() => normalizeWindowPatch(null), /JSON 对象/)

  assert.equal(validateNoteId('note-1'), 'note-1')
  assert.throws(() => validateNoteId(''), /缺少便笺 id/)
  assert.throws(() => validateNoteId('   '), /缺少便笺 id/)
  assert.throws(() => validateNoteId('x'.repeat(201)), /不能超过 200/)
  assert.throws(() => validateNoteId('__proto__'), /无效/)
  assert.equal(desktopFilePath({ home: '/tmp/x' }), path.join(path.resolve('/tmp/x'), 'dsh-tips', 'desktop.json'))
})

test('one helper serves concurrent opens, bounds persist, idle stops helper and a later open respawns it', async t => {
  const ctx = await setup(t, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
  const a = await ctx.store.create({ title: '便笺 A', body: '# A', color: 'indigo' })
  const b = await ctx.store.create({ title: '便笺 B', body: 'B', color: 'mint' })
  assert.equal(ctx.spawns(), 0)
  assert.equal(await exists(ctx.desktopFile), false)

  const results = await Promise.all([
    ctx.manager.openNote(a.id),
    ctx.manager.openNote(b.id),
    ctx.manager.openNote(a.id),
  ])
  assert.deepEqual(results, [{ id: a.id, open: true }, { id: b.id, open: true }, { id: a.id, open: true }])
  assert.equal(ctx.spawns(), 1, 'concurrent opens must share a single helper')
  assert.ok(ctx.manager.helperPid() > 0)
  assert.equal(ctx.manager.isHelperRunning(), true)

  const state = await waitFor(async () => {
    const snapshot = await readJson(ctx.desktopFile)
    return snapshot.windows[a.id]?.x === 120 && snapshot.windows[b.id]?.x === 120 ? snapshot : null
  }, 9000, 'helper bounds report')
  assert.deepEqual(state.open, [a.id, b.id])
  assert.equal(state.windows[a.id].pinned, true)
  assert.equal(state.windows[a.id].opacity, 0.68)
  assert.equal(state.windows[a.id].x, 120)
  assert.equal(state.windows[a.id].y, 140)
  assert.equal(state.windows[a.id].mode, 'title')
  assert.equal(state.windows[a.id].width, 340)
  assert.equal(state.windows[a.id].height, 140)
  assert.equal(state.windows[a.id].titleWidth, 340)
  assert.equal(state.windows[a.id].titleHeight, 140)
  assert.equal(state.windows[a.id].fullWidth, 380)
  assert.equal(state.windows[a.id].fullHeight, 460)
  assert.ok(state.windows[a.id].focusAt > state.windows[b.id].focusAt, 're-open focuses the existing note')

  const env = ctx.lastEnv()
  assert.equal(env.DSH_TIPS_HOST_PID, String(process.pid))
  assert.equal(env.DSH_TIPS_BRIDGE_URL, `http://127.0.0.1:${new URL(env.DSH_TIPS_BRIDGE_URL).port}`)
  assert.match(env.DSH_TIPS_BRIDGE_URL, /^http:\/\/127\.0\.0\.1:\d+$/)
  assert.equal(env.DSH_TIPS_BRIDGE_TOKEN.length, 64)
  assert.equal(env.DSH_TIPS_POLL_MS, '100')
  assert.equal(env.DSH_TIPS_USER_DATA, path.join(ctx.home, 'dsh-tips', 'helper-profile'))
  assert.equal(env.ELECTRON_RUN_AS_NODE, undefined, 'ELECTRON_RUN_AS_NODE must be removed, not emptied')
  const firstToken = env.DSH_TIPS_BRIDGE_TOKEN
  assert.equal(ctx.lastArgs().join(' ').includes(firstToken), false, 'token must not be on argv')
  assert.ok(ctx.logs.every(line => !line.includes(firstToken)), 'token must not be logged')

  const status = await ctx.manager.status()
  assert.deepEqual(status, { open: [a.id, b.id], available: true })

  // Unpin A through the bridge-facing API; B stays.
  assert.deepEqual(await ctx.manager.closeNote(a.id), { id: a.id, open: false })
  let snapshot = await readJson(ctx.desktopFile)
  assert.deepEqual(snapshot.open, [b.id])
  assert.equal(Object.hasOwn(snapshot.windows, a.id), false)

  // Deleting the last pinned note (via forgetNote, as the DELETE route does) cleans up.
  assert.equal(await ctx.manager.forgetNote(b.id), true)
  snapshot = await readJson(ctx.desktopFile)
  assert.deepEqual(snapshot, { version: 1, open: [], windows: {} })
  await waitFor(() => ctx.manager.helperPid() === null, 9000, 'idle stop to kill helper')
  assert.equal(ctx.manager.isHelperRunning(), false)
  assert.equal(ctx.spawns(), 1, 'idle stop must not respawn')

  // Opening again starts a fresh helper with a fresh token.
  assert.deepEqual(await ctx.manager.openNote(a.id), { id: a.id, open: true })
  assert.equal(ctx.spawns(), 2)
  assert.notEqual(ctx.lastEnv().DSH_TIPS_BRIDGE_TOKEN, firstToken, 'token rotates per helper launch')
  assert.ok(ctx.manager.helperPid() > 0)
  const secondToken = ctx.lastEnv().DSH_TIPS_BRIDGE_TOKEN
  const pid = ctx.manager.helperPid()
  await ctx.manager.dispose()
  assert.equal(ctx.manager.helperPid(), null)
  await waitFor(() => {
    try {
      process.kill(pid, 0)
      return false
    } catch (error) {
      return error.code === 'ESRCH'
    }
  }, 5000, 'helper process exit after dispose')
  assert.ok(ctx.logs.every(line => !line.includes(secondToken)), 'token must never be logged')
})

test('unknown notes and headless environments are refused without touching state', async t => {
  const ctx = await setup(t, { hasDisplay: () => false })
  const note = await ctx.store.create({ title: 'Headless' })
  await assert.rejects(
    () => ctx.manager.openNote('does-not-exist'),
    error => error instanceof TipsError && error.status === 404 && error.code === 'not-found',
  )
  await assert.rejects(
    () => ctx.manager.openNote(note.id),
    error => error instanceof TipsError && error.status === 503 && error.code === 'desktop-unavailable' && /图形桌面/.test(error.message),
  )
  assert.equal(ctx.spawns(), 0)
  const status = await ctx.manager.status()
  assert.equal(status.available, false)
  assert.deepEqual(status.open, [])
  assert.match(status.error, /图形桌面/)
  assert.equal(await exists(ctx.desktopFile), false, 'a refused open must not create desktop.json')
})

test('restore resumes persisted open notes without downloading Electron', async t => {
  const noteA = { id: 'restore-a', title: '恢复 A', body: 'A', color: 'sky', createdAt: 10, updatedAt: 11 }
  const noteB = { id: 'restore-b', title: '恢复 B', body: 'B', color: 'pink', createdAt: 10, updatedAt: 12 }
  const ctx = await setup(t, { seedNotes: [noteA, noteB] })
  await mkdir(path.dirname(ctx.desktopFile), { recursive: true })
  await writeFile(ctx.desktopFile, `${JSON.stringify({
    version: 1,
    open: [noteA.id, 'ghost-id'],
    windows: {
      [noteA.id]: { x: 200, y: 220, width: 400, height: 500, pinned: false, opacity: 0.5, focusAt: 7 },
      'ghost-id': { pinned: true, opacity: 0.7 },
    },
  }, null, 2)}\n`, 'utf8')

  const restored = await ctx.manager.restore()
  assert.deepEqual(restored, { started: true })
  assert.equal(ctx.spawns(), 1)
  assert.ok(ctx.manager.helperPid() > 0)
  const state = await waitFor(async () => {
    const snapshot = await readJson(ctx.desktopFile)
    return snapshot.open.length === 1 && snapshot.windows[noteA.id]?.x === 120 ? snapshot : null
  }, 9000, 'restored helper to report bounds')
  assert.deepEqual(state.open, [noteA.id], 'deleted notes are dropped from open')
  assert.equal(Object.hasOwn(state.windows, 'ghost-id'), false)
  assert.equal(state.windows[noteA.id].pinned, false, 'saved pin state is kept')
  assert.equal(state.windows[noteA.id].opacity, 0.5, 'saved opacity is kept')
  assert.equal(state.windows[noteA.id].focusAt, 7)
  // Legacy state (no mode / no per-mode sizes): old width/height become the
  // full size, mode defaults to title, and the compact size is 340×140.
  assert.equal(state.windows[noteA.id].mode, 'title')
  assert.equal(state.windows[noteA.id].width, 340)
  assert.equal(state.windows[noteA.id].height, 140)
  assert.equal(state.windows[noteA.id].titleWidth, 340)
  assert.equal(state.windows[noteA.id].titleHeight, 140)
  assert.equal(state.windows[noteA.id].fullWidth, 400)
  assert.equal(state.windows[noteA.id].fullHeight, 500)
  const status = await ctx.manager.status()
  assert.deepEqual(status.open, [noteA.id])
  assert.equal(status.available, true)
})

test('legacy desktop.json is migrated on disk to mode + per-mode sizes on first reconcile', async t => {
  const note = { id: 'legacy-note', title: '旧状态', body: 'x', color: 'mint', createdAt: 1, updatedAt: 2 }
  const ctx = await setup(t, { launch: false, seedNotes: [note] })
  await mkdir(path.dirname(ctx.desktopFile), { recursive: true })
  await writeFile(
    ctx.desktopFile,
    `${JSON.stringify({
      version: 1,
      open: [note.id],
      windows: { [note.id]: { x: 50, y: 60, width: 420, height: 500, pinned: true, opacity: 0.68 } },
    })}\n`,
    'utf8',
  )
  const status = await ctx.manager.status()
  assert.deepEqual(status.open, [note.id])
  const state = await readJson(ctx.desktopFile)
  assert.deepEqual(state, {
    version: 1,
    open: [note.id],
    windows: {
      [note.id]: {
        x: 50, y: 60, width: 340, height: 140,
        mode: 'title',
        titleWidth: 340, titleHeight: 140,
        fullWidth: 420, fullHeight: 500,
        pinned: true, opacity: 0.68,
      },
    },
  })
  assert.ok(ctx.logs.some(line => line.includes('已把旧桌面状态文件迁移')))
  assert.equal(ctx.spawns(), 0, 'migration alone must not start the Helper')
})

test('restore without an Electron binary reports a readable error and never downloads; open retries with download', async t => {
  const note = { id: 'need-electron', title: '缺运行时', body: 'B', color: 'graphite', createdAt: 1, updatedAt: 2 }
  let downloads = 0
  const ctx = await setup(t, {
    launch: false,
    seedNotes: [note],
    resolveElectron: () => undefined,
    ensureElectron: async () => {
      downloads += 1
      return { exePath: path.join(os.tmpdir(), 'definitely-missing-electron-binary'), downloaded: true }
    },
  })
  await mkdir(path.dirname(ctx.desktopFile), { recursive: true })
  await writeFile(ctx.desktopFile, `${JSON.stringify({ version: 1, open: [note.id], windows: { [note.id]: { pinned: true, opacity: 0.68 } } })}\n`, 'utf8')

  const restored = await ctx.manager.restore()
  assert.deepEqual(restored, { started: false })
  assert.equal(downloads, 0, 'restore must not download Electron')
  assert.equal(ctx.spawns(), 0)
  const status = await ctx.manager.status()
  assert.deepEqual(status.open, [note.id], 'open state is preserved for a later retry')
  assert.equal(status.available, true)
  assert.match(status.error, /未找到 Electron/)
  assert.match(status.error, /DSH_TIPS_ELECTRON_PATH/)

  await assert.rejects(
    () => ctx.manager.openNote(note.id),
    error => error instanceof TipsError && error.status === 503 && error.code === 'desktop-unavailable',
  )
  assert.equal(downloads, 1, 'an explicit open triggers the on-demand download path')
  assert.equal(ctx.spawns(), 0, 'a missing binary after download is reported, not silently spawned')
})

test('window reports and desktop saves keep validation, conflict, backup and updatedAt semantics', async t => {
  const seeded = {
    id: 'note-a',
    title: '原题',
    body: '原文',
    color: 'amber',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_001,
  }
  const ctx = await setup(t, { seedNotes: [seeded] })
  const a = (await ctx.store.list())[0]
  assert.equal(a.id, seeded.id)

  await ctx.manager.openNote(a.id)
  await waitFor(async () => (await readJson(ctx.desktopFile)).windows[a.id]?.x === 120, 9000, 'initial bounds')

  const reported = await ctx.manager.updateWindow({
    id: a.id,
    pinned: false,
    opacity: 0.471,
    x: -10,
    y: 20,
    width: 99999,
    height: 10,
  })
  assert.equal(reported.open, true)
  assert.equal(reported.window.pinned, false)
  assert.equal(reported.window.opacity, 0.47)
  assert.equal(reported.window.x, -10)
  assert.equal(reported.window.y, 20)
  assert.equal(reported.window.width, 1200)
  assert.equal(reported.window.height, 124, 'title-mode heights clamp to their own 124px minimum')
  assert.equal(reported.window.mode, 'title')
  assert.equal(reported.window.titleWidth, 1200)
  assert.equal(reported.window.titleHeight, 124)
  assert.equal(reported.window.fullWidth, 380)
  assert.equal(reported.window.fullHeight, 460)
  let state = await readJson(ctx.desktopFile)
  assert.equal(state.windows[a.id].pinned, false)
  assert.equal(state.windows[a.id].opacity, 0.47)

  // Mode switching is persisted and each mode remembers its own size; x/y stay shared.
  const toFull = await ctx.manager.updateWindow({ id: a.id, mode: 'full', x: -10, y: 20, width: 420, height: 500 })
  assert.equal(toFull.window.mode, 'full')
  assert.equal(toFull.window.x, -10)
  assert.equal(toFull.window.y, 20)
  assert.equal(toFull.window.width, 420)
  assert.equal(toFull.window.height, 500)
  assert.equal(toFull.window.fullWidth, 420)
  assert.equal(toFull.window.fullHeight, 500)
  assert.equal(toFull.window.titleWidth, 1200)
  assert.equal(toFull.window.titleHeight, 124)
  const toTitle = await ctx.manager.updateWindow({ id: a.id, mode: 'title', x: -10, y: 20, width: 360, height: 150 })
  assert.equal(toTitle.window.mode, 'title')
  assert.equal(toTitle.window.width, 360)
  assert.equal(toTitle.window.height, 150)
  assert.equal(toTitle.window.titleWidth, 360)
  assert.equal(toTitle.window.titleHeight, 150)
  assert.equal(toTitle.window.fullWidth, 420, 'the full-mode size survives a compact resize')
  assert.equal(toTitle.window.fullHeight, 500)
  const backToFull = await ctx.manager.updateWindow({ id: a.id, mode: 'full', x: -10, y: 20, width: 420, height: 500 })
  assert.equal(backToFull.window.mode, 'full')
  assert.equal(backToFull.window.width, 420, 'switching back restores the full size, not the compact size')
  assert.equal(backToFull.window.height, 500)
  assert.equal(backToFull.window.titleWidth, 360, 'the compact size survives a full resize')
  assert.equal(backToFull.window.titleHeight, 150)
  assert.equal(backToFull.window.pinned, false)
  assert.equal(backToFull.window.opacity, 0.47)
  const titleOnly = await ctx.manager.updateWindow({ id: a.id, mode: 'title' })
  assert.equal(titleOnly.window.mode, 'title')
  assert.equal(titleOnly.window.width, 360, 'a mode-only patch uses the remembered size for that mode')
  assert.equal(titleOnly.window.height, 150)
  const fullAgain = await ctx.manager.updateWindow({ id: a.id, mode: 'full' })
  assert.equal(fullAgain.window.width, 420)
  assert.equal(fullAgain.window.height, 500)
  state = await readJson(ctx.desktopFile)
  assert.equal(state.windows[a.id].mode, 'full')
  assert.equal(state.windows[a.id].fullWidth, 420)
  assert.equal(state.windows[a.id].titleWidth, 360)
  await assert.rejects(() => ctx.manager.updateWindow({ id: a.id, mode: 'large' }), /mode/)

  await assert.rejects(() => ctx.manager.updateWindow({ id: a.id, closed: 'yes' }), /closed/)
  await assert.rejects(() => ctx.manager.updateWindow({ id: 'ghost', pinned: true }), error => error instanceof TipsError && error.code === 'not-open' && error.status === 409)
  await assert.rejects(() => ctx.manager.updateWindow({ id: a.id, opacity: 'dark' }), /opacity/)

  // DSH edits the note while the desktop window still holds the old revision.
  const editedInDsh = await ctx.store.update(a.id, { body: 'DSH 新内容' })
  await assert.rejects(
    () => ctx.manager.saveNote({ id: a.id, title: '桌面编辑', body: '桌面内容', baseUpdatedAt: a.updatedAt }),
    error => error instanceof TipsError
      && error.code === 'conflict'
      && error.status === 409
      && error.extra.latest.updatedAt === editedInDsh.updatedAt
      && error.extra.latest.body === 'DSH 新内容',
  )
  assert.equal((await ctx.store.list())[0].body, 'DSH 新内容', 'a stale save must not overwrite the DSH edit')

  const saved = await ctx.manager.saveNote({ id: a.id, title: '桌面编辑', body: '桌面内容', baseUpdatedAt: editedInDsh.updatedAt })
  assert.equal(saved.note.title, '桌面编辑')
  assert.equal(saved.note.body, '桌面内容')
  assert.equal(saved.note.color, 'amber', 'desktop editing keeps the note colour')
  assert.ok(saved.note.updatedAt > editedInDsh.updatedAt)

  const backup = JSON.parse(await readFile(`${ctx.store.file}.bak`, 'utf8'))
  assert.equal(backup.version, 1)
  assert.equal(backup.notes[0].title, '原题')
  assert.equal(backup.notes[0].body, '原文')
  const onDisk = JSON.parse(await readFile(ctx.store.file, 'utf8'))
  assert.equal(onDisk.version, 1)
  assert.equal(onDisk.notes[0].title, '桌面编辑')
  assert.equal(onDisk.notes[0].body, '桌面内容')

  await assert.rejects(() => ctx.manager.saveNote({ id: a.id, body: 5 }), /正文必须是文本/)
  await assert.rejects(() => ctx.manager.saveNote({ id: a.id, body: 'x'.repeat(200_001) }), /200000/)
  await assert.rejects(() => ctx.manager.saveNote({ id: 'missing', body: 'x' }), error => error instanceof TipsError && error.status === 404)

  const closed = await ctx.manager.updateWindow({ id: a.id, closed: true })
  assert.deepEqual(closed, { id: a.id, open: false })
  state = await readJson(ctx.desktopFile)
  assert.deepEqual(state.open, [])
  assert.equal((await ctx.store.list()).length, 1, 'closing the desktop window must not delete the note')
  await waitFor(() => ctx.manager.helperPid() === null, 9000, 'idle stop after closing the last note')
})

test('forgetNote and status drop stale entries for deleted notes', async t => {
  const ctx = await setup(t)
  const a = await ctx.store.create({ title: 'A' })
  const b = await ctx.store.create({ title: 'B' })
  await ctx.manager.openNote(a.id)
  await ctx.manager.openNote(b.id)
  await waitFor(async () => (await readJson(ctx.desktopFile)).windows[a.id]?.x === 120, 9000, 'bounds report')

  assert.equal(await ctx.manager.forgetNote(a.id), true)
  let state = await readJson(ctx.desktopFile)
  assert.deepEqual(state.open, [b.id])
  assert.equal(Object.hasOwn(state.windows, a.id), false)

  await ctx.store.remove(b.id)
  const status = await ctx.manager.status()
  assert.deepEqual(status.open, [], 'status filters notes that no longer exist')
  state = await readJson(ctx.desktopFile)
  assert.deepEqual(state, { version: 1, open: [], windows: {} })
  await waitFor(() => ctx.manager.helperPid() === null, 9000, 'idle stop after the last note disappears')
})

test('bridge bootstrap only exposes open notes and their window state', async t => {
  const ctx = await setup(t)
  const a = await ctx.store.create({ title: 'Bootstrap A', body: 'alpha', color: 'mint' })
  const b = await ctx.store.create({ title: 'Bootstrap B', body: 'beta', color: 'indigo' })
  await ctx.manager.openNote(a.id)
  await waitFor(async () => (await readJson(ctx.desktopFile)).windows[a.id]?.x === 120, 9000, 'bounds report')
  const boot = await ctx.manager.bootstrap()
  assert.deepEqual(boot.open, [a.id])
  assert.deepEqual(boot.notes, [{ id: a.id, title: 'Bootstrap A', body: 'alpha', color: 'mint', updatedAt: a.updatedAt }])
  assert.equal(Object.hasOwn(boot.windows, a.id), true)
  assert.equal(Object.hasOwn(boot.windows, b.id), false)
  assert.equal(boot.windows[a.id].x, 120)
  assert.equal('token' in boot, false)
})

test('an unexpected helper exit is reported and a later open restarts it', async t => {
  let latestChild = null
  const ctx = await setup(t, { onSpawn: child => { latestChild = child } })
  const a = await ctx.store.create({ title: 'Crash test', body: 'x' })
  await ctx.manager.openNote(a.id)
  await waitFor(async () => (await readJson(ctx.desktopFile)).windows[a.id]?.x === 120, 9000, 'bounds report')
  assert.equal(ctx.spawns(), 1)
  assert.ok(latestChild !== null && latestChild.pid > 0)

  latestChild.kill()
  await waitFor(() => ctx.manager.helperPid() === null, 9000, 'helper exit to be noticed')
  const status = await ctx.manager.status()
  assert.deepEqual(status.open, [a.id], 'the pinned intent is kept for a retry')
  assert.match(status.error, /意外退出|已退出/)

  const again = await ctx.manager.openNote(a.id)
  assert.deepEqual(again, { id: a.id, open: true })
  assert.equal(ctx.spawns(), 2, 'a later open starts a fresh helper')
  await waitFor(() => ctx.manager.helperPid() !== null && ctx.manager.isHelperRunning(), 9000, 'new helper ready')
  await waitFor(async () => (await readJson(ctx.desktopFile)).windows[a.id]?.x === 120, 9000, 'new helper bounds report')
  const healthy = await ctx.manager.status()
  assert.equal(healthy.error, undefined, 'a successful retry clears the old error')
})
