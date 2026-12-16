import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createTipsStore, notesFilePath, TipsError } from '../lib/store.js'

async function fileFor(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-store-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return path.join(dir, 'notes.json')
}

test('empty file is an empty wall and create/list/update/delete persist', async t => {
  const filePath = await fileFor(t)
  let now = 1000
  let seq = 0
  const store = createTipsStore({ filePath, clock: () => now++, id: () => `id-${++seq}` })

  assert.deepEqual(await store.list(), [])

  const first = await store.create({ title: ' 第一张 ', body: 'hello\r\nworld', color: 'mint' })
  assert.deepEqual(first, {
    id: 'id-1', title: '第一张', body: 'hello\nworld', color: 'mint', createdAt: 1000, updatedAt: 1000,
  })
  const second = await store.create({ title: '', color: 'amber' })
  assert.equal(second.title, '无标题便笺')
  assert.equal(second.body, '')
  assert.deepEqual((await store.list()).map(note => note.id), ['id-2', 'id-1'])

  // Updating makes the note the most recent one and keeps createdAt.
  now = 2000
  const updated = await store.update('id-1', { title: '改过的标题', color: 'sky' })
  assert.equal(updated.title, '改过的标题')
  assert.equal(updated.color, 'sky')
  assert.equal(updated.createdAt, 1000)
  assert.equal(updated.updatedAt, 2000)
  assert.deepEqual((await store.list()).map(note => note.id), ['id-1', 'id-2'])

  assert.equal(await store.remove('id-2'), true)
  assert.equal(await store.remove('id-2'), false)
  assert.deepEqual((await store.list()).map(note => note.id), ['id-1'])

  const onDisk = JSON.parse(await readFile(filePath, 'utf8'))
  assert.equal(onDisk.version, 1)
  assert.deepEqual(onDisk.notes.map(note => note.id), ['id-1'])

  // A new store sees the same wall.
  const reopened = createTipsStore({ filePath })
  assert.deepEqual((await reopened.list()).map(note => note.title), ['改过的标题'])
})

test('invalid values are rejected without touching the wall', async t => {
  const filePath = await fileFor(t)
  const store = createTipsStore({ filePath, id: () => 'fixed', clock: () => 42 })
  await assert.rejects(store.create({ title: 123 }), error => error instanceof TipsError && error.code === 'invalid-title')
  await assert.rejects(store.create({ color: 'red' }), error => error instanceof TipsError && error.code === 'invalid-color')
  await assert.rejects(store.create({ body: 'x'.repeat(200_001) }), error => error instanceof TipsError && error.code === 'invalid-body')
  await assert.rejects(store.create({ title: 'x'.repeat(121) }), error => error instanceof TipsError && error.code === 'invalid-title')
  const note = await store.create({ title: 'ok' })
  await assert.rejects(store.update(note.id, { color: 'neon' }), error => error instanceof TipsError && error.code === 'invalid-color')
  assert.equal((await store.list())[0].color, 'indigo')
  await assert.rejects(store.update(note.id, null), error => error instanceof TipsError && error.code === 'invalid-body')
  assert.equal(await store.update('missing', { title: 'x' }), null)
  assert.equal(await store.remove('missing'), false)
})

test('concurrent creates are serialized and all survive', async t => {
  const filePath = await fileFor(t)
  let seq = 0
  const store = createTipsStore({ filePath, id: () => `c-${++seq}`, clock: () => 100 + seq })
  await Promise.all(Array.from({ length: 12 }, (_, index) => store.create({ title: `n-${index}` })))
  const notes = await store.list()
  assert.equal(notes.length, 12)
  assert.equal(new Set(notes.map(note => note.id)).size, 12)
  const onDisk = JSON.parse(await readFile(filePath, 'utf8'))
  assert.equal(onDisk.notes.length, 12)
})

test('a corrupted data file raises a clear error instead of dropping data', async t => {
  const filePath = await fileFor(t)
  await writeFile(filePath, '{ not json', 'utf8')
  const store = createTipsStore({ filePath })
  await assert.rejects(store.list(), error => error instanceof TipsError && error.code === 'corrupt' && error.status === 500)
  await writeFile(filePath, JSON.stringify({ version: 1, notes: [{ id: 'x' }] }), 'utf8')
  const second = createTipsStore({ filePath })
  await assert.rejects(second.list(), error => error instanceof TipsError && error.code === 'corrupt')
})

test('default data path is under the DSH home', () => {
  assert.equal(notesFilePath({ home: 'C:/tmp/home' }), path.resolve('C:/tmp/home', 'dsh-tips', 'notes.json'))
})
