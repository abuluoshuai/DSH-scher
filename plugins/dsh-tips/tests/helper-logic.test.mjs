import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import * as limits from '../lib/desktop-limits.js'
import { COLORS as STORE_COLORS, DEFAULT_COLOR as STORE_DEFAULT_COLOR } from '../lib/store.js'

const require = createRequire(import.meta.url)
const logic = require('../runtime/electron-helper/logic.js')
const markdown = require('../runtime/electron-helper/markdown.js')

const DISPLAYS = [
  { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } },
  { id: 2, workArea: { x: -1280, y: 0, width: 1280, height: 984 } },
]

test('helper limits mirror the Host limits', () => {
  assert.equal(logic.OPACITY_MIN, limits.OPACITY_MIN)
  assert.equal(logic.OPACITY_MAX, limits.OPACITY_MAX)
  assert.equal(logic.OPACITY_DEFAULT, limits.OPACITY_DEFAULT)
  assert.equal(logic.WINDOW_DEFAULT_WIDTH, limits.WINDOW_DEFAULT_WIDTH)
  assert.equal(logic.WINDOW_DEFAULT_HEIGHT, limits.WINDOW_DEFAULT_HEIGHT)
  assert.equal(logic.TITLE_DEFAULT_WIDTH, limits.TITLE_DEFAULT_WIDTH)
  assert.equal(logic.TITLE_DEFAULT_HEIGHT, limits.TITLE_DEFAULT_HEIGHT)
  assert.equal(logic.WINDOW_MIN_WIDTH, limits.WINDOW_MIN_WIDTH)
  assert.equal(logic.WINDOW_MIN_HEIGHT, limits.WINDOW_MIN_HEIGHT)
  assert.equal(logic.TITLE_MIN_HEIGHT, limits.TITLE_MIN_HEIGHT)
  assert.equal(logic.FULL_MIN_HEIGHT, limits.FULL_MIN_HEIGHT)
  assert.equal(logic.WINDOW_MAX_WIDTH, limits.WINDOW_MAX_WIDTH)
  assert.equal(logic.WINDOW_MAX_HEIGHT, limits.WINDOW_MAX_HEIGHT)
  assert.equal(logic.BOUNDS_LIMIT, limits.BOUNDS_LIMIT)
  assert.equal(logic.HELPER_POLL_MS, limits.HELPER_POLL_MS)
  assert.equal(logic.DEFAULT_MODE, limits.DEFAULT_MODE)
  assert.equal(logic.DEFAULT_MODE, 'title')
  assert.deepEqual(logic.MODES, [...limits.MODES])
  assert.equal(limits.MAX_ID_LENGTH, 200)
  assert.deepEqual(logic.COLORS, [...STORE_COLORS])
  assert.equal(logic.DEFAULT_COLOR, STORE_DEFAULT_COLOR)
})

test('opacity and colour normalisation', () => {
  assert.equal(logic.normalizeOpacity(undefined), 0.68)
  assert.equal(logic.normalizeOpacity(0.01), 0.3)
  assert.equal(logic.normalizeOpacity(99), 0.95)
  assert.equal(logic.normalizeOpacity(0.417), 0.42)
  assert.equal(logic.normalizeOpacity('0.5'), 0.68)
  assert.equal(logic.normalizeColor('mint'), 'mint')
  assert.equal(logic.normalizeColor('amber'), 'amber')
  assert.equal(logic.normalizeColor('rainbow'), 'indigo')
  assert.equal(logic.normalizeColor(undefined), 'indigo')
  assert.equal(logic.normalizeMode(undefined), 'title')
  assert.equal(logic.normalizeMode('title'), 'title')
  assert.equal(logic.normalizeMode('full'), 'full')
  assert.equal(logic.normalizeMode('huge'), 'title')
  assert.equal(logic.minHeightForMode('title'), logic.TITLE_MIN_HEIGHT)
  assert.equal(logic.minHeightForMode('full'), logic.FULL_MIN_HEIGHT)
})

test('default positions sit on the right of the primary work area and are staggered', () => {
  const first = logic.defaultBounds(0, DISPLAYS)
  assert.deepEqual(first, { x: 1512, y: 46, width: 380, height: 460 })
  const second = logic.defaultBounds(1, DISPLAYS)
  assert.deepEqual(second, { x: 1490, y: 74, width: 380, height: 460 })
  const third = logic.defaultBounds(2, DISPLAYS)
  assert.ok(third.x < second.x && third.y > second.y)
  assert.deepEqual(logic.defaultBounds(7, DISPLAYS), first, 'slots wrap after 7 windows')
  for (const index of [0, 3, 6, 12]) {
    const bounds = logic.defaultBounds(index, DISPLAYS)
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 1920)
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 1040)
  }
  // Primary display can be the second entry; a narrower primary is respected.
  const narrow = [{ id: 1, workArea: { x: 0, y: 0, width: 1366, height: 728 } }]
  const narrowBounds = logic.defaultBounds(0, narrow)
  assert.equal(narrowBounds.x, 1366 - 380 - 28)
  assert.equal(narrowBounds.y, 46)
  assert.deepEqual(logic.defaultBounds(0, [], { primaryIndex: 0 }).width, 380)

  // Compact/title mode has its own 340×140 default size and right-side position.
  const compact = logic.defaultBounds(0, DISPLAYS, { primaryIndex: 0, mode: 'title' })
  assert.deepEqual(compact, { x: 1552, y: 46, width: 340, height: 140 })
  const compactSecond = logic.defaultBounds(1, DISPLAYS, { primaryIndex: 0, mode: 'title' })
  assert.deepEqual(compactSecond, { x: 1552, y: 196, width: 340, height: 140 }, 'compact cards stack without covering each other')
  assert.ok(compactSecond.x + compactSecond.width <= 1920)
  assert.ok(compactSecond.y + compactSecond.height <= 1040)
  assert.deepEqual(logic.defaultBounds(6, DISPLAYS, { primaryIndex: 0, mode: 'title' }), compact, 'compact slots wrap after 6 cards')
  const compactSeventh = logic.defaultBounds(5, DISPLAYS, { primaryIndex: 0, mode: 'title' })
  assert.equal(compactSeventh.y, 796)
  assert.ok(compactSeventh.y + compactSeventh.height <= 1040)
})

test('clampBounds keeps windows reachable on multi-monitor, negative and changed work areas', () => {
  const displays = DISPLAYS
  let result = logic.clampBounds({ x: 1900, y: -200, width: 380, height: 460 }, displays, { primaryIndex: 0 })
  assert.deepEqual(result, { x: 1540, y: 0, width: 380, height: 460 })

  // A window on a monitor left of the primary keeps its negative coordinates.
  result = logic.clampBounds({ x: -1200, y: 100, width: 380, height: 460 }, displays, { primaryIndex: 0 })
  assert.deepEqual(result, { x: -1200, y: 100, width: 380, height: 460 })

  // A window beyond the left monitor is pulled back onto it.
  result = logic.clampBounds({ x: -2000, y: 100, width: 380, height: 460 }, displays, { primaryIndex: 0 })
  assert.deepEqual(result, { x: -1280, y: 100, width: 380, height: 460 })

  // A window far off-screen lands on the nearest existing display.
  result = logic.clampBounds({ x: 5000, y: 100, width: 380, height: 460 }, displays, { primaryIndex: 0 })
  assert.deepEqual(result, { x: 1540, y: 100, width: 380, height: 460 })

  // A monitor was disconnected: the saved coordinates are pulled onto the remaining display.
  result = logic.clampBounds({ x: -1200, y: 100, width: 380, height: 460 }, [DISPLAYS[0]], { primaryIndex: 0 })
  assert.deepEqual(result, { x: 0, y: 100, width: 380, height: 460 })

  // Size is clamped, and a window taller/wider than the work area is shrunk to fit.
  result = logic.clampBounds({ x: 100, y: 100, width: 9999, height: 9999 }, displays, { primaryIndex: 0 })
  assert.deepEqual(result, { x: 100, y: 0, width: 1200, height: 1040 })
  result = logic.clampBounds({ x: 100, y: 100, width: 10, height: 10 }, displays, { primaryIndex: 0 })
  assert.deepEqual(result, { x: 100, y: 100, width: 300, height: 240 })

  // A work area smaller than the minimum window: fit it fully (never lose the title bar).
  const tiny = [{ id: 9, workArea: { x: 0, y: 0, width: 280, height: 200 } }]
  result = logic.clampBounds({ x: 100, y: 100, width: 500, height: 500 }, tiny, { primaryIndex: 0 })
  assert.deepEqual(result, { x: 0, y: 0, width: 280, height: 200 })

  // The display with the largest overlap wins.
  result = logic.clampBounds({ x: -200, y: 100, width: 700, height: 460 }, displays, { primaryIndex: 0 })
  assert.equal(result.x, 0)
  assert.equal(result.width, 700)

  // Compact/title mode: its own minimum height (124) and compact sizes.
  result = logic.clampBounds({ x: 1900, y: -50, width: 340, height: 140 }, displays, { primaryIndex: 0, mode: 'title' })
  assert.deepEqual(result, { x: 1580, y: 0, width: 340, height: 140 })
  result = logic.clampBounds({ x: 100, y: 100, width: 10, height: 10 }, displays, { primaryIndex: 0, mode: 'title' })
  assert.deepEqual(result, { x: 100, y: 100, width: 300, height: 124 })
  result = logic.clampBounds({ x: -1200, y: 100, width: 360, height: 150 }, displays, { primaryIndex: 0, mode: 'title' })
  assert.deepEqual(result, { x: -1200, y: 100, width: 360, height: 150 })
})

test('resolveWindowBounds reports whether clamped geometry must be written back', () => {
  const saved = { x: 800, y: 120, width: 400, height: 500 }
  let resolved = logic.resolveWindowBounds({ desired: saved, displays: DISPLAYS, primaryIndex: 0, index: 0 })
  assert.deepEqual(resolved, { bounds: saved, clamped: false })

  resolved = logic.resolveWindowBounds({ desired: { x: 9000, y: 120, width: 400, height: 500 }, displays: DISPLAYS, primaryIndex: 0, index: 0 })
  assert.equal(resolved.clamped, true)
  assert.deepEqual(resolved.bounds, { x: 1520, y: 120, width: 400, height: 500 })

  resolved = logic.resolveWindowBounds({ desired: { x: 1, y: 2 }, displays: DISPLAYS, primaryIndex: 0, index: 0 })
  assert.deepEqual(resolved, { bounds: logic.defaultBounds(0, DISPLAYS), clamped: false })

  resolved = logic.resolveWindowBounds({ displays: DISPLAYS, primaryIndex: 0, index: 2 })
  assert.deepEqual(resolved, { bounds: logic.defaultBounds(2, DISPLAYS), clamped: false })

  // Mode-aware defaults/clamps: title mode restores compact size and position.
  resolved = logic.resolveWindowBounds({ displays: DISPLAYS, primaryIndex: 0, index: 0, mode: 'title' })
  assert.deepEqual(resolved, { bounds: { x: 1552, y: 46, width: 340, height: 140 }, clamped: false })
  resolved = logic.resolveWindowBounds({ desired: { x: 1700, y: 900, width: 340, height: 140 }, displays: DISPLAYS, primaryIndex: 0, index: 0, mode: 'title' })
  assert.equal(resolved.clamped, true)
  assert.deepEqual(resolved.bounds, { x: 1580, y: 900, width: 340, height: 140 })
  resolved = logic.resolveWindowBounds({ desired: { x: 100, y: 100, width: 350, height: 120 }, displays: DISPLAYS, primaryIndex: 0, index: 0, mode: 'title' })
  assert.equal(resolved.clamped, true, 'title height below 124 is clamped')
  assert.deepEqual(resolved.bounds, { x: 100, y: 100, width: 350, height: 124 })
})

test('small geometry helpers', () => {
  assert.equal(logic.hasGeometry({ x: 1, y: 2, width: 3, height: 4 }), true)
  assert.equal(logic.hasGeometry({ x: 1, y: 2, width: 3 }), false)
  assert.equal(logic.hasGeometry({ x: NaN, y: 2, width: 3, height: 4 }), false)
  assert.equal(logic.hasGeometry(null), false)
  const a = { x: 10, y: 20, width: 300, height: 240 }
  assert.equal(logic.sameBounds(a, { ...a, x: 11, y: 20, width: 300, height: 240 }), true, '1px jitter is tolerated')
  assert.equal(logic.sameBounds(a, { ...a, x: 13, y: 20 }), false)
  assert.equal(logic.sameBounds(a, null), false)
  assert.equal(logic.topmostLevel('win32'), 'screen-saver')
  assert.equal(logic.topmostLevel('linux'), 'screen-saver')
  assert.equal(logic.topmostLevel('darwin'), 'floating')
  assert.equal(logic.safeNoteId('note-1'), true)
  assert.equal(logic.safeNoteId(''), false)
  assert.equal(logic.safeNoteId('   '), false)
  assert.equal(logic.safeNoteId('__proto__'), false)
  assert.equal(logic.safeNoteId('x'.repeat(201)), false)
  assert.equal(logic.safeNoteId(42), false)
})

test('markdown renders tables, tasks, code, quotes and safe external links', () => {
  const source = [
    '# 大标题',
    '',
    '正文 **粗体** *斜体* ~~删除~~ `行内代码` 与 [链接](https://example.com/path?q=1)。',
    '',
    '## 任务',
    '- [x] 已完成',
    '- [ ] 未完成',
    '- 普通项',
    '',
    '1. 第一',
    '2. 第二',
    '',
    '| 名称 | 数量 | 备注 |',
    '|:---|:---:|---:|',
    '| 苹果 | 3 | 红 |',
    '| 梨 | 5 | 绿 |',
    '',
    '> 引用内容',
    '',
    '---',
    '',
    '```js',
    'const x = "<b>not bold</b>"',
    '```',
  ].join('\r\n')
  const html = markdown.renderMarkdown(source)
  assert.match(html, /<h2>大标题<\/h2>/)
  assert.match(html, /<strong>粗体<\/strong>/)
  assert.match(html, /<em>斜体<\/em>/)
  assert.match(html, /<del>删除<\/del>/)
  assert.match(html, /<code>行内代码<\/code>/)
  assert.match(html, /<a href="https:\/\/example\.com\/path\?q=1" target="_blank" rel="noopener noreferrer">链接<\/a>/)
  assert.match(html, /<li class="task"><input type="checkbox" disabled checked>已完成<\/li>/)
  assert.match(html, /<li class="task"><input type="checkbox" disabled>未完成<\/li>/)
  assert.match(html, /<h2>任务<\/h2>/)
  assert.match(html, /<ol><li>第一<\/li><li>第二<\/li><\/ol>/)
  assert.match(html, /<table class="tips-table">/)
  assert.match(html, /<th style="text-align:center">数量<\/th>/)
  assert.match(html, /<th style="text-align:right">备注<\/th>/)
  assert.match(html, /<td style="text-align:center">3<\/td>/)
  assert.match(html, /<blockquote><p>引用内容<\/p><\/blockquote>/)
  assert.match(html, /<hr>/)
  assert.match(html, /<div class="code-cap">js<\/div><code>const x = &quot;&lt;b&gt;not bold&lt;\/b&gt;&quot;<\/code>/)
})

test('markdown escapes raw HTML/scripts and never produces dangerous links', () => {
  const attacks = [
    '<script>window.__pwned = 1</script>',
    '<img src=x onerror="window.__pwned=2">',
    '<svg onload=alert(1)>',
    '<iframe src="https://evil.example"></iframe>',
    '[click](javascript:alert(1))',
    '[click](file:///C:/Windows/win.ini)',
    '[click](data:text/html,<script>alert(1)</script>)',
    '<a href="javascript:alert(1)">x</a>',
    '`<img src=x onerror=alert(1)>`',
  ]
  for (const attack of attacks) {
    const html = markdown.renderMarkdown(attack)
    assert.equal(/<script/i.test(html), false, `no script tag for ${attack}`)
    assert.equal(/<img/i.test(html), false, `no img tag for ${attack}`)
    assert.equal(/<svg/i.test(html), false, `no svg tag for ${attack}`)
    assert.equal(/<iframe/i.test(html), false, `no iframe tag for ${attack}`)
    assert.equal(/href="(?:javascript|file|data):/i.test(html), false, `no dangerous href for ${attack}`)
    assert.equal(/<[a-z][^>]*\son[a-z]+\s*=/i.test(html), false, `no event handler attribute for ${attack}`)
  }
  const raw = markdown.renderMarkdown('<img src=x onerror="window.__pwned=1"> & <b>bold</b>')
  assert.equal(raw, '<p>&lt;img src=x onerror=&quot;window.__pwned=1&quot;&gt; &amp; &lt;b&gt;bold&lt;/b&gt;</p>')
  assert.equal(markdown.escapeHtml(`<&>"'`), '&lt;&amp;&gt;&quot;&#39;')
  assert.equal(markdown.renderMarkdown(undefined), '')
  assert.equal(markdown.renderMarkdown(''), '')
})

test('helper assets carry the glass surface, drag regions and security markers', async () => {
  const base = new URL('../runtime/electron-helper/', import.meta.url)
  const [html, css, main, preload, renderer, smoke, icon] = await Promise.all([
    readFile(new URL('index.html', base), 'utf8'),
    readFile(new URL('glass.css', base), 'utf8'),
    readFile(new URL('main.js', base), 'utf8'),
    readFile(new URL('preload.js', base), 'utf8'),
    readFile(new URL('renderer.js', base), 'utf8'),
    readFile(new URL('smoke.js', base), 'utf8'),
    readFile(new URL('icon.png', base)),
  ])

  // index.html: CSP, no inline script, all controls present.
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; script-src 'self';/)
  assert.match(html, /connect-src 'none'/)
  assert.equal(/<script(?![^>]*\bsrc=)/i.test(html), false, 'no inline scripts')
  for (const id of ['pinBtn', 'editBtn', 'closeBtn', 'opacitySlider', 'opacityValue', 'titleInput', 'bodyInput', 'saveBtn', 'cancelBtn', 'resizeGrip']) {
    assert.ok(html.includes(`id="${id}"`), `missing control ${id}`)
  }
  for (const id of ['compactMode', 'compactOpen', 'compactTime', 'modeSwitch']) {
    assert.ok(html.includes(`id="${id}"`), `missing compact/mode control ${id}`)
  }
  assert.match(html, /id="modeSwitch"[^>]*role="switch"[^>]*aria-checked="false"/)
  assert.match(html, /mode-label-title[^>]*>标题</)
  assert.match(html, /mode-label-full[^>]*>全文</)
  assert.match(html, /点击展开全文/)
  assert.match(html, /<script src="markdown\.js"><\/script>/)
  assert.match(html, /<script src="renderer\.js"><\/script>/)
  assert.deepEqual([...icon.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'helper icon is a PNG')

  // glass.css: layered tint, noise, rim, blur, drag region and opacity control.
  assert.match(css, /--glass-alpha:\s*0\.68/)
  assert.match(css, /--scrim-alpha:\s*calc\(/)
  assert.match(css, /feTurbulence/)
  assert.match(css, /backdrop-filter:\s*blur\(24px\) saturate\(150%\)/)
  assert.match(css, /-webkit-app-region:\s*drag/)
  assert.match(css, /-webkit-app-region:\s*no-drag/)
  assert.match(css, /border-radius:\s*var\(--radius\)/)
  assert.match(css, /\.stage\[data-color="indigo"\]/)
  assert.match(css, /\.stage\[data-color="mint"\]/)
  assert.match(css, /mask-composite:\s*exclude/)
  assert.match(css, /prefers-reduced-motion/)
  assert.match(css, /\.stage\[data-mode="title"\]/)
  assert.match(css, /\.mode-switch/)
  assert.match(css, /\.mode-switch\[aria-checked="true"\] \.mode-knob/)
  assert.match(css, /\.compact-mode/)
  assert.match(css, /\.compact-open/)
  assert.match(css, /\.stage\[data-editing="true"\]/)

  // main.js: window contract + security + lifecycle.
  for (const marker of [
    'transparent: true',
    "backgroundColor: '#00000000'",
    'resizable: true',
    'contextIsolation: true',
    'nodeIntegration: false',
    'sandbox: false',
    'setAlwaysOnTop',
    'setSkipTaskbar(true)',
    'setVisibleOnAllWorkspaces',
    'requestSingleInstanceLock',
    "contents.setWindowOpenHandler(() => ({ action: 'deny' }))",
    'will-navigate',
    'setBounds',
    'icon.png',
    'minHeightForMode',
    'startMove',
    'stopMove',
    'tips:move-start',
    'tips:move-end',
    'applyModeLocally',
    'applyModeFromRemote',
    'awaitingEcho',
  ]) {
    assert.ok(main.includes(marker), `main.js is missing ${marker}`)
  }
  assert.ok(main.includes("require('./logic.js')"))
  assert.ok(main.includes("require('./smoke.js')"))
  assert.ok(main.includes('DSH_TIPS_SMOKE'))
  assert.match(main, /authorization: `Bearer \$\{TOKEN\}`/)
  assert.equal(/console\.log\([^)]*TOKEN/.test(main), false, 'never log the bridge token')

  // preload: narrow API; no token, no raw ipcRenderer exposure.
  assert.match(preload, /contextBridge\.exposeInMainWorld\('dshTipsDesktop'/)
  assert.equal(/TOKEN|BRIDGE_URL/.test(preload), false)
  assert.equal(/exposeInMainWorld\([^)]*ipcRenderer/.test(preload), false)
  for (const method of ['onState', 'ready', 'updateWindow', 'saveNote', 'closeWindow', 'openExternal', 'beginResize', 'endResize', 'beginMove', 'endMove']) {
    assert.ok(preload.includes(`${method}(`), `preload missing ${method}`)
  }

  // renderer: uses the narrow preload API, safe links and all three edit actions.
  for (const marker of ['renderMarkdown', 'saveNote(', 'updateWindow(', 'openExternal(', 'closeWindow(', 'onState(', 'requestMode(', 'beginCardPointer', 'modeSwitch', 'compactOpen', 'dataset.mode', 'dataset.editing']) {
    assert.ok(renderer.includes(marker), `renderer missing ${marker}`)
  }
  assert.ok(renderer.includes('baseUpdatedAt'))
  assert.ok(renderer.includes('已在 DSH 中更新'))
  assert.ok(renderer.includes('opacitySlider'))
  assert.ok(renderer.includes('window.dshTipsDesktop'))
  assert.equal(/BRIDGE_TOKEN|BRIDGE_URL/.test(renderer), false)
  assert.ok(smoke.includes('smoke-result.json'))
})
