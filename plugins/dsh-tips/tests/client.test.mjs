import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = await readFile(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')

function loadClient(extra = {}) {
  let loaded = null
  const window = {
    __ModuleLoader__: { load(spec) { loaded = spec } },
  }
  const context = { window, console, URL, URLSearchParams, document: undefined, ...extra }
  vm.runInNewContext(source, context, { filename: 'client.js' })
  return { preview: window.__DSH_TIPS_PREVIEW__, loaded }
}

test('markdown renderer escapes HTML and only emits safe links', () => {
  const { preview } = loadClient()
  const html = preview.renderMarkdown([
    '<img src=x onerror=alert(1)> <script>alert(2)</script>',
    '',
    '## 标题',
    '',
    '**粗体** *斜体* `code` [ok](https://example.com/?a=1&b=2) [bad](javascript:alert(3))',
    '',
    '- [x] 完成',
    '- [ ] 待办',
    '',
    '```js',
    'const x = 1',
    '```',
    '',
    '> 引用',
  ].join('\n'))
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
  assert.match(html, /&lt;script&gt;alert\(2\)&lt;\/script&gt;/)
  assert.doesNotMatch(html, /<script|<img|href="javascript:/i)
  assert.match(html, /<a href="https:\/\/example\.com\/\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">ok<\/a>/)
  assert.match(html, /\[bad\]\(javascript:alert\(3\)\)/)
  assert.match(html, /<h2>标题<\/h2>/)
  assert.match(html, /<strong>粗体<\/strong>/)
  assert.match(html, /<em>斜体<\/em>/)
  assert.match(html, /<code>code<\/code>/)
  assert.match(html, /<li class="task"><input type="checkbox" disabled checked>完成<\/li>/)
  assert.match(html, /<pre><div class="code-cap">js<\/div><code>const x = 1<\/code><\/pre>/)
  assert.match(html, /<blockquote><p>引用<\/p><\/blockquote>/)
})

test('time formatting is relative for today and dated for older notes', () => {
  const { preview } = loadClient()
  const now = new Date(2026, 11, 16, 23, 30, 0).getTime()
  assert.equal(preview.formatTime(now - 20_000, now), '刚刚')
  assert.equal(preview.formatTime(now - 5 * 60_000, now), '5 分钟前')
  assert.equal(preview.formatTime(new Date(2026, 11, 16, 21, 5).getTime(), now), '今天 21:05')
  assert.equal(preview.formatTime(new Date(2026, 11, 15, 21, 5).getTime(), now), '昨天')
  assert.equal(preview.formatTime(new Date(2026, 10, 2, 9, 0).getTime(), now), '11月2日')
})

test('GFM tables render, including the pipe-less table from the bug report', () => {
  const { preview } = loadClient()
  // The exact note body the user reported: optional outer pipes and one-hyphen delimiters.
  const reported = preview.renderMarkdown('# 你看看你\n\n啊咧咧\n\n1|2|3\n-|-|-\na|b|c')
  assert.match(reported, /<h2>你看看你<\/h2>/)
  assert.match(reported, /<p>啊咧咧<\/p>/)
  assert.match(reported, /<div class="tips-table-wrap"><table class="tips-table"><thead><tr><th>1<\/th><th>2<\/th><th>3<\/th><\/tr><\/thead><tbody><tr><td>a<\/td><td>b<\/td><td>c<\/td><\/tr><\/tbody><\/table><\/div>/)
  assert.doesNotMatch(reported, /<p>1\|2\|3<\/p>/)

  const formatted = preview.renderMarkdown([
    '| 名称 | 数量 | 备注 |',
    '|:---|---:|:---:|',
    '| **苹果** | 3 | `a|b` |',
    '| [链接](https://example.com/?x=1&y=2) | 10 | ~~旧~~ |',
    '| <script>alert(1)</script> | 2 | |',
    '| a \\| b | 1 | ok |',
  ].join('\n'))
  assert.match(formatted, /<th style="text-align:left">名称<\/th>/)
  assert.match(formatted, /<th style="text-align:right">数量<\/th>/)
  assert.match(formatted, /<th style="text-align:center">备注<\/th>/)
  assert.match(formatted, /<td style="text-align:left"><strong>苹果<\/strong><\/td>/)
  assert.match(formatted, /<td style="text-align:center"><code>a\|b<\/code><\/td>/)
  assert.match(formatted, /<a href="https:\/\/example\.com\/\?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">链接<\/a>/)
  assert.match(formatted, /<del>旧<\/del>/)
  assert.match(formatted, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(formatted, /<td style="text-align:left">a \| b<\/td>/)
  assert.match(formatted, /<td style="text-align:center">&nbsp;<\/td>/)
  assert.doesNotMatch(formatted, /<script>/)
})

test('non-tables, rules, extra headings and strikethrough behave without false positives', () => {
  const { preview } = loadClient()
  assert.match(preview.renderMarkdown('a | b\njust text'), /<p>a \| b just text<\/p>/)
  assert.match(preview.renderMarkdown('| 只有表头 |\n普通行'), /<p>\| 只有表头 \| 普通行<\/p>/)
  assert.match(preview.renderMarkdown('a | b\n---'), /<p>a \| b<\/p>\n<hr>/)
  assert.match(preview.renderMarkdown('---'), /^<hr>$/)
  assert.match(preview.renderMarkdown('#### 小标题'), /<h4>小标题<\/h4>/)
  assert.match(preview.renderMarkdown('~~删除~~'), /<del>删除<\/del>/)
  assert.match(preview.renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |'), /<table class="tips-table">/)
})

test('a stale injected stylesheet is refreshed in place on module load (HMR safety)', () => {
  const existing = { id: 'dsh-tips-style', textContent: '/* old rules without table borders */' }
  const appended = []
  const fakeDocument = {
    head: { appendChild(element) { appended.push(element) } },
    getElementById(id) { return id === 'dsh-tips-style' ? existing : null },
    createElement() { return { id: '', textContent: '' } },
  }
  loadClient({ document: fakeDocument })
  assert.equal(appended.length, 0)
  assert.match(existing.textContent, /table\.tips-table td/)
  assert.match(existing.textContent, /border-right: 1px solid rgba\(255,255,255,\.11\)/)
  assert.match(existing.textContent, /border-bottom: 1px solid rgba\(255,255,255,\.30\)/)
  assert.match(existing.textContent, /\.tips-table-wrap/)
})

test('client module exposes a React mount seam and the registration seams', () => {
  const { loaded, preview } = loadClient()
  assert.equal(loaded.id, 'dsh-tips')
  const fakeReact = {
    createElement() { return {} },
    useRef() { return { current: null } },
    useEffect() {},
  }
  const plugin = loaded.factory(id => {
    assert.equal(id, 'react')
    return fakeReact
  })
  assert.deepEqual(Array.from(plugin.inject), ['slots'])
  assert.equal(typeof plugin.apply, 'function')
  assert.equal(plugin.__tips.PANEL_ID, 'dsh-tips')
  assert.equal(plugin.__tips.TAB_ID, 'dsh-tips:tips')
  assert.equal(typeof plugin.__tips.MainView, 'function')
  assert.equal(typeof plugin.__tips.TabView, 'function')
  assert.equal(plugin.__tips.store.getSnapshot().status, 'idle')
  assert.equal(preview.COLOR_ORDER.length, 6)
  assert.equal(preview.SAMPLE_NOTES.length, 12)
})

test('http api resolves under the document-relative api/dsh-tips/ prefix', async () => {
  const calls = []
  const { preview } = loadClient({
    document: { baseURI: 'http://dsh.test/base/' },
    fetch: async (url, init) => {
      calls.push({ url, init })
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, value: { notes: [] } }),
      }
    },
  })
  const api = preview.createHttpApi()
  await api.list()
  await api.create({ title: 'x' })
  await api.update('a/b', { title: 'y' })
  await api.remove('a/b')
  await api.desktopStatus()
  await api.openDesktop('a/b')
  await api.closeDesktop('a/b')
  assert.deepEqual(calls.map(call => `${call.init.method} ${call.url}`), [
    'GET http://dsh.test/base/api/dsh-tips/notes',
    'POST http://dsh.test/base/api/dsh-tips/notes',
    'PATCH http://dsh.test/base/api/dsh-tips/notes/a%2Fb',
    'DELETE http://dsh.test/base/api/dsh-tips/notes/a%2Fb',
    'GET http://dsh.test/base/api/dsh-tips/desktop',
    'POST http://dsh.test/base/api/dsh-tips/desktop/open',
    'POST http://dsh.test/base/api/dsh-tips/desktop/close',
  ])
  assert.equal(calls[0].init.credentials, 'same-origin')
})

test('desktop polling does not emit when nothing changed (editor focus safety)', async () => {
  let open = []
  let available = true
  let calls = 0
  const api = {
    async list() { return [] },
    async create(input) { return input },
    async update(id, patch) { return { id, ...patch } },
    async remove(id) { return id },
    async desktopStatus() { calls++; return { open: [...open], available } },
    async openDesktop(id) { return { id, open: true } },
    async closeDesktop(id) { return { id, open: false } },
  }
  const { preview } = loadClient({ setInterval: undefined })
  const store = preview.createTipsStore({ api })
  let emits = 0
  store.subscribe(() => { emits++ })
  await store.load()
  const afterLoad = emits
  await store.refreshDesktop()
  assert.equal(emits, afterLoad, 'unchanged desktop polling must not notify/rerender')
  assert.ok(calls >= 2)

  open = ['n1']
  await store.refreshDesktop()
  assert.equal(emits, afterLoad + 1, 'a changed open set still updates subscribers')
  assert.deepEqual([...store.getSnapshot().desktopOpen], ['n1'])
  await store.refreshDesktop()
  assert.equal(emits, afterLoad + 1, 'the next identical poll is silent again')

  available = false
  open = []
  await store.refreshDesktop()
  assert.equal(emits, afterLoad + 2, 'availability changes still notify')
  assert.equal(store.getSnapshot().desktopAvailable, false)
})
