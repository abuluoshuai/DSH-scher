import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import * as tar from 'tar'
import {
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  downloadSkillArchive,
  fetchBytes,
  githubArchiveUrl,
  parseGitHubUrl,
  readSkillArchive,
} from '../lib/github.js'
import { inspectSkillMarkdown, parseSkillMarkdown } from '../lib/frontmatter.js'
import { SchSkillsError } from '../lib/errors.js'

async function tempDir(t, prefix = 'sch-github-') {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function writeOctal(buffer, offset, length, value) {
  const text = `${value.toString(8).padStart(length - 1, '0')}\0`
  buffer.write(text, offset, length, 'ascii')
}

/** Build a raw tar header + body. Used for archives tar.c refuses to create. */
function rawTarEntry({ entryPath, type = '0', content = Buffer.alloc(0), linkpath = '' }) {
  if (!Buffer.isBuffer(content)) content = Buffer.from(content)
  const header = Buffer.alloc(512)
  header.write(entryPath, 0, Math.min(Buffer.byteLength(entryPath), 100), 'utf8')
  writeOctal(header, 100, 8, 0o644)
  writeOctal(header, 108, 8, 0)
  writeOctal(header, 116, 8, 0)
  writeOctal(header, 124, 12, content.length)
  writeOctal(header, 136, 12, 0)
  header.fill(0x20, 148, 156)
  header.write(type, 156, 1, 'ascii')
  if (linkpath !== '') header.write(linkpath, 157, 100, 'utf8')
  header.write('ustar\0', 257, 6, 'ascii')
  header.write('00', 263, 2, 'ascii')
  let checksum = 0
  for (const byte of header) checksum += byte
  header.write(checksum.toString(8).padStart(6, '0'), 148, 6, 'ascii')
  header[154] = 0
  header[155] = 0x20
  const padded = Buffer.alloc(Math.ceil(content.length / 512) * 512)
  content.copy(padded)
  return Buffer.concat([header, padded])
}

function rawTarGz(entries) {
  return gzipSync(Buffer.concat([...entries.map(rawTarEntry), Buffer.alloc(1024)]))
}

function skillMarkdown(name, description = 'A test skill', body = '# Test\n\nBody') {
  return `---\nname: ${name}\ndescription: ${description}\n---\n${body}\n`
}

async function archiveFrom(files) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sch-github-fixture-'))
  try {
    for (const [relative, content] of Object.entries(files)) {
      const target = path.join(dir, ...relative.split('/'))
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, content)
    }
    const archive = path.join(dir, 'archive.tar.gz')
    const top = Object.keys(files)[0].split('/')[0]
    await tar.c({ gzip: true, cwd: dir, file: archive }, [top])
    return await readFile(archive)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function archiveFile(t, files) {
  const dir = await tempDir(t)
  const buffer = await archiveFrom(files)
  const file = path.join(dir, 'repo.tar.gz')
  await writeFile(file, buffer)
  return file
}

// ----------------------------------------------------------------- frontmatter

test('frontmatter parser accepts valid DSH skill docs and extracts metadata', () => {
  const parsed = parseSkillMarkdown(skillMarkdown('demo-skill', 'Demo description', '# Demo title\n\nHello'))
  assert.equal(parsed.name, 'demo-skill')
  assert.equal(parsed.description, 'Demo description')
  assert.equal(parsed.title, 'Demo title')

  const crlf = inspectSkillMarkdown('---\r\nname: crlf-skill\r\ndescription: CRLF works\r\n---\r\nbody')
  assert.equal(crlf.ok, true)
  assert.equal(crlf.name, 'crlf-skill')

  const frontmatterTitle = inspectSkillMarkdown('---\nname: titled\ntitle: 自定义标题\ndescription: desc\n---\nbody')
  assert.equal(frontmatterTitle.title, '自定义标题')

  const invocation = inspectSkillMarkdown('---\nname: invocable\ndescription: desc\ndisable-model-invocation: "yes"\nuser-invocable: 0\n---\nbody')
  assert.equal(invocation.ok, true)
})

test('frontmatter parser rejects missing/invalid frontmatter and names', () => {
  const cases = [
    ['# no frontmatter', 'invalid-frontmatter'],
    ['---\nname: ok\n---\nbody', 'invalid-description'],
    ['---\ndescription: no name\n---\nbody', 'invalid-name'],
    ['---\nname: Bad_Name\ndescription: x\n---\n', 'invalid-name'],
    ['---\nname: -leading\ndescription: x\n---\n', 'invalid-name'],
    ['---\nname: ok\ndescription: ""\n---\n', 'invalid-description'],
    ['---\nname: [unclosed\ndescription: x\n---\n', 'invalid-frontmatter'],
    ['---\nname: ok\ndescription: x\n', 'invalid-frontmatter'],
    ['---\nname: ok\ndescription: x\nuser-invocable: maybe\n---\n', 'invalid-frontmatter'],
    ['---\nname: ok\ndescription: x\nmodelInvocable: true\n---\n', 'invalid-frontmatter'],
  ]
  for (const [content, code] of cases) {
    const result = inspectSkillMarkdown(content)
    assert.equal(result.ok, false, content)
    assert.equal(result.code, code, content)
    assert.throws(() => parseSkillMarkdown(content), error => error instanceof SchSkillsError && error.code === code && error.status === 400)
  }
})

// ------------------------------------------------------------------ GitHub URL

test('GitHub links: repo, tree, blob, raw and refs/heads', () => {
  assert.deepEqual(
    { ...parseGitHubUrl('https://github.com/acme/repo') },
    { owner: 'acme', repo: 'repo', path: '', exact: false, kind: 'repo', url: 'https://github.com/acme/repo' },
  )

  let parsed = parseGitHubUrl('https://www.github.com/acme/repo.git/tree/main/skills/demo?tab=readme#x')
  assert.equal(parsed.owner, 'acme')
  assert.equal(parsed.repo, 'repo')
  assert.equal(parsed.ref, 'main')
  assert.equal(parsed.path, 'skills/demo')
  assert.equal(parsed.exact, false)
  assert.equal(parsed.kind, 'tree')

  parsed = parseGitHubUrl('https://github.com/acme/repo/blob/v1.2.3/skills/demo/SKILL.md')
  assert.equal(parsed.ref, 'v1.2.3')
  assert.equal(parsed.path, 'skills/demo')
  assert.equal(parsed.exact, true)
  assert.equal(parsed.kind, 'blob')

  parsed = parseGitHubUrl('https://raw.githubusercontent.com/acme/repo/main/skills/demo/SKILL.md')
  assert.equal(parsed.ref, 'main')
  assert.equal(parsed.path, 'skills/demo')
  assert.equal(parsed.exact, true)
  assert.equal(parsed.kind, 'raw')

  parsed = parseGitHubUrl('https://raw.githubusercontent.com/acme/repo/refs/heads/main/skills/demo/SKILL.md')
  assert.equal(parsed.ref, 'main')
  assert.equal(parsed.path, 'skills/demo')

  parsed = parseGitHubUrl('https://github.com/acme/repo/raw/main/SKILL.md')
  assert.equal(parsed.path, '')
  assert.equal(parsed.exact, true)
  assert.equal(parsed.kind, 'raw')
})

test('GitHub links reject non-GitHub hosts, bad refs, unsafe paths and non-SKILL blob links', () => {
  const invalid = [
    '',
    'not a url',
    'ftp://github.com/acme/repo',
    'https://example.com/acme/repo',
    'https://user:pass@github.com/acme/repo',
    'https://github.com/acme',
    'https://github.com/acme/repo/issues',
    'https://github.com/acme/repo/tree/../etc',
    'https://github.com/acme/repo/tree/main/..%2Fescape',
    'https://github.com/acme/repo/tree/main/%2e%2e',
    'https://github.com/acme/repo/blob/main/README.md',
    'https://raw.githubusercontent.com/acme/repo/main/README.md',
    'https://raw.githubusercontent.com/acme/repo/main/..%2Fevil/SKILL.md',
    'https://raw.githubusercontent.com/acme/repo/refs/heads/main/SKILL.md/extra',
  ]
  for (const url of invalid) {
    assert.throws(() => parseGitHubUrl(url), error => error instanceof SchSkillsError && error.status === 400, url)
  }
})

test('codeload URL uses HEAD for repository root links and encodes normal refs', () => {
  assert.equal(githubArchiveUrl(parseGitHubUrl('https://github.com/acme/repo')), 'https://codeload.github.com/acme/repo/tar.gz/HEAD')
  assert.equal(githubArchiveUrl(parseGitHubUrl('https://github.com/acme/repo/tree/main/skills/demo')), 'https://codeload.github.com/acme/repo/tar.gz/main')
})

// ------------------------------------------------------------------ archive read

test('readSkillArchive finds a root-level skill, keeps resources, and ignores unrelated files', async t => {
  const buffer = await archiveFrom({
    'repo-main/SKILL.md': skillMarkdown('demo-skill'),
    'repo-main/scripts/run.py': 'print("hi")',
    'repo-main/LICENSE': 'MIT',
    'repo-main/other/README.md': 'not a skill',
  })
  const dir = await tempDir(t)
  const file = path.join(dir, 'a.tar.gz')
  await writeFile(file, buffer)
  const spec = parseGitHubUrl('https://github.com/acme/repo')
  const meta = await readSkillArchive(file, spec)
  assert.equal(meta.name, 'demo-skill')
  assert.equal(meta.skillPath, '')
  assert.deepEqual([...meta.files.keys()].sort(), ['LICENSE', 'SKILL.md', 'other/README.md', 'scripts/run.py'])
  assert.equal(meta.files.get('scripts/run.py').toString(), 'print("hi")')
  assert.equal(meta.digest.length, 64)
})

test('a single nested SKILL.md is found from the repo root; multiple skills require a subpath', async t => {
  const files = {
    'repo-main/skills/alpha/SKILL.md': skillMarkdown('alpha-skill'),
    'repo-main/skills/alpha/ref.md': 'alpha ref',
    'repo-main/skills/beta/SKILL.md': skillMarkdown('beta-skill'),
    'repo-main/README.md': 'docs',
  }
  const file = await archiveFile(t, files)

  let error
  try {
    await readSkillArchive(file, parseGitHubUrl('https://github.com/acme/repo'))
  } catch (caught) {
    error = caught
  }
  assert.equal(error?.code, 'multiple-skills')
  assert.equal(error?.status, 409)
  assert.deepEqual(error.details.skills, ['skills/alpha', 'skills/beta'])

  const meta = await readSkillArchive(file, parseGitHubUrl('https://github.com/acme/repo/tree/main/skills/alpha'))
  assert.equal(meta.name, 'alpha-skill')
  assert.equal(meta.skillPath, 'skills/alpha')
  assert.deepEqual([...meta.files.keys()].sort(), ['SKILL.md', 'ref.md'])

  const fromBlob = await readSkillArchive(file, parseGitHubUrl('https://github.com/acme/repo/blob/main/skills/beta/SKILL.md'))
  assert.equal(fromBlob.name, 'beta-skill')
})

test('a repository with exactly one nested SKILL.md works from a repo-root link', async t => {
  const file = await archiveFile(t, {
    'repo-main/docs/skills/only/SKILL.md': skillMarkdown('only-skill'),
    'repo-main/docs/skills/only/notes.txt': 'notes',
    'repo-main/README.md': 'docs',
  })
  const meta = await readSkillArchive(file, parseGitHubUrl('https://github.com/acme/repo'))
  assert.equal(meta.name, 'only-skill')
  assert.equal(meta.skillPath, 'docs/skills/only')
  assert.deepEqual([...meta.files.keys()].sort(), ['SKILL.md', 'notes.txt'])
})

test('missing SKILL.md and invalid selected SKILL.md produce useful errors', async t => {
  const file = await archiveFile(t, { 'repo-main/README.md': 'nothing here' })
  await assert.rejects(
    readSkillArchive(file, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'skill-not-found' && error.status === 404,
  )
  const badFile = await archiveFile(t, {
    'repo-main/Bad_Dir/SKILL.md': skillMarkdown('Bad_Name'),
  })
  await assert.rejects(
    readSkillArchive(badFile, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'invalid-name' && error.status === 400,
  )
})

test('tar traversal and absolute paths are rejected', async t => {
  const dir = await tempDir(t)
  const traversal = path.join(dir, 'traversal.tar.gz')
  await writeFile(traversal, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    { entryPath: '../evil.txt', content: 'evil' },
  ]))
  await assert.rejects(
    readSkillArchive(traversal, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'unsafe-archive' && error.status === 400,
  )

  const absolute = path.join(dir, 'absolute.tar.gz')
  await writeFile(absolute, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    { entryPath: '/tmp/evil.txt', content: 'evil' },
  ]))
  await assert.rejects(
    readSkillArchive(absolute, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'unsafe-archive' && error.status === 400,
  )

  const windows = path.join(dir, 'windows.tar.gz')
  await writeFile(windows, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    { entryPath: 'repo-main\\..\\evil.txt', content: 'evil' },
  ]))
  await assert.rejects(
    readSkillArchive(windows, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'unsafe-archive' && error.status === 400,
  )
})

test('symlinks, hardlinks and special files are rejected', async t => {
  const dir = await tempDir(t)
  for (const [label, entry] of [
    ['symlink', { entryPath: 'repo-main/link', type: '2', linkpath: '/etc/passwd' }],
    ['hardlink', { entryPath: 'repo-main/link', type: '1', linkpath: 'repo-main/SKILL.md' }],
    ['fifo', { entryPath: 'repo-main/pipe', type: '6' }],
  ]) {
    const file = path.join(dir, `${label}.tar.gz`)
    await writeFile(file, rawTarGz([
      { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
      entry,
    ]))
    await assert.rejects(
      readSkillArchive(file, parseGitHubUrl('https://github.com/acme/repo')),
      error => error instanceof SchSkillsError && error.code === 'unsafe-archive' && error.status === 400,
      label,
    )
  }
})

test('duplicate entries and file/directory collisions are rejected', async t => {
  const dir = await tempDir(t)
  const duplicate = path.join(dir, 'duplicate.tar.gz')
  await writeFile(duplicate, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('other') },
  ]))
  await assert.rejects(
    readSkillArchive(duplicate, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'unsafe-archive',
  )

  const collision = path.join(dir, 'collision.tar.gz')
  await writeFile(collision, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    { entryPath: 'repo-main/thing', content: 'file' },
    { entryPath: 'repo-main/thing/child', content: 'child' },
  ]))
  await assert.rejects(
    readSkillArchive(collision, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'unsafe-archive',
  )

  const caseCollision = path.join(dir, 'case-collision.tar.gz')
  await writeFile(caseCollision, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    { entryPath: 'repo-main/Notes.txt', content: 'upper' },
    { entryPath: 'repo-main/notes.txt', content: 'lower' },
  ]))
  await assert.rejects(
    readSkillArchive(caseCollision, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'unsafe-archive',
  )
})

test('file count, per-file size and total size limits are enforced', async t => {
  const dir = await tempDir(t)

  const many = path.join(dir, 'many.tar.gz')
  await writeFile(many, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    ...Array.from({ length: 200 }, (_, index) => ({ entryPath: `repo-main/f${index}.txt`, content: 'x' })),
  ]))
  await assert.rejects(
    readSkillArchive(many, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'archive-too-large' && error.status === 413 && error.details.kind === 'file-count',
  )

  const oneBig = path.join(dir, 'one-big.tar.gz')
  await writeFile(oneBig, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    { entryPath: 'repo-main/big.bin', content: Buffer.alloc(MAX_FILE_BYTES + 1, 0x61) },
  ]))
  await assert.rejects(
    readSkillArchive(oneBig, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'archive-too-large' && error.status === 413
      && error.details.kind === 'file-size' && error.details.limit === MAX_FILE_BYTES,
  )

  const totalBig = path.join(dir, 'total-big.tar.gz')
  const twoMb = Buffer.alloc(MAX_FILE_BYTES, 0x62)
  await writeFile(totalBig, rawTarGz([
    { entryPath: 'repo-main/SKILL.md', content: skillMarkdown('safe') },
    ...Array.from({ length: 5 }, (_, index) => ({ entryPath: `repo-main/chunk${index}.bin`, content: twoMb })),
  ]))
  await assert.rejects(
    readSkillArchive(totalBig, parseGitHubUrl('https://github.com/acme/repo')),
    error => error instanceof SchSkillsError && error.code === 'archive-too-large' && error.status === 413
      && error.details.limit === MAX_TOTAL_BYTES,
  )
})

// -------------------------------------------------------------------- fetching

test('fetchBytes honors timeout and byte limits with injected fetch', async () => {
  const fast = await fetchBytes('https://example.test/small', {
    fetchImpl: async () => new Response('hello'),
    timeoutMs: 1000,
    maxBytes: 10,
  })
  assert.equal(fast.toString(), 'hello')

  await assert.rejects(
    fetchBytes('https://example.test/large', {
      fetchImpl: async () => new Response('x'.repeat(20)),
      timeoutMs: 1000,
      maxBytes: 10,
    }),
    error => error instanceof SchSkillsError && error.code === 'upstream-too-large' && error.status === 413,
  )

  await assert.rejects(
    fetchBytes('https://example.test/slow', {
      fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true })
      }),
      timeoutMs: 20,
      maxBytes: 10,
    }),
    error => error instanceof SchSkillsError && error.code === 'upstream-timeout' && error.status === 502,
  )

  await assert.rejects(
    fetchBytes('https://example.test/404', {
      fetchImpl: async () => new Response('not found', { status: 404 }),
      timeoutMs: 1000,
      maxBytes: 100,
    }),
    error => error instanceof SchSkillsError && error.code === 'upstream-failed' && error.status === 502,
  )
})

test('downloadSkillArchive requests codeload and returns the downloaded bytes', async t => {
  const seen = []
  const buffer = await archiveFrom({ 'repo-main/SKILL.md': skillMarkdown('download-skill') })
  const result = await downloadSkillArchive(parseGitHubUrl('https://github.com/acme/repo/tree/main'), {
    fetchImpl: async (url, init) => {
      seen.push([url, init.headers['user-agent']])
      return new Response(buffer, { status: 200 })
    },
  })
  assert.equal(seen[0][0], 'https://codeload.github.com/acme/repo/tar.gz/main')
  assert.match(seen[0][1], /^sch-skills\//)
  assert.ok(result.buffer.equals(buffer))
})
