import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = await readFile(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')

function loadClient(extra = {}) {
  let loaded = null
  const window = { __ModuleLoader__: { load(spec) { loaded = spec } } }
  const context = { window, console, URL, URLSearchParams, TextEncoder, ...extra }
  vm.runInNewContext(source, context, { filename: 'client.js' })
  return { preview: window.__SCH_SKILLS_PREVIEW__, loaded }
}

function fakeFetchRecorder(respond = () => ({ ok: true, status: 200, json: async () => ({ ok: true, value: { ok: 1 } }) })) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, init })
    return respond(url, init)
  }
  return { calls, fetch }
}

// ── module / registration ──────────────────────────────────────────────────
test('client registers under sch-skills and exposes inject:["slots"]', async () => {
  const { loaded, preview } = loadClient()
  assert.equal(loaded.id, 'sch-skills')
  assert.equal(preview.PANEL_ID, 'sch-skills')
  assert.equal(preview.API_PREFIX, 'api/sch-skills/')

  const fakeReact = {
    createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
    useRef() { return { current: null } },
    useEffect() {},
  }
  const plugin = loaded.factory(id => {
    assert.equal(id, 'react')
    return fakeReact
  })
  assert.deepEqual(Array.from(plugin.inject), ['slots'])
  assert.equal(typeof plugin.apply, 'function')
  assert.equal(typeof plugin.__schSkills.MainView, 'function')
  assert.equal(typeof plugin.__schSkills.SkillsIcon, 'function')
  assert.equal(plugin.__schSkills.PANEL_ID, 'sch-skills')
})

test('apply registers sidebar.panellist (order 89) and main, and no better-sidebar tab', async () => {
  const { loaded } = loadClient()
  const fakeReact = {
    createElement(type, props) { return { type, props: props ?? {} } },
    useRef() { return { current: null } },
    useEffect() {},
  }
  const plugin = loaded.factory(() => fakeReact)
  const registered = []
  const injected = []
  const ctx = {
    slots: {
      inject(name, fn) { injected.push(name); return fn() },
      register(meta, component) { registered.push({ meta, component }); return () => {} },
    },
    betterSidebar: { registerTab() { throw new Error('sch-skills must not register a better-sidebar tab') } },
    effect() { throw new Error('sch-skills should not need ctx.effect') },
  }
  plugin.apply(ctx)

  assert.deepEqual(injected, ['sidebar.panellist', 'main'])
  assert.equal(registered.length, 2)

  const sidebar = registered.find(entry => entry.meta.name === 'sidebar.panellist')
  assert.ok(sidebar, 'sidebar.panellist must be registered')
  assert.equal(sidebar.meta.id, 'sch-skills')
  assert.equal(sidebar.meta.order, 89)
  assert.equal(typeof sidebar.meta.label, 'function')
  assert.equal(sidebar.meta.label(), '技能')
  assert.equal(typeof sidebar.component, 'function')

  const main = registered.find(entry => entry.meta.name === 'main')
  assert.ok(main, 'main panel must be registered')
  assert.equal(main.meta.key, 'sch-skills')
  assert.equal(typeof main.component, 'function')

  // The icon is a real React component accepting { size, active }.
  const icon = plugin.__schSkills.SkillsIcon({ size: 22, active: true })
  assert.equal(icon.type, 'svg')
  assert.equal(icon.props.width, 22)
  assert.equal(icon.props.height, 22)
  assert.match(String(icon.props.style?.color ?? ''), /--dsw-alias-brand-primary/)
  const defaultIcon = plugin.__schSkills.SkillsIcon({})
  assert.equal(defaultIcon.props.width, 16)
  assert.equal(defaultIcon.props.style, undefined)

  assert.doesNotMatch(source, /registerTab\b/)
  assert.doesNotMatch(source, /betterSidebar\b/)
  assert.doesNotMatch(source, /\b(?:window\.)?(?:confirm|alert)\s*\(/)
  assert.doesNotMatch(source, /document\.body/)
})

test('stylesheet is refreshed in place (HMR safety) and is fully scoped under .sch-skills-root', () => {
  const existing = { id: 'sch-skills-style', textContent: '/* stale */' }
  const appended = []
  const fakeDocument = {
    head: { appendChild(element) { appended.push(element) } },
    getElementById(id) { return id === 'sch-skills-style' ? existing : null },
    createElement() { return { id: '', textContent: '' } },
  }
  const { preview } = loadClient({ document: fakeDocument })
  assert.equal(appended.length, 0)
  assert.equal(existing.textContent, preview.CSS)
  assert.match(existing.textContent, /\.sch-skills-root \.ss-card/)
  assert.match(existing.textContent, /\.sch-skills-root \.ss-backdrop/)
  assert.match(existing.textContent, /container-type:\s*inline-size/)

  // Every rule selector in this stylesheet is scoped; only at-rules and
  // keyframe steps may appear unscoped.
  const ruleLines = preview.CSS.split('\n').map(line => line.trim()).filter(line => line.includes('{'))
  for (const line of ruleLines) {
    assert.ok(
      line.startsWith('.sch-skills-root') || line.startsWith('@keyframes') || line.startsWith('@container') || line.startsWith('@media'),
      `unscoped CSS rule: ${line.slice(0, 80)}`,
    )
  }
  assert.doesNotMatch(preview.CSS, /(^|\n)\s*(?:html|body|:root|\*)\s*\{/)
})

// ── overview normalisation ─────────────────────────────────────────────────
test('normalizeOverview survives missing or malformed fields', () => {
  const { preview } = loadClient()
  for (const raw of [undefined, null, 'nope', 42, [], {}]) {
    const overview = preview.normalizeOverview(raw)
    assert.deepEqual(Array.from(overview.installed), [])
    assert.deepEqual(Array.from(overview.catalog.builtin), [])
    assert.deepEqual(Array.from(overview.catalog.custom), [])
    assert.deepEqual(Array.from(overview.warnings), [])
    assert.equal(overview.catalog.error, '')
    assert.equal(overview.repoUrl, 'https://github.com/abuluoshuai/sch-skills')
    assert.equal(overview.skillService, undefined)
    assert.equal(overview.skillsDir, '')
  }

  assert.deepEqual(Array.from(preview.normalizeOverview({ installed: 'x', catalog: { builtin: 3 }, warnings: 'nope' }).installed), [])
})

test('normalizeOverview keeps contract fields and derives safe defaults', () => {
  const { preview } = loadClient()
  const overview = preview.normalizeOverview({
    skillsDir: 'D:\\dsh\\skills',
    repoUrl: 'javascript:alert(1)',
    skillService: false,
    warnings: ['w1', { message: 'w2' }, '', null, 42],
    catalog: {
      builtin: [
        { id: 'code-review', name: '代码审查', description: '审查', github: 'https://github.com/o/r/tree/main/code-review', tags: ['开发', 7, '开发'], installed: true },
        { id: 'dsh-doc', name: 'DSH 文档', github: 'https://github.com/o/r/tree/main/dsh-doc' },
        { name: '', github: 'https://github.com/o/r' },
      ],
      custom: [{ id: 'weekly-report', name: '周报整理', github: 'https://github.com/o/r/tree/main/weekly-report', installed: false }],
      error: 'offline',
      fetchedAt: 123456,
    },
    installed: [
      { name: 'code-review', title: '代码审查', description: '审查', github: 'https://github.com/o/r/tree/main/code-review', source: 'github', managed: true, digest: 'sha256:x', updatedAt: 2000, installedAt: 1000, warnings: ['w'] },
      { name: 'local-helper', source: 'local', managed: false },
      { name: 'gh-no-managed-flag', github: 'https://github.com/o/r/tree/main/gh' },
      { name: 'weird-source', source: 'mystery' },
      { name: '', description: 'dropped' },
    ],
  })

  assert.equal(overview.skillsDir, 'D:\\dsh\\skills')
  assert.equal(overview.repoUrl, 'https://github.com/abuluoshuai/sch-skills', 'unsafe repoUrl falls back')
  assert.equal(overview.skillService, false)
  assert.deepEqual(Array.from(overview.warnings), ['w1', 'w2'])
  assert.equal(overview.catalog.error, 'offline')
  assert.equal(overview.catalog.fetchedAt, 123456)

  assert.equal(overview.catalog.builtin.length, 2)
  assert.equal(overview.catalog.builtin[0].origin, 'builtin')
  assert.equal(overview.catalog.builtin[0].key, 'builtin:code-review')
  assert.deepEqual(Array.from(overview.catalog.builtin[0].tags), ['开发', '7'])
  assert.equal(overview.catalog.builtin[1].installed, false)
  assert.equal(overview.catalog.custom[0].origin, 'custom')
  assert.equal(overview.catalog.custom[0].name, '周报整理')

  assert.equal(overview.installed.length, 4)
  const gh = overview.installed[0]
  assert.equal(gh.displayName, '代码审查')
  assert.equal(gh.name, 'code-review')
  assert.equal(gh.updatedAt, 2000)
  assert.equal(gh.installedAt, 1000)
  assert.equal(gh.managed, true)
  assert.deepEqual(Array.from(gh.warnings), ['w'])
  assert.equal(overview.installed[1].managed, false)
  // A github source without a `managed` flag is treated as managed so it can
  // still be updated on an older host.
  assert.equal(overview.installed[2].source, 'github')
  assert.equal(overview.installed[2].managed, true)
  assert.equal(overview.installed[3].source, 'local')

  const missing = preview.normalizeOverview({ installed: [{ name: 'x' }] })
  assert.equal(missing.skillService, undefined)
  assert.equal(missing.installed[0].managed, false)

  // The Host writes ISO-8601 strings for installedAt / updatedAt / fetchedAt.
  const iso = preview.normalizeOverview({
    installed: [{ name: 'iso-skill', updatedAt: '2026-12-16T12:00:00.000Z', installedAt: '2026-12-15T12:00:00.000Z' }],
    catalog: { fetchedAt: '2026-12-16T11:00:00.000Z' },
  })
  assert.equal(iso.installed[0].updatedAt, Date.parse('2026-12-16T12:00:00.000Z'))
  assert.equal(iso.installed[0].installedAt, Date.parse('2026-12-15T12:00:00.000Z'))
  assert.equal(iso.catalog.fetchedAt, Date.parse('2026-12-16T11:00:00.000Z'))
  assert.ok(Number.isFinite(iso.installed[0].updatedAt))
})

test('deriveView lists uninstalled catalog entries and keeps custom links visible when a same-name skill is installed', () => {
  const { preview } = loadClient()
  const overview = preview.normalizeOverview({
    installed: [{ name: 'code-review', source: 'github', managed: true }, { name: 'local-helper', source: 'local', managed: false }],
    catalog: {
      builtin: [
        { id: 'code-review', name: '代码审查', github: 'https://github.com/o/r/tree/main/code-review', installed: true },
        { id: 'commit-polish', name: '提交信息润色', github: 'https://github.com/o/r/tree/main/commit-polish' },
        { id: 'dsh-doc', name: 'DSH 文档', github: 'https://github.com/o/r/tree/main/dsh-doc' },
      ],
      custom: [
        { id: 'weekly-report', name: '周报整理', github: 'https://github.com/o/r/tree/main/weekly-report' },
        { id: 'local-helper', name: '本地已有同名技能', github: 'https://github.com/o/r/tree/main/local-helper' },
      ],
    },
  })
  const view = preview.deriveView(overview)
  assert.equal(view.installedCount, 2)
  assert.equal(view.availableCount, 3)
  assert.deepEqual(Array.from(view.available.map(entry => entry.key)), ['builtin:commit-polish', 'builtin:dsh-doc', 'custom:weekly-report', 'custom:local-helper'])
  const shadowed = view.available.find(entry => entry.key === 'custom:local-helper')
  assert.equal(shadowed.installed, true)
  const emptyView = preview.deriveView(null)
  assert.deepEqual(
    { installed: Array.from(emptyView.installed), available: Array.from(emptyView.available), installedCount: emptyView.installedCount, availableCount: emptyView.availableCount },
    { installed: [], available: [], installedCount: 0, availableCount: 0 },
  )
  // Calling deriveView twice must not mutate the normalized data.
  assert.equal(preview.deriveView(overview).availableCount, view.availableCount)
  assert.equal(overview.catalog.builtin[0].installed, true)
})

test('reserved names always carry a warning, host warnings are not duplicated', () => {
  const { preview } = loadClient()
  assert.deepEqual(Array.from(preview.RESERVED_NAMES), ['computer-use', 'dsh-doc', 'dsh-upgrade-plugin'])

  const fallback = preview.warningsFor({ name: 'computer-use', warnings: [] }, 'installed')
  assert.equal(fallback.length, 1)
  assert.match(fallback[0], /computer-use/)
  assert.match(fallback[0], /优先/)

  const catalogFallback = preview.warningsFor({ id: 'dsh-doc', name: 'DSH 文档', warnings: [] }, 'catalog')
  assert.equal(catalogFallback.length, 1)
  assert.match(catalogFallback[0], /dsh-doc/)

  const hostWarning = '与内置技能 dsh-doc 同名：内置版本优先。'
  const merged = preview.warningsFor({ id: 'dsh-doc', warnings: [hostWarning] }, 'catalog')
  assert.deepEqual(Array.from(merged), [hostWarning])

  assert.deepEqual(Array.from(preview.warningsFor({ name: 'code-review', warnings: [] }, 'installed')), [])
  assert.deepEqual(Array.from(preview.warningsFor({ name: 'computer-use', warnings: ['自定义说明'] }, 'installed')), [
    '「computer-use」与内置保留名同名：项目 .dsh/skills 与内置版本优先，用户安装的副本通常不会生效。',
    '自定义说明',
  ])
})

test('small helpers: URL safety, skill name, error details, time, catalog link', () => {
  const { preview } = loadClient()
  assert.equal(preview.isHttpUrl('https://github.com/o/r'), true)
  assert.equal(preview.isHttpUrl('http://example.test/a'), true)
  assert.equal(preview.isHttpUrl('javascript:alert(1)'), false)
  assert.equal(preview.isHttpUrl('data:text/html,x'), false)
  assert.equal(preview.isHttpUrl('file:///C:/x'), false)
  assert.equal(preview.isHttpUrl(''), false)

  assert.equal(preview.parseSkillName('---\nname: my-skill\ndescription: d\n---\n# x'), 'my-skill')
  assert.equal(preview.parseSkillName('\uFEFF---\r\nname: "quoted-name"\r\ndescription: d\r\n---\r\n'), 'quoted-name')
  assert.equal(preview.parseSkillName('# no frontmatter'), '')
  assert.equal(preview.parseSkillName(''), '')

  const error = new Error('已存在同名技能')
  error.code = 'exists'
  error.details = { name: 'my-notes', managed: true }
  assert.deepEqual({ ...preview.errorMeta(error) }, { name: 'my-notes', managed: true })
  assert.deepEqual({ ...preview.errorMeta(error, 'fallback') }, { name: 'my-notes', managed: true })
  assert.deepEqual({ ...preview.errorMeta(new Error('x'), 'fallback') }, { name: 'fallback', managed: undefined })

  assert.equal(preview.unwrapEntry({ entry: { name: 'a' } }).name, 'a')
  assert.equal(preview.unwrapEntry({ name: 'a' }).name, 'a')

  assert.equal(preview.isExistsError({ code: 'exists' }), true)
  assert.equal(preview.isExistsError({ code: 'local-modified' }), false)
  assert.equal(preview.isLocalModifiedError({ code: 'local-modified' }), true)
  assert.equal(preview.isLocalModifiedError({ code: 'exists' }), false)

  assert.equal(preview.catalogLinkFor('https://github.com/abuluoshuai/sch-skills'), 'https://github.com/abuluoshuai/sch-skills/blob/main/catalog.json')
  assert.equal(preview.catalogLinkFor('https://example.test/catalog.json'), 'https://example.test/catalog.json')

  const now = new Date(2026, 11, 16, 23, 30, 0).getTime()
  assert.equal(preview.formatTime(now - 20_000, now), '刚刚')
  assert.equal(preview.formatTime(now - 5 * 60_000, now), '5 分钟前')
  assert.equal(preview.formatTime(new Date(2026, 11, 15, 21, 5).getTime(), now), '昨天')
  assert.equal(preview.formatTime(null, now), '')
  assert.equal(preview.formatBytes(2048), '2.0 KB')
})

// ── HTTP API ───────────────────────────────────────────────────────────────
test('http api resolves under document.baseURI api/sch-skills/ with same-origin/no-store', async () => {
  const { calls, fetch } = fakeFetchRecorder()
  const { preview } = loadClient({
    document: { baseURI: 'http://dsh.test/app/index.html?x=1#hash' },
    fetch,
  })
  const api = preview.createHttpApi()
  await api.overview()
  await api.overview({ refresh: true })
  await api.addCatalog({ github: 'https://github.com/o/r' })
  await api.removeCatalog('a/b')
  await api.install({ kind: 'skillmd', content: 'x' })
  await api.update({ name: 'my-skill' })
  await api.update({ name: 'my-skill', force: true })
  await api.remove({ name: 'my-skill' })

  assert.deepEqual(calls.map(call => `${call.init.method} ${call.url}`), [
    'GET http://dsh.test/app/api/sch-skills/overview',
    'GET http://dsh.test/app/api/sch-skills/overview?refresh=1',
    'POST http://dsh.test/app/api/sch-skills/catalog',
    'DELETE http://dsh.test/app/api/sch-skills/catalog/a%2Fb',
    'POST http://dsh.test/app/api/sch-skills/install',
    'POST http://dsh.test/app/api/sch-skills/update',
    'POST http://dsh.test/app/api/sch-skills/update',
    'POST http://dsh.test/app/api/sch-skills/delete',
  ])
  for (const call of calls) {
    assert.equal(call.init.credentials, 'same-origin')
    assert.equal(call.init.cache, 'no-store')
  }
  assert.equal(calls[0].init.body, undefined)
  assert.equal(calls[2].init.headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(calls[2].init.body), { github: 'https://github.com/o/r' })
  assert.deepEqual(JSON.parse(calls[4].init.body), { kind: 'skillmd', content: 'x' })
  assert.deepEqual(JSON.parse(calls[5].init.body), { name: 'my-skill' })
  assert.deepEqual(JSON.parse(calls[6].init.body), { name: 'my-skill', force: true })
  assert.deepEqual(JSON.parse(calls[7].init.body), { name: 'my-skill' })
})

test('http api accepts an explicit baseUrl and unwraps ok envelopes', async () => {
  const { calls, fetch } = fakeFetchRecorder(() => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, value: { custom: [{ id: 'x' }] } }),
  }))
  const { preview } = loadClient({ fetch })
  const api = preview.createHttpApi({ baseUrl: 'http://mock.test/base/api/sch-skills/' })
  const value = await api.overview()
  assert.deepEqual(JSON.parse(JSON.stringify(value)), { custom: [{ id: 'x' }] })
  assert.equal(calls[0].url, 'http://mock.test/base/api/sch-skills/overview')

  const empty = loadClient({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }) }).preview
  assert.equal(await empty.createHttpApi({ baseUrl: 'http://mock.test/api/sch-skills/' }).overview(), undefined)
})

test('http api surfaces error envelope code/message/details', async () => {
  const payload = {
    ok: false,
    error: { code: 'exists', message: '已存在同名技能「my-notes」。', details: { name: 'my-notes', managed: true } },
  }
  const { preview } = loadClient({
    document: { baseURI: 'http://dsh.test/' },
    fetch: async () => ({ ok: false, status: 409, json: async () => payload }),
  })
  const api = preview.createHttpApi()
  let caught = null
  try { await api.install({ kind: 'skillmd', content: 'x' }) } catch (error) { caught = error }
  assert.ok(caught instanceof Error || typeof caught?.message === 'string')
  assert.equal(caught.code, 'exists')
  assert.equal(caught.status, 409)
  assert.equal(caught.message, '已存在同名技能「my-notes」。')
  assert.deepEqual(JSON.parse(JSON.stringify(caught.details)), { name: 'my-notes', managed: true })
  assert.deepEqual({ ...preview.errorMeta(caught) }, { name: 'my-notes', managed: true })
  assert.equal(preview.isExistsError(caught), true)

  const localModified = { ok: false, error: { code: 'local-modified', message: '本地文件已被修改。', details: { name: 'code-review' } } }
  const modified = loadClient({
    document: { baseURI: 'http://dsh.test/' },
    fetch: async () => ({ ok: false, status: 409, json: async () => localModified }),
  }).preview
  let caughtModified = null
  try { await modified.createHttpApi().update({ name: 'code-review' }) } catch (error) { caughtModified = error }
  assert.equal(caughtModified.code, 'local-modified')
  assert.equal(caughtModified.status, 409)
  assert.deepEqual({ ...modified.errorMeta(caughtModified) }, { name: 'code-review', managed: undefined })
  assert.equal(modified.isLocalModifiedError(caughtModified), true)
})

test('http api falls back to readable messages for non-JSON, bare errors and network failures', async () => {
  const nonJson = loadClient({
    document: { baseURI: 'http://dsh.test/' },
    fetch: async () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('bad json') } }),
  }).preview
  let caught = null
  try { await nonJson.createHttpApi().overview() } catch (error) { caught = error }
  assert.equal(caught.message, 'sch-skills 请求失败（HTTP 502）')
  assert.equal(caught.code, 'http-error')

  const bareError = loadClient({
    document: { baseURI: 'http://dsh.test/' },
    fetch: async () => ({ ok: false, status: 500, json: async () => ({ message: 'plain message' }) }),
  }).preview
  let caughtBare = null
  try { await bareError.createHttpApi().overview() } catch (error) { caughtBare = error }
  assert.equal(caughtBare.message, 'plain message')
  assert.equal(caughtBare.code, 'http-error')

  const networkDown = loadClient({
    document: { baseURI: 'http://dsh.test/' },
    fetch: async () => { throw new Error('ECONNREFUSED') },
  }).preview
  let caughtNetwork = null
  try { await networkDown.createHttpApi().overview() } catch (error) { caughtNetwork = error }
  assert.equal(caughtNetwork.code, 'network-error')
  assert.match(caughtNetwork.message, /无法连接 sch-skills 服务/)
  assert.match(caughtNetwork.message, /ECONNREFUSED/)
})

// ── preview mock API ───────────────────────────────────────────────────────
test('mock API: add catalog, install, conflicts, overwrite, update and delete', async () => {
  const { preview } = loadClient()
  const api = preview.createMockApi({ now: Date.now() })
  const initial = await api.overview()
  assert.equal(initial.skillService, true)
  assert.equal(initial.installed.length, 5)
  assert.equal(initial.catalog.builtin.length, 4)
  assert.equal(initial.catalog.custom.length, 2)
  assert.equal(initial.catalog.builtin.filter(entry => entry.installed).length, 2)
  assert.match(initial.skillsDir, /\.dsh\\skills$/)

  // addCatalog validates and appends to "我的".
  let bad = null
  try { await api.addCatalog({ github: 'https://example.com/not-github' }) } catch (error) { bad = error }
  assert.equal(bad.code, 'invalid-github-url')
  assert.equal(bad.status, 400)

  const added = await api.addCatalog({ github: 'https://github.com/acme/toolbox/tree/main/skills/new-skill' })
  assert.equal(added.id, 'new-skill')
  assert.equal(added.installed, false)
  const again = await api.addCatalog({ github: 'https://github.com/acme/toolbox/tree/main/skills/new-skill' })
  assert.equal(again.id, 'new-skill')
  const afterAdd = await api.overview()
  assert.equal(afterAdd.catalog.custom.length, 3)

  // install github -> installed entry
  const installed = await api.install({ kind: 'github', github: added.github })
  assert.equal(installed.name, 'new-skill')
  assert.equal(installed.source, 'github')
  assert.equal(installed.managed, true)
  assert.equal((await api.overview()).installed.length, 6)
  assert.equal((await api.overview()).catalog.custom.find(entry => entry.id === 'new-skill').installed, true)

  // duplicate install -> 409 exists with name/managed details
  let exists = null
  try { await api.install({ kind: 'github', github: added.github }) } catch (error) { exists = error }
  assert.equal(exists.code, 'exists')
  assert.equal(exists.status, 409)
  assert.equal(exists.name, 'new-skill')
  assert.equal(exists.managed, true)

  // skillmd: validation, install, conflict, overwrite
  let invalid = null
  try { await api.install({ kind: 'skillmd', content: 'no frontmatter' }) } catch (error) { invalid = error }
  assert.equal(invalid.code, 'invalid-frontmatter')
  assert.equal(invalid.status, 400)

  const content = '---\nname: fresh-skill\ndescription: 新的技能\n---\n\n# Fresh\n'
  const fresh = await api.install({ kind: 'skillmd', content })
  assert.equal(fresh.name, 'fresh-skill')
  assert.equal(fresh.source, 'skillmd')
  assert.equal(fresh.description, '新的技能')

  const overwriteContent = content.replace('新的技能', '覆盖后的简介')
  let conflict = null
  try { await api.install({ kind: 'skillmd', content: overwriteContent }) } catch (error) { conflict = error }
  assert.equal(conflict.code, 'exists')
  assert.equal(conflict.name, 'fresh-skill')
  assert.equal(conflict.managed, true)
  const overwritten = await api.install({ kind: 'skillmd', content: overwriteContent, overwrite: true })
  assert.equal(overwritten.description, '覆盖后的简介')
  const afterOverwrite = await api.overview()
  assert.equal(afterOverwrite.installed.filter(entry => entry.name === 'fresh-skill').length, 1)

  // update: local-modified first, then force, then no-op
  let modified = null
  try { await api.update({ name: 'code-review' }) } catch (error) { modified = error }
  assert.equal(modified.code, 'local-modified')
  assert.equal(modified.status, 409)
  assert.equal(modified.name, 'code-review')
  const forced = await api.update({ name: 'code-review', force: true })
  assert.equal(forced.changed, true)
  assert.equal(forced.entry.name, 'code-review')
  const noop = await api.update({ name: 'code-review' })
  assert.equal(noop.changed, false)
  const normal = await api.update({ name: 'release-notes' })
  assert.equal(normal.changed, true)
  assert.equal(normal.entry.name, 'release-notes')
})

test('mock API: update rejects non-github sources; delete backs up; catalog removal works', async () => {
  const { preview } = loadClient()
  const api = preview.createMockApi()

  let notUpdatable = null
  try { await api.update({ name: 'my-notes' }) } catch (error) { notUpdatable = error }
  assert.equal(notUpdatable.code, 'not-updatable')
  assert.equal(notUpdatable.status, 400)

  let missing = null
  try { await api.remove({ name: 'nope' }) } catch (error) { missing = error }
  assert.equal(missing.code, 'not-found')
  assert.equal(missing.status, 404)

  const removed = await api.remove({ name: 'local-helper' })
  assert.equal(removed.name, 'local-helper')
  assert.match(removed.backup, /sch-skills\\backups\\local-helper-/)
  assert.equal((await api.overview()).installed.some(entry => entry.name === 'local-helper'), false)

  let catalogBad = null
  try { await api.removeCatalog('code-review') } catch (error) { catalogBad = error }
  assert.equal(catalogBad.code, 'not-found')

  const removedCatalog = await api.removeCatalog('weekly-report')
  assert.equal(removedCatalog.id, 'weekly-report')
  assert.equal((await api.overview()).catalog.custom.some(entry => entry.id === 'weekly-report'), false)

  // Preview switches: empty data, warning switches and overview errors.
  const emptyApi = preview.createMockApi({ empty: true })
  const empty = await emptyApi.overview()
  assert.equal(empty.installed.length, 0)
  assert.equal(empty.catalog.builtin.length, 0)
  assert.equal(empty.catalog.custom.length, 0)

  const noServiceApi = preview.createMockApi({ skillService: false, catalogError: 'fetch failed' })
  const noService = await noServiceApi.overview()
  assert.equal(noService.skillService, false)
  assert.equal(noService.catalog.error, 'fetch failed')

  const brokenApi = preview.createMockApi({ overviewError: 'boom' })
  let broken = null
  try { await brokenApi.overview() } catch (error) { broken = error }
  assert.equal(broken.code, 'overview-failed')
  assert.equal(broken.message, 'boom')
})
