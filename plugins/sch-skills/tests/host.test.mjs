import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import * as tar from 'tar'
import {
  DEFAULT_CATALOG_URL,
  PRIORITY_NOTE,
  RESERVED_SKILL_NAMES,
  RESERVED_WARNINGS,
  createSchSkills,
} from '../lib/manager.js'
import { ROUTE_BASE, registerRoutes } from '../lib/routes.js'
import { apply, name as pluginName, VERSION } from '../lib/index.js'
import { SchSkillsError } from '../lib/errors.js'

const CATALOG_URL = 'https://catalog.test/catalog.json'

async function tempHome(t, prefix = 'sch-host-') {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function makeClock(start = 1_700_000_000_000) {
  let now = start
  return () => {
    now += 1000
    return now
  }
}

function skillMarkdown(name, description = 'A test skill', body = '# Test\n\nBody') {
  return `---\nname: ${name}\ndescription: ${description}\n---\n${body}\n`
}

async function archiveBuffer(files) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sch-host-fixture-'))
  try {
    for (const [relative, content] of Object.entries(files)) {
      const target = path.join(dir, ...relative.split('/'))
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, content)
    }
    const archive = path.join(dir, 'repo.tar.gz')
    const top = Object.keys(files)[0].split('/')[0]
    await tar.c({ gzip: true, cwd: dir, file: archive }, [top])
    return await readFile(archive)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function fixtureFetch(options = {}) {
  const state = {
    archive: options.archive,
    catalog: options.catalog ?? { version: 1, skills: [] },
    calls: [],
  }
  async function fetchImpl(url, init) {
    state.calls.push(url)
    if (url === CATALOG_URL) {
      const value = typeof state.catalog === 'function' ? await state.catalog() : state.catalog
      if (value instanceof Error) throw value
      return new Response(typeof value === 'string' ? value : JSON.stringify(value), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.startsWith('https://codeload.github.com/')) {
      const value = typeof state.archive === 'function' ? await state.archive(url) : state.archive
      if (value instanceof Error) throw value
      if (value === undefined) return new Response('not found', { status: 404 })
      return new Response(value, { status: 200 })
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
  return { state, fetchImpl }
}

async function makeManager(t, options = {}) {
  const home = await tempHome(t)
  const fixture = options.fixture ?? fixtureFetch()
  const manager = createSchSkills({
    home,
    catalogUrl: CATALOG_URL,
    fetchImpl: fixture.fetchImpl,
    clock: options.clock ?? makeClock(),
    ...(options.archiveTimeoutMs === undefined ? {} : { archiveTimeoutMs: options.archiveTimeoutMs }),
  })
  return { home, manager, fixture }
}

async function exists(target) {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

async function startServer(t, handler) {
  const server = createServer(handler)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  t.after(async () => {
    server.closeAllConnections?.()
    await new Promise(resolve => server.close(() => resolve()))
  })
  return `http://127.0.0.1:${server.address().port}`
}

// ------------------------------------------------------------------- manager

test('skill.md install: validation, conflict, overwrite backup, timestamps and delete', async t => {
  const { home, manager, fixture } = await makeManager(t)

  await assert.rejects(
    manager.install({ kind: 'skillmd', content: '# no frontmatter' }),
    error => error instanceof SchSkillsError && error.code === 'invalid-frontmatter' && error.status === 400,
  )
  await assert.rejects(
    manager.install({ kind: 'skillmd', content: skillMarkdown('Bad_Name') }),
    error => error instanceof SchSkillsError && error.code === 'invalid-name' && error.status === 400,
  )

  const v1 = skillMarkdown('demo-skill', 'first description', '# First title\n\nBody v1')
  const entry = await manager.install({ kind: 'skillmd', content: v1 })
  assert.equal(entry.name, 'demo-skill')
  assert.equal(entry.description, 'first description')
  assert.equal(entry.title, 'First title')
  assert.equal(entry.source, 'skillmd')
  assert.equal(entry.managed, true)
  assert.match(entry.digest, /^[0-9a-f]{64}$/)
  assert.ok(entry.installedAt)
  assert.equal(entry.updatedAt, entry.installedAt)
  assert.equal(await readFile(path.join(home, 'skills', 'demo-skill', 'SKILL.md'), 'utf8'), v1)
  const firstState = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8'))
  assert.equal(firstState.version, 1)
  assert.equal(firstState.installed['demo-skill'].source, 'skillmd')
  assert.equal(firstState.installed['demo-skill'].digest, entry.digest)
  assert.equal(firstState.customCatalog.length, 0)

  let overview = await manager.overview()
  assert.equal(overview.installed.length, 1)
  assert.equal(overview.installed[0].name, 'demo-skill')
  assert.equal(overview.installed[0].managed, true)
  assert.equal(overview.installed[0].source, 'skillmd')
  assert.equal(overview.catalog.error, undefined)
  assert.ok(overview.catalog.fetchedAt)
  assert.ok(overview.warnings.includes(PRIORITY_NOTE))

  const v2 = skillMarkdown('demo-skill', 'second description', '# Second title\n\nBody v2')
  let conflict
  try {
    await manager.install({ kind: 'skillmd', content: v2 })
  } catch (error) {
    conflict = error
  }
  assert.equal(conflict?.code, 'exists')
  assert.equal(conflict?.status, 409)
  assert.deepEqual(conflict?.details, { name: 'demo-skill', managed: true })
  assert.equal(conflict?.managed, true)
  assert.equal(await readFile(path.join(home, 'skills', 'demo-skill', 'SKILL.md'), 'utf8'), v1)

  const overwritten = await manager.install({ kind: 'skillmd', content: v2, overwrite: true })
  assert.equal(overwritten.description, 'second description')
  assert.equal(overwritten.title, 'Second title')
  assert.equal(overwritten.installedAt, entry.installedAt)
  assert.notEqual(overwritten.updatedAt, entry.updatedAt)
  assert.equal(await readFile(path.join(home, 'skills', 'demo-skill', 'SKILL.md'), 'utf8'), v2)
  const backups = await readdir(path.join(home, 'sch-skills', 'backups'))
  assert.equal(backups.length, 1)
  assert.ok(backups[0].startsWith('demo-skill-'))
  assert.equal(await readFile(path.join(home, 'sch-skills', 'backups', backups[0], 'SKILL.md'), 'utf8'), v1)

  const removed = await manager.remove({ name: 'demo-skill' })
  assert.equal(removed.name, 'demo-skill')
  assert.ok(removed.backup)
  assert.equal(await exists(path.join(home, 'skills', 'demo-skill')), false)
  assert.equal(await readFile(path.join(removed.backup, 'SKILL.md'), 'utf8'), v2)
  const afterState = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8'))
  assert.deepEqual(afterState.installed, {})
  await assert.rejects(
    manager.remove({ name: 'demo-skill' }),
    error => error instanceof SchSkillsError && error.code === 'not-found' && error.status === 404,
  )
})

test('GitHub tree install copies resources, updates with backups and records state', async t => {
  const url = 'https://github.com/acme/repo/tree/main/skills/demo'
  const v1 = await archiveBuffer({
    'repo-main/skills/demo/SKILL.md': skillMarkdown('demo-skill', 'remote v1', '# Demo V1'),
    'repo-main/skills/demo/notes.txt': 'notes v1',
    'repo-main/skills/demo/scripts/tool.sh': 'echo v1',
    'repo-main/README.md': 'unrelated root readme',
  })
  const { home, manager, fixture } = await makeManager(t, { fixture: fixtureFetch({ archive: v1 }) })

  const entry = await manager.install({ kind: 'github', github: url })
  assert.equal(entry.name, 'demo-skill')
  assert.equal(entry.source, 'github')
  assert.equal(entry.github, url)
  assert.equal(entry.managed, true)
  assert.equal(entry.description, 'remote v1')
  const skillDir = path.join(home, 'skills', 'demo-skill')
  assert.equal(await readFile(path.join(skillDir, 'notes.txt'), 'utf8'), 'notes v1')
  assert.equal(await readFile(path.join(skillDir, 'scripts', 'tool.sh'), 'utf8'), 'echo v1')
  assert.equal(await exists(path.join(skillDir, 'README.md')), false)
  assert.ok(fixture.state.calls.includes('https://codeload.github.com/acme/repo/tar.gz/main'))

  const state = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8'))
  assert.equal(state.installed['demo-skill'].source, 'github')
  assert.equal(state.installed['demo-skill'].github, url)
  assert.equal(state.installed['demo-skill'].ref, 'main')
  assert.equal(state.installed['demo-skill'].path, 'skills/demo')
  assert.equal(state.installed['demo-skill'].digest, entry.digest)

  const same = await manager.update({ name: 'demo-skill' })
  assert.equal(same.name, 'demo-skill')
  assert.equal(same.changed, false)
  assert.equal(same.entry.description, 'remote v1')
  assert.equal(same.entry.installedAt, entry.installedAt)
  assert.notEqual(same.entry.updatedAt, entry.updatedAt)
  assert.equal((await readdir(path.join(home, 'sch-skills', 'backups'))).length, 1)

  const v2 = await archiveBuffer({
    'repo-main/skills/demo/SKILL.md': skillMarkdown('demo-skill', 'remote v2', '# Demo V2'),
    'repo-main/skills/demo/notes.txt': 'notes v2',
    'repo-main/skills/demo/extra.txt': 'new file',
    'repo-main/README.md': 'unrelated root readme',
  })
  fixture.state.archive = v2
  const updated = await manager.update({ name: 'demo-skill' })
  assert.equal(updated.changed, true)
  assert.equal(updated.entry.description, 'remote v2')
  assert.equal(updated.entry.digest, updated.entry.digest)
  assert.equal(await readFile(path.join(skillDir, 'notes.txt'), 'utf8'), 'notes v2')
  assert.equal(await readFile(path.join(skillDir, 'extra.txt'), 'utf8'), 'new file')
  assert.equal(await exists(path.join(skillDir, 'scripts', 'tool.sh')), false)
  const backups = await readdir(path.join(home, 'sch-skills', 'backups'))
  assert.equal(backups.length, 2)
  const older = backups.sort()[0]
  const newer = backups.sort()[1]
  assert.equal(await readFile(path.join(home, 'sch-skills', 'backups', older, 'SKILL.md'), 'utf8'), skillMarkdown('demo-skill', 'remote v1', '# Demo V1'))
  assert.ok(await exists(path.join(home, 'sch-skills', 'backups', older, 'scripts', 'tool.sh')))
  assert.equal(await readFile(path.join(home, 'sch-skills', 'backups', newer, 'notes.txt'), 'utf8'), 'notes v1')

  const after = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8'))
  assert.equal(after.installed['demo-skill'].digest, updated.entry.digest)
  assert.equal(after.installed['demo-skill'].installedAt, entry.installedAt)
})

test('large catalog entries keep homepage/large metadata, extend file-count limits and update in large mode', async t => {
  const url = 'https://github.com/acme/repo/tree/main/skills/big'
  const files = {
    'repo-main/skills/big/SKILL.md': skillMarkdown('big-skill', 'large fixture', '# Big'),
  }
  for (let index = 0; index < 205; index += 1) {
    files[`repo-main/skills/big/data/f-${String(index).padStart(3, '0')}.txt`] = `file ${index}`
  }
  const archive = await archiveBuffer(files)
  const catalog = {
    version: 1,
    skills: [{
      id: 'big-skill',
      name: 'Big Skill',
      description: 'large fixture',
      github: url,
      homepage: 'https://github.com/acme/repo',
      tags: ['large'],
      large: true,
    }],
  }
  const { home, manager } = await makeManager(t, { fixture: fixtureFetch({ archive, catalog }) })
  const overview = await manager.overview()
  assert.equal(overview.catalog.builtin[0].homepage, 'https://github.com/acme/repo')
  assert.equal(overview.catalog.builtin[0].large, true)

  await assert.rejects(
    manager.install({ kind: 'github', github: url }),
    error => error instanceof SchSkillsError && error.code === 'archive-too-large' && error.details.kind === 'file-count',
  )
  const installed = await manager.install({ kind: 'github', github: url, large: true })
  assert.equal(installed.name, 'big-skill')
  assert.equal(await exists(path.join(home, 'skills', 'big-skill', 'data', 'f-204.txt')), true)
  const state = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8'))
  assert.equal(state.installed['big-skill'].large, true)
  const updated = await manager.update({ name: 'big-skill' })
  assert.equal(updated.changed, false)
  assert.equal(state.installed['big-skill'].large, true)
})

test('a repo-root link downloads HEAD and pins the single nested skill', async t => {
  const archive = await archiveBuffer({
    'repo-main/skills/only/SKILL.md': skillMarkdown('only-skill', 'only one', '# Only'),
    'repo-main/skills/only/asset.txt': 'asset',
    'repo-main/README.md': 'docs',
  })
  const { home, manager, fixture } = await makeManager(t, { fixture: fixtureFetch({ archive }) })
  const entry = await manager.install({ kind: 'github', github: 'https://github.com/acme/repo' })
  assert.equal(entry.name, 'only-skill')
  assert.ok(fixture.state.calls.includes('https://codeload.github.com/acme/repo/tar.gz/HEAD'))
  const state = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8'))
  assert.equal(state.installed['only-skill'].ref, 'HEAD')
  assert.equal(state.installed['only-skill'].path, 'skills/only')
  const updated = await manager.update({ name: 'only-skill' })
  assert.equal(updated.changed, false)
  assert.ok(fixture.state.calls.filter(url => url.endsWith('/tar.gz/HEAD')).length >= 2)
})

test('multiple skills require a subdir; addCatalog upserts, lists and removeCatalog removes', async t => {
  const archive = await archiveBuffer({
    'repo-main/skills/alpha/SKILL.md': skillMarkdown('alpha-skill', 'alpha desc', '# Alpha'),
    'repo-main/skills/alpha/alpha.txt': 'a',
    'repo-main/skills/beta/SKILL.md': skillMarkdown('beta-skill', 'beta desc', '# Beta'),
  })
  const { home, manager } = await makeManager(t, { fixture: fixtureFetch({ archive }) })
  const repoUrl = 'https://github.com/acme/repo'
  const alphaBlob = 'https://github.com/acme/repo/blob/main/skills/alpha/SKILL.md'
  const betaTree = 'https://github.com/acme/repo/tree/main/skills/beta'

  await assert.rejects(
    manager.install({ kind: 'github', github: repoUrl }),
    error => error instanceof SchSkillsError && error.code === 'multiple-skills' && error.status === 409
      && error.details.skills.includes('skills/alpha') && error.details.skills.includes('skills/beta'),
  )
  await assert.rejects(
    manager.addCatalog({ github: repoUrl }),
    error => error instanceof SchSkillsError && error.code === 'multiple-skills' && error.status === 409,
  )

  const added = await manager.addCatalog({ github: alphaBlob })
  assert.equal(added.id, 'alpha-skill')
  assert.equal(added.name, 'alpha-skill')
  assert.equal(added.description, 'alpha desc')
  assert.equal(added.github, alphaBlob)
  assert.equal(added.installed, false)
  let state = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8'))
  assert.equal(state.customCatalog.length, 1)
  assert.equal(state.customCatalog[0].id, 'alpha-skill')
  assert.ok(state.customCatalog[0].createdAt)
  const createdAt = state.customCatalog[0].createdAt

  await manager.addCatalog({ github: alphaBlob })
  state = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8'))
  assert.equal(state.customCatalog.length, 1)
  assert.equal(state.customCatalog[0].createdAt, createdAt)
  const beta = await manager.addCatalog({ github: betaTree })
  assert.equal(beta.id, 'beta-skill')
  assert.equal(beta.installed, false)

  let overview = await manager.overview()
  assert.deepEqual(overview.catalog.custom.map(entry => entry.id).sort(), ['alpha-skill', 'beta-skill'])
  assert.equal(overview.catalog.custom.find(entry => entry.id === 'alpha-skill').installed, false)

  const installed = await manager.install({ kind: 'github', github: alphaBlob })
  assert.equal(installed.name, 'alpha-skill')
  overview = await manager.overview()
  assert.equal(overview.catalog.custom.find(entry => entry.id === 'alpha-skill').installed, true)
  assert.equal(overview.catalog.custom.find(entry => entry.id === 'beta-skill').installed, false)

  assert.deepEqual(await manager.removeCatalog('alpha-skill'), { id: 'alpha-skill' })
  overview = await manager.overview()
  assert.deepEqual(overview.catalog.custom.map(entry => entry.id), ['beta-skill'])
  await assert.rejects(
    manager.removeCatalog('alpha-skill'),
    error => error instanceof SchSkillsError && error.code === 'not-found' && error.status === 404,
  )
  await assert.rejects(
    manager.addCatalog({ github: 'https://example.com/nope' }),
    error => error instanceof SchSkillsError && error.code === 'invalid-github' && error.status === 400,
  )
})

test('update protects local modifications and force restores upstream with a backup', async t => {
  const url = 'https://github.com/acme/repo/tree/main/skills/demo'
  const archive = await archiveBuffer({
    'repo-main/skills/demo/SKILL.md': skillMarkdown('demo-skill', 'upstream', '# Remote'),
    'repo-main/skills/demo/asset.txt': 'upstream asset',
  })
  const { home, manager, fixture } = await makeManager(t, { fixture: fixtureFetch({ archive }) })
  const entry = await manager.install({ kind: 'github', github: url })
  const dir = path.join(home, 'skills', 'demo-skill')
  await writeFile(path.join(dir, 'asset.txt'), 'locally edited')
  await writeFile(path.join(dir, 'local-extra.txt'), 'local extra')

  let modified
  try {
    await manager.update({ name: 'demo-skill' })
  } catch (error) {
    modified = error
  }
  assert.equal(modified?.code, 'local-modified')
  assert.equal(modified?.status, 409)
  assert.equal(modified?.details.name, 'demo-skill')
  assert.equal(modified?.details.recordedDigest, entry.digest)
  assert.notEqual(modified?.details.currentDigest, entry.digest)
  assert.equal(await readFile(path.join(dir, 'asset.txt'), 'utf8'), 'locally edited')
  assert.equal(await exists(path.join(dir, 'local-extra.txt')), true)
  assert.equal(await exists(path.join(home, 'sch-skills', 'backups')), false)

  const forced = await manager.update({ name: 'demo-skill', force: true })
  assert.equal(forced.changed, true)
  assert.equal(await readFile(path.join(dir, 'asset.txt'), 'utf8'), 'upstream asset')
  assert.equal(await exists(path.join(dir, 'local-extra.txt')), false)
  const backups = await readdir(path.join(home, 'sch-skills', 'backups'))
  assert.equal(backups.length, 1)
  assert.equal(await readFile(path.join(home, 'sch-skills', 'backups', backups[0], 'asset.txt'), 'utf8'), 'locally edited')
  assert.equal(await exists(path.join(home, 'sch-skills', 'backups', backups[0], 'local-extra.txt')), true)
})

test('unmanaged local skills are listed read-only, not silently overwritten, and delete with backups', async t => {
  const home = await tempHome(t)
  const skillsDir = path.join(home, 'skills')
  await mkdir(path.join(skillsDir, 'local-skill'), { recursive: true })
  await writeFile(path.join(skillsDir, 'local-skill', 'SKILL.md'), skillMarkdown('local-skill', 'local desc', '# Local'))
  await writeFile(path.join(skillsDir, 'local-skill', 'data.txt'), 'local data')
  await writeFile(path.join(skillsDir, 'flat-skill.md'), skillMarkdown('flat-skill', 'flat desc', '# Flat'))
  await mkdir(path.join(skillsDir, '.system'), { recursive: true })
  await writeFile(path.join(skillsDir, '.system', 'SKILL.md'), skillMarkdown('system-skill'))
  await mkdir(path.join(skillsDir, 'empty-dir'), { recursive: true })
  await writeFile(path.join(skillsDir, 'empty-dir', 'README.md'), 'not a skill')

  const fixture = fixtureFetch()
  const manager = createSchSkills({ home, catalogUrl: CATALOG_URL, fetchImpl: fixture.fetchImpl, clock: makeClock() })
  const overview = await manager.overview()
  assert.deepEqual(overview.installed.map(entry => entry.name), ['flat-skill', 'local-skill'])
  const local = overview.installed.find(entry => entry.name === 'local-skill')
  const flat = overview.installed.find(entry => entry.name === 'flat-skill')
  assert.equal(local.managed, false)
  assert.equal(local.source, 'local')
  assert.equal(local.description, 'local desc')
  assert.match(local.digest, /^[0-9a-f]{64}$/)
  assert.equal(local.github, undefined)
  assert.equal(flat.managed, false)
  assert.equal(flat.source, 'local')
  assert.equal(flat.title, 'Flat')

  const state = JSON.parse(await readFile(path.join(home, 'sch-skills', 'state.json'), 'utf8').catch(() => '{"installed":{}}'))
  assert.deepEqual(state.installed, {})

  let conflict
  try {
    await manager.install({ kind: 'skillmd', content: skillMarkdown('local-skill', 'replacement') })
  } catch (error) {
    conflict = error
  }
  assert.equal(conflict?.code, 'exists')
  assert.equal(conflict?.details.managed, false)
  assert.equal(await readFile(path.join(skillsDir, 'local-skill', 'SKILL.md'), 'utf8'), skillMarkdown('local-skill', 'local desc', '# Local'))

  const removed = await manager.remove({ name: 'local-skill' })
  assert.ok(removed.backup)
  assert.equal(await readFile(path.join(removed.backup, 'SKILL.md'), 'utf8'), skillMarkdown('local-skill', 'local desc', '# Local'))
  assert.equal(await readFile(path.join(removed.backup, 'data.txt'), 'utf8'), 'local data')
  assert.equal(await exists(path.join(skillsDir, 'local-skill')), false)
  const flatRemoved = await manager.remove({ name: 'flat-skill' })
  assert.ok(await exists(path.join(flatRemoved.backup, 'flat-skill.md')))
  assert.equal(await exists(path.join(skillsDir, 'flat-skill.md')), false)
  assert.equal(await exists(path.join(skillsDir, '.system', 'SKILL.md')), true)
})

test('overwriting an unmanaged flat skill or a bare target directory backs up the target first', async t => {
  const home = await tempHome(t)
  const skillsDir = path.join(home, 'skills')
  await mkdir(path.join(skillsDir, 'bare-target'), { recursive: true })
  await writeFile(path.join(skillsDir, 'bare-target', 'keep.txt'), 'bare target data')
  await writeFile(path.join(skillsDir, 'flat-overwrite.md'), skillMarkdown('flat-overwrite', 'flat original', '# Flat original'))
  const fixture = fixtureFetch()
  const manager = createSchSkills({ home, catalogUrl: CATALOG_URL, fetchImpl: fixture.fetchImpl, clock: makeClock() })

  let overview = await manager.overview()
  assert.deepEqual(overview.installed.map(entry => entry.name), ['flat-overwrite'])

  await assert.rejects(
    manager.install({ kind: 'skillmd', content: skillMarkdown('bare-target', 'new bare') }),
    error => error instanceof SchSkillsError && error.code === 'exists' && error.details.managed === false,
  )
  const bare = await manager.install({ kind: 'skillmd', content: skillMarkdown('bare-target', 'new bare'), overwrite: true })
  assert.equal(bare.name, 'bare-target')
  assert.ok(await exists(path.join(skillsDir, 'bare-target', 'SKILL.md')))
  assert.equal(await exists(path.join(skillsDir, 'bare-target', 'keep.txt')), false)
  const backups = await readdir(path.join(home, 'sch-skills', 'backups'))
  const bareBackup = backups.find(entry => entry.startsWith('bare-target-'))
  assert.equal(await readFile(path.join(home, 'sch-skills', 'backups', bareBackup, 'keep.txt'), 'utf8'), 'bare target data')

  await assert.rejects(
    manager.install({ kind: 'skillmd', content: skillMarkdown('flat-overwrite', 'new flat') }),
    error => error instanceof SchSkillsError && error.code === 'exists' && error.details.managed === false,
  )
  const overwritten = await manager.install({ kind: 'skillmd', content: skillMarkdown('flat-overwrite', 'new flat'), overwrite: true })
  assert.equal(overwritten.description, 'new flat')
  assert.equal(await exists(path.join(skillsDir, 'flat-overwrite.md')), false)
  assert.ok(await exists(path.join(skillsDir, 'flat-overwrite', 'SKILL.md')))
  const backupsAfter = await readdir(path.join(home, 'sch-skills', 'backups'))
  const flatBackup = backupsAfter.find(entry => entry.startsWith('flat-overwrite-'))
  assert.equal(
    await readFile(path.join(home, 'sch-skills', 'backups', flatBackup, 'flat-overwrite.md'), 'utf8'),
    skillMarkdown('flat-overwrite', 'flat original', '# Flat original'),
  )
  overview = await manager.overview()
  assert.deepEqual(overview.installed.map(entry => entry.name), ['bare-target', 'flat-overwrite'])
})

test('update refuses skillmd and unmanaged skills and reports missing names', async t => {
  const { home, manager } = await makeManager(t)
  await manager.install({ kind: 'skillmd', content: skillMarkdown('manual-skill') })
  await assert.rejects(
    manager.update({ name: 'manual-skill' }),
    error => error instanceof SchSkillsError && error.code === 'not-updatable' && error.status === 409,
  )
  await mkdir(path.join(home, 'skills', 'local-skill'), { recursive: true })
  await writeFile(path.join(home, 'skills', 'local-skill', 'SKILL.md'), skillMarkdown('local-skill'))
  await assert.rejects(
    manager.update({ name: 'local-skill' }),
    error => error instanceof SchSkillsError && error.code === 'not-updatable' && error.status === 409,
  )
  await assert.rejects(
    manager.update({ name: 'ghost-skill' }),
    error => error instanceof SchSkillsError && error.code === 'not-found' && error.status === 404,
  )
})

test('reserved skill names are allowed with warnings on catalog, installed entries and overview', async t => {
  const archive = await archiveBuffer({
    'repo-main/SKILL.md': skillMarkdown('computer-use', 'reserved demo', '# Computer Use'),
  })
  const { manager } = await makeManager(t, { fixture: fixtureFetch({ archive }) })
  const github = 'https://github.com/acme/repo/blob/main/SKILL.md'
  const added = await manager.addCatalog({ github })
  assert.equal(added.id, 'computer-use')
  assert.ok(Array.isArray(added.warnings))
  assert.ok(added.warnings.some(warning => warning.includes('computer-use')))

  const installed = await manager.install({ kind: 'github', github })
  assert.ok(installed.warnings.some(warning => warning.includes('computer-use')))
  await manager.install({ kind: 'skillmd', content: skillMarkdown('dsh-doc') })
  await manager.install({ kind: 'skillmd', content: skillMarkdown('dsh-upgrade-plugin') })

  const overview = await manager.overview()
  for (const reserved of RESERVED_SKILL_NAMES) {
    assert.ok(overview.warnings.some(warning => warning.includes(reserved)), reserved)
    const installedEntry = overview.installed.find(entry => entry.name === reserved)
    assert.ok(installedEntry.warnings.some(warning => warning.includes(reserved)), reserved)
    assert.equal(installedEntry.warnings.includes(RESERVED_WARNINGS[reserved]), true)
  }
  assert.ok(overview.catalog.custom.find(entry => entry.id === 'computer-use').warnings.length > 0)
})

// ------------------------------------------------------------------- catalog

test('built-in catalog is fetched over real HTTP, cached, refreshed and falls back on failures', async t => {
  let mode = 'ok'
  let catalog = {
    version: 1,
    skills: [
      {
        id: 'remote-skill',
        name: '远程技能',
        description: 'remote desc',
        github: 'https://github.com/acme/repo/tree/main/skills/demo',
        tags: ['remote'],
      },
      {
        id: 'computer-use',
        name: 'computer-use',
        description: 'shadowed builtin',
        github: 'https://github.com/acme/repo/tree/main/skills/computer-use',
      },
    ],
  }
  let hits = 0
  const base = await startServer(t, async (request, response) => {
    if (request.url !== '/catalog.json') {
      response.writeHead(404)
      response.end('nope')
      return
    }
    hits += 1
    if (mode === 'fail') {
      response.writeHead(500, { 'content-type': 'text/plain' })
      response.end('offline')
      return
    }
    if (mode === 'bad-json') {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end('{ not json')
      return
    }
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(catalog))
  })
  const catalogUrl = `${base}/catalog.json`
  const home = await tempHome(t)
  await mkdir(path.join(home, 'skills', 'remote-skill'), { recursive: true })
  await writeFile(path.join(home, 'skills', 'remote-skill', 'SKILL.md'), skillMarkdown('remote-skill'))
  let manager = createSchSkills({ home, catalogUrl, clock: makeClock() })

  const first = await manager.overview()
  assert.equal(hits, 1)
  assert.equal(first.catalog.builtin.length, 2)
  assert.equal(first.catalog.builtin.find(entry => entry.id === 'remote-skill').installed, true)
  assert.equal(first.catalog.builtin.find(entry => entry.id === 'computer-use').installed, false)
  assert.equal(first.catalog.builtin.find(entry => entry.id === 'remote-skill').name, '远程技能')
  assert.equal(first.catalog.error, undefined)
  assert.ok(first.catalog.fetchedAt)
  assert.ok(first.warnings.includes(PRIORITY_NOTE))
  assert.ok(first.catalog.builtin.find(entry => entry.id === 'computer-use').warnings.length > 0)
  assert.ok(first.warnings.some(warning => warning.includes('computer-use')))
  const firstFetchedAt = first.catalog.fetchedAt
  await assert.rejects(
    manager.removeCatalog('computer-use'),
    error => error instanceof SchSkillsError && error.code === 'builtin-catalog' && error.status === 409,
  )
  const cache = JSON.parse(await readFile(path.join(home, 'sch-skills', 'catalog-cache.json'), 'utf8'))
  assert.equal(cache.fetchedAt, firstFetchedAt)
  assert.equal(cache.skills.length, 2)

  catalog = { ...catalog, skills: [{ ...catalog.skills[0], name: '远程技能 v2' }] }
  manager = createSchSkills({ home, catalogUrl, clock: makeClock(1_800_000_000_000) })
  const cached = await manager.overview()
  assert.equal(hits, 1)
  assert.equal(cached.catalog.builtin[0].name, '远程技能')
  assert.equal(cached.catalog.fetchedAt, firstFetchedAt)

  const refreshed = await manager.overview({ refresh: true })
  assert.equal(hits, 2)
  assert.equal(refreshed.catalog.builtin.length, 1)
  assert.equal(refreshed.catalog.builtin[0].name, '远程技能 v2')
  assert.notEqual(refreshed.catalog.fetchedAt, firstFetchedAt)
  const refreshedAt = refreshed.catalog.fetchedAt

  mode = 'fail'
  const fallback = await manager.overview({ refresh: true })
  assert.equal(hits, 3)
  assert.equal(fallback.catalog.builtin[0].name, '远程技能 v2')
  assert.equal(fallback.catalog.fetchedAt, refreshedAt)
  assert.match(fallback.catalog.error, /缓存/u)

  mode = 'bad-json'
  const badJson = await manager.overview({ refresh: true })
  assert.equal(hits, 4)
  assert.equal(badJson.catalog.builtin[0].name, '远程技能 v2')
  assert.match(badJson.catalog.error, /JSON/u)

  mode = 'fail'
  const reopened = createSchSkills({ home, catalogUrl, clock: makeClock() })
  const fromCache = await reopened.overview()
  assert.equal(hits, 4)
  assert.equal(fromCache.catalog.builtin[0].name, '远程技能 v2')
  assert.equal(fromCache.catalog.error, undefined)

  const emptyHome = await tempHome(t)
  const offline = createSchSkills({ home: emptyHome, catalogUrl, clock: makeClock() })
  const empty = await offline.overview()
  assert.deepEqual(empty.catalog.builtin, [])
  assert.match(empty.catalog.error, /无法/u)
  assert.equal(await exists(path.join(emptyHome, 'skills')), false)
})

test('real fetch timeouts cover catalog and codeload, and codeload streaming works via local HTTP', async t => {
  const archive = await archiveBuffer({
    'repo-main/skills/demo/SKILL.md': skillMarkdown('http-skill', 'over local http', '# HTTP'),
    'repo-main/skills/demo/resource.txt': 'resource',
  })
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const base = await startServer(t, async (request, response) => {
    const send = (status, body) => {
      try {
        if (response.destroyed || response.writableEnded) return
        response.writeHead(status, { 'content-type': 'application/octet-stream' })
        response.end(body)
      } catch {
        /* the client may have aborted */
      }
    }
    if (request.url === '/catalog.json') {
      send(200, JSON.stringify({ version: 1, skills: [] }))
      return
    }
    if (request.url === '/slow-catalog.json') {
      await sleep(150)
      send(200, JSON.stringify({ version: 1, skills: [] }))
      return
    }
    if (request.url === '/acme/repo/tar.gz/main') {
      send(200, archive)
      return
    }
    if (request.url === '/acme/repo/tar.gz/slow') {
      await sleep(150)
      send(200, archive)
      return
    }
    send(404, 'not found')
  })
  const rewrite = (url, init) => {
    const target = url.startsWith('https://codeload.github.com/')
      ? `${base}/${url.slice('https://codeload.github.com/'.length)}`
      : url
    return fetch(target, init)
  }
  const home = await tempHome(t)
  const manager = createSchSkills({
    home,
    catalogUrl: `${base}/catalog.json`,
    fetchImpl: rewrite,
    archiveTimeoutMs: 40,
    clock: makeClock(),
  })
  const overview = await manager.overview()
  assert.equal(overview.catalog.error, undefined)
  await assert.rejects(
    manager.install({ kind: 'github', github: 'https://github.com/acme/repo/tree/slow' }),
    error => error instanceof SchSkillsError && error.code === 'upstream-timeout' && error.status === 502,
  )
  const installed = await manager.install({ kind: 'github', github: 'https://github.com/acme/repo/tree/main/skills/demo' })
  assert.equal(installed.name, 'http-skill')
  assert.equal(await readFile(path.join(home, 'skills', 'http-skill', 'resource.txt'), 'utf8'), 'resource')

  const otherHome = await tempHome(t)
  const slowCatalog = createSchSkills({
    home: otherHome,
    catalogUrl: `${base}/slow-catalog.json`,
    fetchImpl: rewrite,
    catalogTimeoutMs: 30,
    clock: makeClock(),
  })
  const timedOut = await slowCatalog.overview()
  assert.deepEqual(timedOut.catalog.builtin, [])
  assert.match(timedOut.catalog.error, /超时/u)
})

// --------------------------------------------------------------------- routes

function makeRequest({ method = 'GET', url, body, headers = {}, address = '127.0.0.1' } = {}) {
  const text = body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body))
  const stream = Readable.from(text === '' ? [] : [Buffer.from(text)])
  stream.method = method
  stream.url = url
  stream.headers = { host: 'dsh.test', 'sec-fetch-site': 'same-origin', ...headers }
  stream.socket = { remoteAddress: address }
  return stream
}

function makeResponse() {
  let resolve
  const done = new Promise(doneResolve => { resolve = doneResolve })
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
    destroy() {
      resolve()
    },
  }
  return { response, done }
}

async function routeHarness(t, options = {}) {
  const home = options.home ?? await tempHome(t)
  const fixture = options.fixture ?? fixtureFetch()
  const manager = createSchSkills({
    home,
    catalogUrl: CATALOG_URL,
    fetchImpl: fixture.fetchImpl,
    clock: makeClock(),
  })
  let registered
  const ctx = {
    webServer: {
      register(route) {
        registered = route
        return () => { registered = undefined }
      },
    },
    ...(options.connection === undefined ? {} : { connection: options.connection }),
  }
  if (options.skillService !== undefined) {
    ctx.get = service => (service === 'skills' ? (options.skillService ? { available: true } : undefined) : undefined)
  }
  const dispose = registerRoutes(ctx, manager, { version: '0.1.0' })
  t.after(() => dispose?.())
  assert.equal(registered.kind, 'prefix')
  assert.equal(registered.path, ROUTE_BASE)
  async function call(requestOptions) {
    const request = makeRequest(requestOptions)
    const { response, done } = makeResponse()
    await registered.handler(request, response)
    await done
    let body
    try {
      body = JSON.parse(response.text)
    } catch {
      body = response.text
    }
    return { status: response.status, body, headers: response.headers }
  }
  return { call, manager, fixture, home }
}

test('routes: overview envelope, skillService flag, skill.md install/conflict/overwrite/delete', async t => {
  const { call, fixture, home } = await routeHarness(t, { skillService: true })
  let result = await call({ url: `${ROUTE_BASE}/overview` })
  assert.equal(result.status, 200)
  assert.equal(result.body.ok, true)
  assert.equal(result.body.value.skillService, true)
  assert.equal(result.body.value.skillsDir, path.join(home, 'skills'))
  assert.ok(Array.isArray(result.body.value.installed))
  assert.ok(Array.isArray(result.body.value.catalog.builtin))
  assert.ok(Array.isArray(result.body.value.catalog.custom))
  assert.ok(result.body.value.warnings.some(warning => warning.includes('优先级')))
  assert.equal(fixture.state.calls.filter(url => url === CATALOG_URL).length, 1)

  let content = skillMarkdown('route-skill', 'route v1', '# Route')
  result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: { kind: 'skillmd', content } })
  assert.equal(result.status, 200)
  assert.equal(result.body.ok, true)
  assert.equal(result.body.value.name, 'route-skill')
  assert.equal(result.body.value.managed, true)
  assert.equal(result.body.value.source, 'skillmd')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: { kind: 'skillmd', content } })
  assert.equal(result.status, 409)
  assert.equal(result.body.ok, false)
  assert.equal(result.body.error.code, 'exists')
  assert.deepEqual(result.body.error.details, { name: 'route-skill', managed: true })
  assert.equal(result.body.error.name, 'route-skill')
  assert.equal(result.body.error.managed, true)
  assert.equal(typeof result.body.error.message, 'string')

  content = skillMarkdown('route-skill', 'route v2', '# Route 2')
  result = await call({
    method: 'POST',
    url: `${ROUTE_BASE}/install`,
    body: { kind: 'skillmd', content, overwrite: true },
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.description, 'route v2')
  assert.equal((await readdir(path.join(home, 'sch-skills', 'backups'))).length, 1)

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/delete`, body: { name: 'route-skill' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.name, 'route-skill')
  assert.ok(result.body.value.backup)
  assert.equal(await exists(path.join(home, 'skills', 'route-skill')), false)
  assert.equal(await exists(result.body.value.backup), true)

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/delete`, body: { name: 'route-skill' } })
  assert.equal(result.status, 404)
  assert.equal(result.body.error.code, 'not-found')
})

test('routes: GitHub CRUD, catalog add/remove, and local-modified 409 details', async t => {
  const archive = await archiveBuffer({
    'repo-main/skills/demo/SKILL.md': skillMarkdown('route-gh', 'github route', '# GH'),
    'repo-main/skills/demo/asset.txt': 'asset',
  })
  const { call, home } = await routeHarness(t, { fixture: fixtureFetch({ archive }) })
  const github = 'https://github.com/acme/repo/tree/main/skills/demo'

  let result = await call({ method: 'POST', url: `${ROUTE_BASE}/catalog`, body: { github } })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.id, 'route-gh')
  assert.equal(result.body.value.installed, false)

  result = await call({ url: `${ROUTE_BASE}/overview` })
  assert.equal(result.body.value.catalog.custom.length, 1)
  assert.equal(result.body.value.catalog.custom[0].installed, false)

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: { kind: 'github', github } })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.github, github)
  assert.equal(result.body.value.source, 'github')
  assert.equal(await readFile(path.join(home, 'skills', 'route-gh', 'asset.txt'), 'utf8'), 'asset')

  result = await call({ url: `${ROUTE_BASE}/overview` })
  assert.equal(result.body.value.catalog.custom[0].installed, true)

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/update`, body: { name: 'route-gh' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.name, 'route-gh')
  assert.equal(result.body.value.changed, false)
  assert.equal(result.body.value.entry.name, 'route-gh')

  await writeFile(path.join(home, 'skills', 'route-gh', 'asset.txt'), 'local change')
  result = await call({ method: 'POST', url: `${ROUTE_BASE}/update`, body: { name: 'route-gh' } })
  assert.equal(result.status, 409)
  assert.equal(result.body.error.code, 'local-modified')
  assert.equal(result.body.error.name, 'route-gh')
  assert.ok(result.body.error.details.currentDigest)
  assert.ok(result.body.error.details.recordedDigest)
  assert.equal(result.body.error.currentDigest, result.body.error.details.currentDigest)

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/update`, body: { name: 'route-gh', force: true } })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.changed, true)
  assert.equal(await readFile(path.join(home, 'skills', 'route-gh', 'asset.txt'), 'utf8'), 'asset')

  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/catalog/${encodeURIComponent('route-gh')}` })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body.value, { id: 'route-gh' })
  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/catalog/${encodeURIComponent('route-gh')}` })
  assert.equal(result.status, 404)
  assert.equal(result.body.error.code, 'not-found')
})

test('routes: malformed JSON, validation, method and payload statuses', async t => {
  const { call } = await routeHarness(t)
  let result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: '{ nope' })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-json')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: '[]' })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-json')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: { kind: 'nope' } })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-kind')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: { kind: 'skillmd', content: '# no' } })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-frontmatter')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: { kind: 'github', github: 'https://example.com/x' } })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-github')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/catalog`, body: {} })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-github')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/update`, body: { name: 'ghost' } })
  assert.equal(result.status, 404)
  assert.equal(result.body.error.code, 'not-found')

  result = await call({ method: 'POST', url: `${ROUTE_BASE}/install`, body: 'x'.repeat(2 * 1024 * 1024 + 1) })
  assert.equal(result.status, 413)
  assert.equal(result.body.error.code, 'too-large')
  assert.equal(result.body.error.limit, 2 * 1024 * 1024)

  result = await call({ method: 'GET', url: `${ROUTE_BASE}/overview`, body: {} })
  assert.equal(result.status, 200)
  assert.equal(result.body.value.skillService, false)

  result = await call({ method: 'PUT', url: `${ROUTE_BASE}/overview` })
  assert.equal(result.status, 405)
  assert.equal(result.body.error.code, 'method')

  result = await call({ method: 'GET', url: `${ROUTE_BASE}/install` })
  assert.equal(result.status, 405)

  result = await call({ url: `${ROUTE_BASE}/nope` })
  assert.equal(result.status, 404)
  assert.equal(result.body.error.code, 'not-found')

  result = await call({ method: 'DELETE', url: `${ROUTE_BASE}/catalog/%E0%A4%A` })
  assert.equal(result.status, 400)
  assert.equal(result.body.error.code, 'invalid-id')
})

test('routes: same-origin/loopback fence, forwarded headers and Connection rejection', async t => {
  const { call, home } = await routeHarness(t)
  let result = await call({
    method: 'POST',
    url: `${ROUTE_BASE}/install`,
    body: { kind: 'skillmd', content: skillMarkdown('cross-skill') },
    address: '192.168.1.20',
    headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
  })
  assert.equal(result.status, 403)
  assert.equal(result.body.error.code, 'forbidden')
  assert.equal(await exists(path.join(home, 'skills', 'cross-skill')), false)

  result = await call({
    method: 'POST',
    url: `${ROUTE_BASE}/install`,
    body: { kind: 'skillmd', content: skillMarkdown('same-origin-skill') },
    address: '192.168.1.20',
    headers: { 'sec-fetch-site': 'same-origin', origin: 'http://dsh.test' },
  })
  assert.equal(result.status, 200)

  result = await call({
    method: 'POST',
    url: `${ROUTE_BASE}/install`,
    body: { kind: 'skillmd', content: skillMarkdown('loopback-skill') },
    address: '127.0.0.1',
    headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
  })
  assert.equal(result.status, 200)

  result = await call({
    method: 'POST',
    url: `${ROUTE_BASE}/install`,
    body: { kind: 'skillmd', content: skillMarkdown('forwarded-skill') },
    address: '127.0.0.1',
    headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example', 'x-forwarded-for': '8.8.8.8' },
  })
  assert.equal(result.status, 403)

  result = await call({
    url: `${ROUTE_BASE}/overview`,
    address: '192.168.1.20',
    headers: { 'sec-fetch-site': 'same-origin', origin: 'https://evil.example', 'x-forwarded-for': '8.8.8.8' },
  })
  assert.equal(result.status, 403)

  const fenced = await routeHarness(t, { connection: { requestRejection: () => 403 } })
  result = await fenced.call({ url: `${ROUTE_BASE}/overview` })
  assert.equal(result.status, 403)
  assert.equal(result.body.error.code, 'forbidden')
})

// ---------------------------------------------------------------- Host entry

test('Host entry exports name/VERSION and mounts routes through ctx.inject(webServer)', async t => {
  assert.equal(pluginName, 'sch-skills')
  assert.equal(VERSION, '0.2.0')
  const base = await startServer(t, (request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ version: 1, skills: [] }))
  })
  const home = await tempHome(t)
  let injectedServices
  let registered
  let cleanup
  const logger = { info() {}, warn() {}, error() {} }
  const ctx = {
    logger,
    get(service) {
      return service === 'skills' ? { available: true } : undefined
    },
    inject(services, callback) {
      injectedServices = services
      cleanup = callback({
        webServer: {
          register(route) {
            registered = route
            return () => { registered = undefined }
          },
        },
        get: service => ctx.get(service),
      })
    },
  }
  apply(ctx, { home, catalogUrl: `${base}/catalog.json` })
  assert.deepEqual(injectedServices, ['webServer'])
  assert.equal(registered.kind, 'prefix')
  assert.equal(registered.path, ROUTE_BASE)
  const request = makeRequest({ url: `${ROUTE_BASE}/overview` })
  const { response, done } = makeResponse()
  await registered.handler(request, response)
  await done
  const body = JSON.parse(response.text)
  assert.equal(response.status, 200)
  assert.equal(body.ok, true)
  assert.equal(body.value.skillsDir, path.join(home, 'skills'))
  assert.equal(body.value.skillService, true)
  assert.equal(typeof cleanup, 'function')
  cleanup()
  assert.equal(registered, undefined)
})

test('default catalog URL and exported constants match the contract', () => {
  assert.equal(DEFAULT_CATALOG_URL, 'https://raw.githubusercontent.com/abuluoshuai/sch-skills/main/catalog.json')
  assert.deepEqual([...RESERVED_SKILL_NAMES], ['computer-use', 'dsh-doc', 'dsh-upgrade-plugin'])
  assert.equal(RESERVED_WARNINGS['computer-use'].includes('250'), true)
  assert.equal(RESERVED_WARNINGS['dsh-doc'].includes('300'), true)
})
