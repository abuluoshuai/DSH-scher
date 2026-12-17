import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createTipsStore } from '../lib/store.js'
import { createDesktopManager } from '../lib/desktop.js'
import { defaultElectronExe, hasGraphicalDisplay, isNonEmptyFile } from '../lib/electron-runtime.js'

const ELECTRON = process.env.DSH_TIPS_E2E_ELECTRON || defaultElectronExe()
const PLUGIN_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

function skipReason() {
  if (process.env.DSH_TIPS_E2E !== '1') return 'set DSH_TIPS_E2E=1 to run the real Electron smoke tests'
  if (!hasGraphicalDisplay()) return 'no graphical display (DISPLAY/WAYLAND_DISPLAY missing)'
  if (!isNonEmptyFile(ELECTRON)) return `Electron binary not found at ${ELECTRON}`
  return false
}

const SKIP = skipReason()

const INITIAL_TITLE = 'E2E 初始便笺'
const INITIAL_BODY = [
  '# 周五 · 桌面便笺',
  '',
  '把想法钉在桌面上，**抬眼就能看到**。',
  '',
  '## 今天要做的',
  '- [x] 整理本周的读书笔记',
  '- [ ] 给设计稿补上磨砂玻璃质感',
  '',
  '| 项目 | 状态 | 备注 |',
  '|:---|:---:|---|',
  '| 桌面便笺 | 进行中 | 半透明磨砂玻璃 |',
  '',
  '> 慢一点，也是在前进。',
  '',
  '```js',
  "const note = { title: '周五' }",
  '```',
  '',
  '原始 HTML 不应执行：<img src=x onerror="window.__pwned=1"> 与 <script>window.__pwned=2</script>',
  '',
  '更多见 [DeepSeek Harness](https://github.com/deepseek-ai)。',
].join('\n')

const EDITED_TITLE = '桌面编辑 · 来自窗口'
const EXTERNAL_TITLE = 'DSH 主界面更新'
const EXTERNAL_BODY = '### 来自 DSH 的更新\n\n- 桌面编辑态不会被粗暴覆盖\n- 保存前会提示冲突'

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms))
}

async function waitFor(check, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value) return value
    } catch (error) {
      last = error
    }
    await sleep(100)
  }
  throw new Error(`timed out waiting for ${label}${last ? `: ${last.message}` : ''}`)
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code !== 'ESRCH'
  }
}

function testLogger() {
  const logs = []
  const logger = {
    info: message => logs.push({ level: 'info', message: String(message) }),
    warn: message => logs.push({ level: 'warn', message: String(message) }),
    error: message => logs.push({ level: 'error', message: String(message) }),
    debug: message => logs.push({ level: 'debug', message: String(message) }),
  }
  return { logs, logger }
}

test(
  'real Electron: glass window, pin/opacity/edit/conflict/close round-trips and Host dispose kills the helper',
  { skip: SKIP, timeout: 180_000 },
  async t => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-e2e-'))
    const home = path.join(dir, 'home')
    const notesDir = path.join(home, 'dsh-tips')
    await mkdir(notesDir, { recursive: true })
    const desktopFile = path.join(notesDir, 'desktop.json')
    const notesFile = path.join(notesDir, 'notes.json')
    const smokeOut = path.join(dir, 'smoke')
    await writeFile(
      notesFile,
      `${JSON.stringify({
        version: 1,
        notes: [{ id: 'e2e-note', title: INITIAL_TITLE, body: INITIAL_BODY, color: 'mint', createdAt: 1000, updatedAt: 2000 }],
      }, null, 2)}\n`,
      'utf8',
    )
    const store = createTipsStore({ home })
    const { logs, logger } = testLogger()
    let helperChild = null
    const manager = createDesktopManager({
      store,
      home,
      logger,
      electronPath: ELECTRON,
      helperEnv: {
        DSH_TIPS_SMOKE: '1',
        DSH_TIPS_SMOKE_OUT: smokeOut,
        DSH_TIPS_SMOKE_DELAY_MS: '300',
      },
      idleStopMs: 60_000,
      readyTimeoutMs: 30_000,
      pollMs: 300,
      onSpawn: child => { helperChild = child },
    })
    t.after(async () => {
      try {
        await manager.dispose()
      } catch {
        /* ignore */
      }
      if (helperChild && helperChild.exitCode === null && helperChild.signalCode === null) {
        try { helperChild.kill() } catch { /* ignore */ }
      }
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {})
    })

    const opened = await manager.openNote('e2e-note')
    assert.deepEqual(opened, { id: 'e2e-note', open: true })
    assert.ok(helperChild !== null && helperChild.pid > 0, 'the Host spawned the real Electron helper')
    const helperPid = helperChild.pid

    // Poll the real files while the Helper drives the renderer UI, so we prove
    // the intermediate values really reached disk (not only the in-memory state).
    const seen = {
      open: false,
      pinnedFalse: false,
      pinnedTrueAgain: false,
      opacity30: false,
      opacity42: false,
      editedTitle: false,
      editedBody: false,
      externalTitle: false,
      openEmptyAtEnd: false,
    }
    let smoke = null
    let lastNotes = null
    let lastDesktop = null
    const deadline = Date.now() + 120_000
    while (Date.now() < deadline) {
      try {
        lastDesktop = await readJson(desktopFile)
        if (lastDesktop.open.includes('e2e-note')) seen.open = true
        const win = lastDesktop.windows && lastDesktop.windows['e2e-note']
        if (win && win.pinned === false) seen.pinnedFalse = true
        if (win && win.pinned === true && seen.pinnedFalse) seen.pinnedTrueAgain = true
        if (win && Math.abs(win.opacity - 0.3) < 0.001) seen.opacity30 = true
        if (win && Math.abs(win.opacity - 0.42) < 0.001) seen.opacity42 = true
        if (lastDesktop.open.length === 0 && seen.opacity42) seen.openEmptyAtEnd = true
      } catch {
        /* atomic rename can briefly hide the file on Windows */
      }
      try {
        lastNotes = await readJson(notesFile)
        const note = lastNotes.notes[0]
        if (note && note.title === EDITED_TITLE) seen.editedTitle = true
        if (note && note.title === EDITED_TITLE && note.body.includes('桌面窗口也能编辑')) seen.editedBody = true
        if (note && note.title === EXTERNAL_TITLE) seen.externalTitle = true
      } catch {
        /* ignore transient read errors */
      }
      try {
        smoke = await readJson(path.join(smokeOut, 'smoke-result.json'))
        break
      } catch {
        /* not finished yet */
      }
      await sleep(60)
    }
    if (smoke === null) {
      assert.fail(`smoke-result.json was not written; helperPid=${helperPid}; logs=${JSON.stringify(logs.slice(-40))}`)
    }

    assert.equal(smoke.ok, true, `smoke failed: ${smoke.error}\n${JSON.stringify(smoke.errors)}`)
    assert.equal(smoke.errors.length, 0)

    // ── initial glass render ───────────────────────────────────────────────
    const initial = smoke.steps.initial
    assert.equal(initial.title, INITIAL_TITLE)
    assert.equal(initial.color, 'mint')
    assert.equal(initial.pinPressed, 'true')
    assert.equal(initial.opacityText, '68%')
    assert.equal(initial.opacitySlider, '68')
    assert.equal(initial.alpha, '0.68')
    assert.equal(initial.bodyBackground, 'rgba(0, 0, 0, 0)', 'the body must stay fully transparent')
    assert.equal(initial.htmlBackground, 'rgba(0, 0, 0, 0)')
    assert.match(initial.cardBackgroundColor, /^rgba\(10, 52, 46, 0\.\d+\)$/, 'mint tint with partial alpha')
    assert.ok(Number(initial.cardBackgroundColor.match(/, (0\.\d+)\)$/)[1]) < 1, 'the card background is translucent')
    assert.match(initial.cardBackgroundImage, /radial-gradient/)
    assert.match(initial.cardBackgroundImage, /linear-gradient/)
    assert.match(initial.cardBackdropFilter, /blur\(24px\)/)
    assert.equal(initial.cardBorderRadius, '22px')
    assert.match(initial.grainBackground, /data:image\/svg\+xml/)
    assert.equal(initial.grainOpacity, '0.17')
    assert.equal(initial.grainBlend, 'overlay')
    assert.match(initial.rimBackground, /linear-gradient/)
    assert.equal(initial.textColor, 'rgb(242, 255, 251)', 'mint ink stays fully opaque')
    assert.equal(initial.textOpacity, '1')
    assert.equal(initial.alwaysOnTop, true)
    assert.equal(initial.windowBounds.width, 380)
    assert.equal(initial.windowBounds.height, 460)
    assert.ok(Number.isFinite(initial.windowBounds.x) && Number.isFinite(initial.windowBounds.y))
    assert.deepEqual(initial.innerSize, { width: 380, height: 460 })
    assert.equal(initial.markdown.tables, 1)
    assert.equal(initial.markdown.codeBlocks, 1)
    assert.equal(initial.markdown.tasks, 2)
    assert.deepEqual(initial.markdown.links, ['https://github.com/deepseek-ai'])
    assert.equal(initial.markdown.images, 0, 'raw <img> must not become a DOM element')
    assert.equal(initial.markdown.scripts, 0, 'raw <script> must not become a DOM element')
    assert.equal(initial.markdown.iframes, 0)
    assert.equal(initial.markdown.literalRawImgText, true, 'raw HTML is shown as literal text')

    // ── pin off → on ──────────────────────────────────────────────────────
    assert.equal(smoke.steps.pin.off.hostPinned, false)
    assert.equal(smoke.steps.pin.off.alwaysOnTop, false)
    assert.equal(smoke.steps.pin.off.domPressed, 'false')
    assert.equal(smoke.steps.pin.on.hostPinned, true)
    assert.equal(smoke.steps.pin.on.alwaysOnTop, true)
    assert.equal(smoke.steps.pin.on.domPressed, 'true')

    // ── opacity 30% and 42% ───────────────────────────────────────────────
    const thirty = smoke.steps.opacity.thirty
    const fortyTwo = smoke.steps.opacity.fortyTwo
    assert.equal(thirty.hostOpacity, 0.3)
    assert.equal(thirty.alpha, '0.3')
    assert.equal(thirty.slider, '30')
    assert.equal(thirty.text, '30%')
    assert.equal(thirty.textColor, 'rgb(242, 255, 251)', 'text stays opaque at 30%')
    assert.equal(thirty.textOpacity, '1')
    assert.match(thirty.cardBackground, /^rgba\(10, 52, 46, 0\.635\)$/)
    assert.equal(fortyTwo.hostOpacity, 0.42)
    assert.equal(fortyTwo.alpha, '0.42')
    assert.equal(fortyTwo.slider, '42')
    assert.equal(fortyTwo.text, '42%')
    assert.equal(fortyTwo.textColor, 'rgb(242, 255, 251)')
    assert.equal(fortyTwo.textOpacity, '1')
    assert.match(fortyTwo.cardBackground, /^rgba\(10, 52, 46, 0\.69\)$/)
    assert.ok(parseFloat(thirty.cardBackground.match(/, (0\.\d+)\)$/)[1]) < parseFloat(fortyTwo.cardBackground.match(/, (0\.\d+)\)$/)[1]), 'lower slider = more translucent')

    // ── desktop edit saved through the Host store ─────────────────────────
    assert.equal(smoke.steps.edit.host.title, EDITED_TITLE)
    assert.equal(smoke.steps.edit.host.color, 'mint')
    assert.ok(smoke.steps.edit.host.bodyLength > 100)
    assert.equal(smoke.steps.edit.view.title, EDITED_TITLE)
    assert.ok(smoke.steps.edit.view.tables >= 1)
    assert.ok(smoke.steps.edit.view.codeBlocks >= 1)
    assert.equal(smoke.steps.edit.view.toast, '已保存')

    // ── external update while editing → conflict banner, draft kept ───────
    assert.equal(smoke.steps.conflict.draftPreserved, true)
    assert.equal(smoke.steps.conflict.stillEditing, true)
    assert.match(smoke.steps.conflict.banner, /已在 DSH 中更新/)
    assert.equal(smoke.steps.conflict.viewTitle, EXTERNAL_TITLE)

    // ── close only unpins ─────────────────────────────────────────────────
    assert.equal(smoke.steps.close.noteVisibleBeforeClose, true)
    assert.deepEqual(smoke.steps.close.openAfter, [])
    assert.equal(smoke.steps.close.windowDestroyed, true)

    // Intermediate values were visible on disk while the helper was working.
    assert.equal(seen.open, true, 'desktop.json recorded the open note')
    assert.equal(seen.pinnedFalse, true, 'desktop.json saw pinned:false')
    assert.equal(seen.pinnedTrueAgain, true, 'desktop.json saw pinned:true after re-pin')
    assert.equal(seen.opacity30, true, 'desktop.json saw opacity 0.30')
    assert.equal(seen.opacity42, true, 'desktop.json saw opacity 0.42')
    assert.equal(seen.editedTitle, true, 'notes.json saw the desktop-edited title')
    assert.equal(seen.editedBody, true, 'notes.json saw the desktop-edited body')
    assert.equal(seen.externalTitle, true, 'notes.json saw the external DSH update')
    assert.equal(seen.openEmptyAtEnd, true, 'desktop.json returned to an empty open list')

    // ── final persisted documents & backup ────────────────────────────────
    const finalNotes = await readJson(notesFile)
    assert.equal(finalNotes.version, 1)
    assert.equal(finalNotes.notes.length, 1)
    assert.equal(finalNotes.notes[0].id, 'e2e-note')
    assert.equal(finalNotes.notes[0].title, EXTERNAL_TITLE)
    assert.equal(finalNotes.notes[0].body, EXTERNAL_BODY)
    assert.equal(finalNotes.notes[0].color, 'mint', 'desktop editing must not change the colour')
    assert.equal(finalNotes.notes[0].createdAt, 1000)
    assert.ok(finalNotes.notes[0].updatedAt > 2000)

    const backup = await readJson(`${notesFile}.bak`)
    assert.equal(backup.version, 1)
    assert.equal(backup.notes[0].title, INITIAL_TITLE, 'the first write keeps the pre-edit notes as notes.json.bak')
    assert.equal(backup.notes[0].body, INITIAL_BODY)

    const finalDesktop = await readJson(desktopFile)
    assert.deepEqual(finalDesktop, { version: 1, open: [], windows: {} })
    assert.equal(await stat(path.join(home, 'dsh-tips', 'helper-profile')).then(info => info.isDirectory()), true, 'Chromium profile lives under the temp home')

    // ── screenshots ───────────────────────────────────────────────────────
    assert.deepEqual(
      smoke.screenshots.map(file => path.basename(file)).sort(),
      ['smoke-conflict.png', 'smoke-edited.png', 'smoke-editing.png', 'smoke-external-update.png', 'smoke-initial.png', 'smoke-opacity-30.png', 'smoke-opacity-42.png'].sort(),
    )
    for (const file of smoke.screenshots) {
      const info = await stat(file)
      assert.ok(info.size > 20_000, `${path.basename(file)} looks empty (${info.size} bytes)`)
      const bytes = await readFile(file)
      assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${path.basename(file)} is a PNG`)
    }

    // ── no hidden helper errors ───────────────────────────────────────────
    assert.deepEqual(logs.filter(entry => entry.level === 'error'), [], 'no error-level Host logs')
    const suspicious = logs.filter(entry =>
      /失败|crashed|uncaught|renderer console \[error\]|create window failed|window load failed|bootstrap failed|smoke failed/i.test(entry.message),
    )
    assert.deepEqual(suspicious, [], 'no helper/renderer failures in the Host log')

    // ── Host dispose kills the helper ─────────────────────────────────────
    assert.equal(manager.helperPid(), helperPid)
    assert.equal(manager.isHelperRunning(), true)
    const exited = new Promise(resolve => {
      helperChild.once('exit', (code, signal) => resolve({ code, signal }))
    })
    const startedAt = Date.now()
    await manager.dispose()
    const exit = await Promise.race([
      exited,
      sleep(8000).then(() => ({ timeout: true })),
    ])
    assert.equal(exit.timeout, undefined, 'helper reported exit after Host dispose')
    assert.ok(Date.now() - startedAt < 8000)
    await waitFor(() => !pidAlive(helperPid), 5000, 'helper process to disappear')
    assert.equal(manager.helperPid(), null)
    assert.equal(manager.isHelperRunning(), false)
    assert.deepEqual(await readJson(desktopFile), { version: 1, open: [], windows: {} })

    // Attach the logs to the test output for manual inspection.
    t.diagnostic(`helper pid ${helperPid} exited with ${JSON.stringify(exit)} in ${Date.now() - startedAt}ms`)
    t.diagnostic(`smoke screenshots: ${smokeOut}`)
  },
)

test(
  'real Electron: killing the Host process makes the orphaned helper exit on its own',
  { skip: SKIP, timeout: 120_000 },
  async t => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-e2e-crash-'))
    const home = path.join(dir, 'home')
    await mkdir(path.join(home, 'dsh-tips'), { recursive: true })
    await writeFile(
      path.join(home, 'dsh-tips', 'notes.json'),
      `${JSON.stringify({
        version: 1,
        notes: [{ id: 'crash-note', title: 'Host 崩溃恢复', body: '**orphan test**', color: 'sky', createdAt: 1, updatedAt: 2 }],
      })}\n`,
      'utf8',
    )
    const childScript = path.join(dir, 'host-child.mjs')
    const pidFile = path.join(dir, 'helper.pid')
    const readyFile = path.join(dir, 'ready')
    const desktopModule = pathToFileURL(path.join(PLUGIN_ROOT, 'lib', 'desktop.js')).href
    const storeModule = pathToFileURL(path.join(PLUGIN_ROOT, 'lib', 'store.js')).href
    await writeFile(
      childScript,
      [
        "import { writeFileSync } from 'node:fs'",
        `const { createTipsStore } = await import(${JSON.stringify(storeModule)})`,
        `const { createDesktopManager } = await import(${JSON.stringify(desktopModule)})`,
        'const home = process.env.TEST_HOME',
        'const store = createTipsStore({ home })',
        'const logger = { info() {}, warn() {}, error() {}, debug() {} }',
        `const manager = createDesktopManager({ store, home, logger, electronPath: process.env.TEST_ELECTRON, idleStopMs: 60000, readyTimeoutMs: 30000, onSpawn: child => writeFileSync(process.env.TEST_PIDFILE, String(child.pid)), })`,
        "await manager.openNote('crash-note')",
        "writeFileSync(process.env.TEST_READYFILE, 'ready')",
        'setInterval(() => {}, 1000)',
      ].join('\n'),
      'utf8',
    )
    let hostChild = null
    let helperPid = 0
    t.after(async () => {
      if (hostChild && hostChild.exitCode === null && hostChild.signalCode === null) {
        try { hostChild.kill() } catch { /* ignore */ }
      }
      if (helperPid > 0 && pidAlive(helperPid)) {
        try { process.kill(helperPid) } catch { /* ignore */ }
      }
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {})
    })

    hostChild = spawn(process.execPath, [childScript], {
      env: { ...process.env, TEST_HOME: home, TEST_PIDFILE: pidFile, TEST_READYFILE: readyFile, TEST_ELECTRON: ELECTRON },
      stdio: 'ignore',
      windowsHide: true,
    })
    const hostExit = new Promise(resolve => hostChild.once('exit', (code, signal) => resolve({ code, signal })))
    await waitFor(async () => (await readFile(readyFile, 'utf8')) === 'ready', 40_000, 'child Host to open the note')
    helperPid = Number.parseInt(await readFile(pidFile, 'utf8'), 10)
    assert.ok(Number.isFinite(helperPid) && helperPid > 0, 'child Host reported its helper pid')
    assert.equal(pidAlive(helperPid), true)
    assert.ok(hostChild.pid > 0)

    // Hard-kill the Host process (TerminateProcess on Windows) without any cleanup.
    hostChild.kill()
    await Promise.race([hostExit, sleep(8000)])
    await waitFor(() => !pidAlive(helperPid), 20_000, 'orphaned helper to self-exit after Host death')
    t.diagnostic(`helper ${helperPid} exited on its own after host ${hostChild.pid} was killed`)
  },
)

test(
  'real Electron: a Host restart restores pinned notes and clamps off-screen saved bounds',
  { skip: SKIP, timeout: 120_000 },
  async t => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-e2e-restore-'))
    const home = path.join(dir, 'home')
    const notesDir = path.join(home, 'dsh-tips')
    await mkdir(notesDir, { recursive: true })
    await writeFile(
      path.join(notesDir, 'notes.json'),
      `${JSON.stringify({
        version: 1,
        notes: [{ id: 'restore-note', title: '重启后恢复', body: '**restore**', color: 'amber', createdAt: 1, updatedAt: 2 }],
      })}\n`,
      'utf8',
    )
    // Saved while the old secondary monitor existed; on the next start that
    // position is off-screen and the Helper must clamp + report it back.
    await writeFile(
      path.join(notesDir, 'desktop.json'),
      `${JSON.stringify({
        version: 1,
        open: ['restore-note'],
        windows: {
          'restore-note': { x: 99999, y: 99999, width: 420, height: 500, pinned: false, opacity: 0.52, focusAt: 5 },
        },
      }, null, 2)}\n`,
      'utf8',
    )
    const store = createTipsStore({ home })
    const { logs, logger } = testLogger()
    const manager = createDesktopManager({
      store,
      home,
      logger,
      electronPath: ELECTRON,
      helperEnv: { DSH_TIPS_DEBUG: '1' },
      idleStopMs: 60_000,
      readyTimeoutMs: 30_000,
      pollMs: 300,
    })
    t.after(async () => {
      try { await manager.dispose() } catch { /* ignore */ }
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {})
    })

    const restored = await manager.restore()
    assert.deepEqual(restored, { started: true })
    assert.ok(manager.helperPid() > 0)
    assert.equal(manager.isHelperRunning(), true)

    const stateFile = path.join(notesDir, 'desktop.json')
    const state = await waitFor(async () => {
      const snapshot = await readJson(stateFile)
      const win = snapshot.windows['restore-note']
      return win && win.x !== 99999 ? snapshot : null
    }, 20_000, 'restored helper to clamp and report the saved bounds')
    const win = state.windows['restore-note']
    assert.deepEqual(state.open, ['restore-note'])
    assert.equal(win.width, 420)
    assert.equal(win.height, 500)
    assert.equal(win.pinned, false, 'saved unpinned state survives a restart')
    assert.equal(win.opacity, 0.52, 'saved opacity survives a restart')
    assert.equal(win.focusAt, 5)
    assert.ok(win.x !== 99999 && Math.abs(win.x) <= 100_000, 'off-screen x was clamped onto a real display')
    assert.ok(win.y !== 99999 && Math.abs(win.y) <= 100_000, 'off-screen y was clamped onto a real display')
    assert.deepEqual(logs.filter(entry => entry.level === 'error'), [])
    assert.ok(logs.some(entry => entry.message.includes('已恢复 1 篇桌面便笺')))

    // Unpinning from the Host side (the DSH UI path) closes the real window on
    // the Helper's next poll without touching the note itself.
    assert.deepEqual(await manager.closeNote('restore-note'), { id: 'restore-note', open: false })
    await waitFor(
      () => logs.some(entry => entry.message.includes('window closed (restore-note)')),
      9000,
      'Helper to destroy the window after the Host unpinned the note',
    )
    const afterClose = await readJson(stateFile)
    assert.deepEqual(afterClose, { version: 1, open: [], windows: {} })
    const stillThere = JSON.parse(await readFile(path.join(notesDir, 'notes.json'), 'utf8'))
    assert.equal(stillThere.notes[0].title, '重启后恢复', 'unpinning must not delete the note')

    const pid = manager.helperPid()
    await manager.dispose()
    await waitFor(() => !pidAlive(pid), 8000, 'restored helper to exit after dispose')
    t.diagnostic(`restored bounds after clamp: ${JSON.stringify(win)}`)
  },
)
