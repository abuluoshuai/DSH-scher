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
      initialCompact: false,
      pinnedFalse: false,
      pinnedTrueAgain: false,
      opacity30: false,
      opacity42: false,
      fullMode: false,
      fullResized: false,
      compactResized: false,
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
        if (win && win.mode === 'title' && win.width === 340 && win.height === 140 && win.titleWidth === 340 && win.titleHeight === 140) seen.initialCompact = true
        if (win && win.pinned === false) seen.pinnedFalse = true
        if (win && win.pinned === true && seen.pinnedFalse) seen.pinnedTrueAgain = true
        if (win && Math.abs(win.opacity - 0.3) < 0.001) seen.opacity30 = true
        if (win && Math.abs(win.opacity - 0.42) < 0.001) seen.opacity42 = true
        if (win && win.mode === 'full') seen.fullMode = true
        if (win && win.mode === 'full' && win.fullWidth === 420 && win.fullHeight === 500) seen.fullResized = true
        if (win && win.mode === 'full' && win.titleWidth === 360 && win.titleHeight === 150) seen.compactResized = true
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

    // ── initial compact (title-only) glass card ────────────────────────────
    const initial = smoke.steps.initial
    assert.equal(initial.title, INITIAL_TITLE)
    assert.equal(initial.color, 'mint')
    assert.equal(initial.mode, 'title', 'new windows default to the compact title mode')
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
    assert.equal(initial.windowBounds.width, 340, 'compact default width is 340')
    assert.equal(initial.windowBounds.height, 140, 'compact default height is 140')
    assert.ok(Number.isFinite(initial.windowBounds.x) && Number.isFinite(initial.windowBounds.y))
    assert.deepEqual(initial.innerSize, { width: 340, height: 140 })
    assert.equal(initial.compactVisible, true, 'the compact hint area is shown')
    assert.equal(initial.viewHidden, true, 'full Markdown is hidden in compact mode')
    assert.equal(initial.editHidden, true)
    assert.equal(initial.editDisplay, 'none', 'edit is hidden in compact mode until expanded')
    assert.notEqual(initial.pinDisplay, 'none', 'pin stays available in compact mode')
    assert.notEqual(initial.closeDisplay, 'none', 'close stays available in compact mode')
    assert.equal(initial.compactOpenText, '点击展开全文')
    assert.equal(initial.markdown.children, 0, 'the full body is not rendered while compact')
    assert.equal(initial.switch.tag, 'BUTTON')
    assert.equal(initial.switch.role, 'switch')
    assert.equal(initial.switch.checked, 'false', 'the switch starts on the left (标题)')
    assert.equal(initial.switch.disabled, false)
    assert.ok(initial.switch.tabIndex >= 0, 'the switch is keyboard focusable')
    assert.equal(initial.switch.text, '标题全文')
    assert.ok(initial.switch.rect.width > 40)
    assert.equal(initial.switchDisabled, false)
    assert.ok(initial.opacitySlider === '68')
    assert.notEqual(initial.sliderDisplay, 'none')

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

    // ── clicking the compact card (real mouse click on the title) expands it ──
    const expand = smoke.steps.expand
    assert.equal(expand.hostWindow.mode, 'full')
    assert.equal(expand.hostWindow.width, 380, 'expanding uses the default full size')
    assert.equal(expand.hostWindow.height, 460)
    assert.equal(expand.hostWindow.fullWidth, 380)
    assert.equal(expand.hostWindow.fullHeight, 460)
    assert.equal(expand.hostWindow.titleWidth, 340)
    assert.equal(expand.hostWindow.titleHeight, 140)
    assert.equal(expand.dom.mode, 'full')
    assert.equal(expand.dom.viewVisible, true)
    assert.equal(expand.dom.compactVisible, false)
    assert.equal(expand.dom.switch.checked, 'true', 'the switch slides right to 全文')
    assert.notEqual(expand.dom.editDisplay, 'none')
    assert.equal(expand.dom.markdown.tables, 1)
    assert.equal(expand.dom.markdown.codeBlocks, 1)
    assert.equal(expand.dom.markdown.tasks, 2)
    assert.deepEqual(expand.dom.markdown.links, ['https://github.com/deepseek-ai'])
    assert.equal(expand.dom.markdown.images, 0, 'raw <img> must not become a DOM element')
    assert.equal(expand.dom.markdown.scripts, 0, 'raw <script> must not become a DOM element')
    assert.equal(expand.dom.markdown.iframes, 0)
    assert.equal(expand.dom.markdown.literalRawImgText, true, 'raw HTML is shown as literal text')
    assert.equal(expand.windowBounds.width, 380)
    assert.equal(expand.windowBounds.height, 460)
    assert.equal(expand.alwaysOnTop, true)

    // ── full mode: the title bar is a drag surface, not just compact ───────
    const fullDrag = smoke.steps.fullDrag
    assert.equal(fullDrag.mode, 'full')
    assert.equal(fullDrag.dragging, true, 'full-mode title bar pointer gesture enters dragging state')
    assert.equal(fullDrag.after, false, 'pointer up leaves dragging state')
    assert.equal(fullDrag.cursor, 'grabbing', 'full-mode title bar shows the grabbing cursor while dragging')

    // ── separate remembered sizes per mode ────────────────────────────────
    assert.equal(smoke.steps.fullResize.hostWindow.mode, 'full')
    assert.equal(smoke.steps.fullResize.hostWindow.width, 420)
    assert.equal(smoke.steps.fullResize.hostWindow.height, 500)
    assert.equal(smoke.steps.fullResize.hostWindow.fullWidth, 420)
    assert.equal(smoke.steps.fullResize.hostWindow.fullHeight, 500)
    assert.equal(smoke.steps.fullResize.hostWindow.titleWidth, 340)
    assert.equal(smoke.steps.fullResize.hostWindow.titleHeight, 140)

    const titleAgain = smoke.steps.switchToTitle
    assert.equal(titleAgain.hostWindow.mode, 'title', 'the switch slides left back to 标题')
    assert.equal(titleAgain.hostWindow.width, 340, 'switching back restores the compact default size')
    assert.equal(titleAgain.hostWindow.height, 140)
    assert.equal(titleAgain.hostWindow.titleWidth, 340)
    assert.equal(titleAgain.hostWindow.titleHeight, 140)
    assert.equal(titleAgain.hostWindow.fullWidth, 420, 'the full-mode size is remembered')
    assert.equal(titleAgain.hostWindow.fullHeight, 500)
    assert.equal(titleAgain.dom.mode, 'title')
    assert.equal(titleAgain.dom.compactVisible, true)
    assert.equal(titleAgain.dom.viewVisible, false)
    assert.equal(titleAgain.dom.editHidden, true)
    assert.equal(titleAgain.dom.editDisplay, 'none')
    assert.equal(titleAgain.dom.switch.checked, 'false')
    assert.notEqual(titleAgain.dom.pinDisplay, 'none')
    assert.notEqual(titleAgain.dom.closeDisplay, 'none')
    assert.equal(titleAgain.windowBounds.width, 340)
    assert.equal(titleAgain.windowBounds.height, 140)

    assert.equal(smoke.steps.compactResize.hostWindow.mode, 'title')
    assert.equal(smoke.steps.compactResize.hostWindow.width, 360)
    assert.equal(smoke.steps.compactResize.hostWindow.height, 150)
    assert.equal(smoke.steps.compactResize.hostWindow.titleWidth, 360)
    assert.equal(smoke.steps.compactResize.hostWindow.titleHeight, 150)
    assert.equal(smoke.steps.compactResize.hostWindow.fullWidth, 420)
    assert.equal(smoke.steps.compactResize.hostWindow.fullHeight, 500)

    const expandAgain = smoke.steps.expandAgain
    assert.equal(expandAgain.hostWindow.mode, 'full')
    assert.equal(expandAgain.hostWindow.width, 420, 'expanding again restores the resized full size, not the compact size')
    assert.equal(expandAgain.hostWindow.height, 500)
    assert.equal(expandAgain.hostWindow.fullWidth, 420)
    assert.equal(expandAgain.hostWindow.fullHeight, 500)
    assert.equal(expandAgain.hostWindow.titleWidth, 360, 'the resized compact size is remembered')
    assert.equal(expandAgain.hostWindow.titleHeight, 150)
    assert.equal(expandAgain.dom.mode, 'full')
    assert.equal(expandAgain.dom.switch.checked, 'true')
    assert.equal(expandAgain.dom.markdown.tables, 1)

    // ── desktop edit saved through the Host store ─────────────────────────
    assert.equal(smoke.steps.edit.switchDisabledWhileEditing, true, 'the mode switch is disabled while editing')
    assert.equal(smoke.steps.edit.host.title, EDITED_TITLE)
    assert.equal(smoke.steps.edit.host.color, 'mint')
    assert.ok(smoke.steps.edit.host.bodyLength > 100)
    assert.equal(smoke.steps.edit.view.mode, 'full')
    assert.equal(smoke.steps.edit.view.switch.disabled, false, 'the switch re-enables after saving')
    assert.ok(smoke.steps.edit.view.markdown.tables >= 1)
    assert.ok(smoke.steps.edit.view.markdown.codeBlocks >= 1)
    assert.equal(smoke.steps.edit.toast, '已保存')

    // ── external update while editing → conflict banner, draft kept ───────
    assert.equal(smoke.steps.conflict.draftPreserved, true)
    assert.equal(smoke.steps.conflict.stillEditing, true)
    assert.equal(smoke.steps.conflict.switchDisabledWhileEditing, true)
    assert.match(smoke.steps.conflict.banner, /已在 DSH 中更新/)
    assert.equal(smoke.steps.conflict.viewTitle, EXTERNAL_TITLE)

    // ── switch back to title restores the compact size, then close in compact ──
    const titleFinal = smoke.steps.switchToTitleAfterEdit
    assert.equal(titleFinal.hostWindow.mode, 'title')
    assert.equal(titleFinal.hostWindow.width, 360, 'the compact size remembered before editing is restored')
    assert.equal(titleFinal.hostWindow.height, 150)
    assert.equal(titleFinal.hostWindow.titleWidth, 360)
    assert.equal(titleFinal.hostWindow.titleHeight, 150)
    assert.equal(titleFinal.hostWindow.fullWidth, 420)
    assert.equal(titleFinal.hostWindow.fullHeight, 500)
    assert.equal(titleFinal.dom.mode, 'title')
    assert.equal(titleFinal.dom.compactVisible, true)
    assert.equal(titleFinal.dom.viewVisible, false)
    assert.equal(titleFinal.dom.editDisplay, 'none')
    assert.equal(titleFinal.dom.switch.checked, 'false')
    assert.notEqual(titleFinal.dom.pinDisplay, 'none')
    assert.notEqual(titleFinal.dom.closeDisplay, 'none')
    assert.equal(titleFinal.windowBounds.width, 360)
    assert.equal(titleFinal.windowBounds.height, 150)

    // ── close (from compact) only unpins ──────────────────────────────────
    assert.equal(smoke.steps.close.noteVisibleBeforeClose, true)
    assert.deepEqual(smoke.steps.close.openAfter, [])
    assert.equal(smoke.steps.close.windowDestroyed, true)

    // Intermediate values were visible on disk while the helper was working.
    assert.equal(seen.open, true, 'desktop.json recorded the open note')
    assert.equal(seen.initialCompact, true, 'desktop.json persisted the initial 340×140 title mode')
    assert.equal(seen.pinnedFalse, true, 'desktop.json saw pinned:false')
    assert.equal(seen.pinnedTrueAgain, true, 'desktop.json saw pinned:true after re-pin')
    assert.equal(seen.opacity30, true, 'desktop.json saw opacity 0.30')
    assert.equal(seen.opacity42, true, 'desktop.json saw opacity 0.42')
    assert.equal(seen.fullMode, true, 'desktop.json saw mode:full')
    assert.equal(seen.fullResized, true, 'desktop.json saw the full-mode size 420×500')
    assert.equal(seen.compactResized, true, 'desktop.json saw the compact-mode size 360×150 remembered alongside full 420×500')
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
      [
        'smoke-compact.png',
        'smoke-compact-30.png',
        'smoke-compact-42.png',
        'smoke-full.png',
        'smoke-editing.png',
        'smoke-edited.png',
        'smoke-conflict.png',
        'smoke-external-update.png',
        'smoke-compact-final.png',
      ].sort(),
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
        notes: [
          { id: 'restore-a', title: '重启后恢复·全文', body: '**restore full**', color: 'amber', createdAt: 1, updatedAt: 2 },
          { id: 'restore-b', title: '旧状态迁移·标题', body: '**restore legacy**', color: 'sky', createdAt: 3, updatedAt: 4 },
        ],
      })}\n`,
      'utf8',
    )
    // A: new-schema full-mode window saved on a now-missing secondary monitor
    //    (x/y off-screen → Helper must clamp + report it back).
    // B: legacy v0.2.0 shape (no mode / no per-mode sizes) → full size comes
    //    from width/height, mode defaults to title and compact is 340×140.
    await writeFile(
      path.join(notesDir, 'desktop.json'),
      `${JSON.stringify({
        version: 1,
        open: ['restore-a', 'restore-b'],
        windows: {
          'restore-a': {
            x: 99999, y: 99999, width: 420, height: 500, mode: 'full',
            titleWidth: 340, titleHeight: 140, fullWidth: 420, fullHeight: 500,
            pinned: false, opacity: 0.52, focusAt: 5,
          },
          'restore-b': { x: 200, y: 160, width: 420, height: 500, pinned: true, opacity: 0.6 },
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
      const a = snapshot.windows['restore-a']
      const b = snapshot.windows['restore-b']
      return a && b && a.x !== 99999 && b.mode === 'title' && b.fullWidth === 420 && b.titleWidth === 340 ? snapshot : null
    }, 20_000, 'restored helper to clamp/report full mode and migrate the legacy entry')
    assert.deepEqual(state.open, ['restore-a', 'restore-b'])
    const a = state.windows['restore-a']
    assert.equal(a.mode, 'full', 'saved full mode survives a restart')
    assert.equal(a.width, 420)
    assert.equal(a.height, 500)
    assert.equal(a.fullWidth, 420)
    assert.equal(a.fullHeight, 500)
    assert.equal(a.titleWidth, 340)
    assert.equal(a.titleHeight, 140)
    assert.equal(a.pinned, false, 'saved unpinned state survives a restart')
    assert.equal(a.opacity, 0.52, 'saved opacity survives a restart')
    assert.equal(a.focusAt, 5)
    assert.ok(a.x !== 99999 && Math.abs(a.x) <= 100_000, 'off-screen x was clamped onto a real display')
    assert.ok(a.y !== 99999 && Math.abs(a.y) <= 100_000, 'off-screen y was clamped onto a real display')

    // Legacy B: old width/height became the full size, compact is the default,
    // mode defaults to title and the normalized shape was written back to disk.
    const b = state.windows['restore-b']
    assert.equal(b.mode, 'title', 'legacy state without mode defaults to title')
    assert.equal(b.width, 340, 'legacy window opens compact, not at the old 420×500 size')
    assert.equal(b.height, 140)
    assert.equal(b.titleWidth, 340)
    assert.equal(b.titleHeight, 140)
    assert.equal(b.fullWidth, 420, 'old width/height are kept as the full-mode size')
    assert.equal(b.fullHeight, 500)
    assert.equal(b.x, 200)
    assert.equal(b.y, 160)
    assert.equal(b.pinned, true)
    assert.equal(b.opacity, 0.6)

    assert.deepEqual(logs.filter(entry => entry.level === 'error'), [])
    assert.ok(logs.some(entry => entry.message.includes('已恢复 2 篇桌面便笺')))
    assert.ok(logs.some(entry => entry.message.includes('已把旧桌面状态文件迁移')))

    // Unpinning from the Host side (the DSH UI path) closes the real windows on
    // the Helper's next poll without touching the notes themselves.
    assert.deepEqual(await manager.closeNote('restore-a'), { id: 'restore-a', open: false })
    await waitFor(
      () => logs.some(entry => entry.message.includes('window closed (restore-a)')),
      9000,
      'Helper to destroy the window after the Host unpinned the note',
    )
    let afterClose = await readJson(stateFile)
    assert.deepEqual(afterClose.open, ['restore-b'])
    assert.equal(Object.hasOwn(afterClose.windows, 'restore-a'), false)
    assert.deepEqual(await manager.closeNote('restore-b'), { id: 'restore-b', open: false })
    await waitFor(
      () => logs.some(entry => entry.message.includes('window closed (restore-b)')),
      9000,
      'Helper to destroy the legacy window after the Host unpinned it',
    )
    afterClose = await readJson(stateFile)
    assert.deepEqual(afterClose, { version: 1, open: [], windows: {} })
    const stillThere = JSON.parse(await readFile(path.join(notesDir, 'notes.json'), 'utf8'))
    assert.equal(stillThere.notes.length, 2, 'unpinning must not delete the notes')
    assert.equal(stillThere.notes[0].title, '重启后恢复·全文')
    assert.equal(stillThere.notes[1].title, '旧状态迁移·标题')

    const pid = manager.helperPid()
    await manager.dispose()
    await waitFor(() => !pidAlive(pid), 8000, 'restored helper to exit after dispose')
    t.diagnostic(`restored full bounds after clamp: ${JSON.stringify(a)}; legacy entry: ${JSON.stringify(b)}`)
  },
)
