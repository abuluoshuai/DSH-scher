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
  assert.deepEqual(calls.map(call => `${call.init.method} ${call.url}`), [
    'GET http://dsh.test/base/api/dsh-tips/notes',
    'POST http://dsh.test/base/api/dsh-tips/notes',
    'PATCH http://dsh.test/base/api/dsh-tips/notes/a%2Fb',
    'DELETE http://dsh.test/base/api/dsh-tips/notes/a%2Fb',
  ])
  assert.equal(calls[0].init.credentials, 'same-origin')
})
