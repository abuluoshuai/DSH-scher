import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const SCRIPT = path.join(ROOT, 'scripts', 'install-progress.mjs')

function run(args, options = {}) {
  return execFileSync(process.execPath, [SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    ...options,
  })
}

function runFail(args) {
  try {
    run(args)
  } catch (error) {
    return {
      status: error.status,
      stdout: String(error.stdout ?? ''),
      stderr: String(error.stderr ?? ''),
    }
  }
  assert.fail(`expected failure: ${args.join(' ')}`)
}

function tempState(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dsh-scher-progress-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return path.join(dir, 'progress.json')
}

test('begin → prepared → next → finish emits a progress bar and one message per module', t => {
  const state = tempState(t)
  const begin = run(['begin', '--modules', 'dsh-tips,sch-skills', '--state', state])
  assert.match(begin, /DSH-Scher 开始安装/)
  assert.match(begin, /共 3 步/)
  assert.match(begin, /进度 \[░░░░░░░░░░\] 0\/3/)
  assert.match(begin, /1–3 分钟可能没有新输出/)
  assert.match(begin, /便笺（dsh-tips）/)
  assert.match(begin, /技能（sch-skills）/)

  assert.match(runFail(['next', '--state', state]).stderr, /prepared/)
  assert.equal(runFail(['next', '--state', state]).status, 1)

  const prepared = run(['prepared', '--state', state])
  assert.match(prepared, /进度 \[███░░░░░░░\] 1\/3/)
  assert.match(prepared, /仓库与依赖已安装/)
  assert.match(prepared, /2 个模块准备就绪/)

  const first = run(['next', '--state', state])
  assert.match(first, /进度 \[███████░░░\] 2\/3/)
  assert.match(first, /✅ 便笺（dsh-tips）已安装并启用/)

  const second = run(['next', '--module', 'sch-skills', '--state', state])
  assert.match(second, /进度 \[██████████\] 3\/3/)
  assert.match(second, /✅ 技能（sch-skills）已安装并启用/)

  assert.equal(runFail(['next', '--state', state]).status, 1)
  const final = run(['finish', '--state', state])
  assert.match(final, /进度 \[██████████\] 3\/3/)
  assert.match(final, /DSH-Scher 安装完成：已安装并启用 2\/2 个模块/)
  assert.match(final, /已安装：便笺（dsh-tips）、技能（sch-skills）/)

  const saved = JSON.parse(readFileSync(state, 'utf8'))
  assert.equal(saved.version, 1)
  assert.equal(saved.prepared, true)
  assert.deepEqual(saved.selected, ['dsh-tips', 'sch-skills'])
  assert.deepEqual(saved.done, ['dsh-tips', 'sch-skills'])
})

test('defaults preset selects defaultSelected modules and records skipped ones', t => {
  const state = tempState(t)
  const begin = run(['begin', '--modules', 'defaults', '--state', state])
  assert.match(begin, /共 13 步（1 步依赖准备 \+ 12 个模块）/)
  assert.match(begin, /未选择：/)
  const saved = JSON.parse(readFileSync(state, 'utf8'))
  assert.equal(saved.selected.length, 12)
  assert.equal(saved.selected.includes('im'), false)
  assert.equal(saved.selected.includes('feishu-notify'), false)
  assert.equal(saved.selected.includes('comfyui'), false)
  assert.equal(saved.selected.includes('sch-skills'), true)
})

test('status and finish guard pending modules', t => {
  const state = tempState(t)
  run(['begin', '--modules', 'dsh-tips,sch-skills', '--state', state])
  assert.match(run(['status', '--state', state]), /0\/3/)
  const prepared = run(['prepared', '--state', state])
  assert.match(prepared, /1\/3/)
  assert.match(run(['status', '--state', state]), /待启用：便笺（dsh-tips）、技能（sch-skills）/)
  const pending = runFail(['finish', '--state', state])
  assert.equal(pending.status, 1)
  assert.match(pending.stderr, /还有 2 个已选模块未完成/)
})

test('invalid module ids, missing begin selection, unknown commands and missing state fail clearly', t => {
  const state = tempState(t)
  let failed = runFail(['begin', '--modules', 'dsh-tips,nope', '--state', state])
  assert.equal(failed.status, 1)
  assert.match(failed.stderr, /未知模块 id：nope/)
  failed = runFail(['begin', '--state', state])
  assert.equal(failed.status, 1)
  assert.match(failed.stderr, /--modules/)
  failed = runFail(['status', '--state', state])
  assert.equal(failed.status, 1)
  assert.match(failed.stderr, /还没有安装进度/)
  failed = runFail(['what', '--state', state])
  assert.equal(failed.status, 1)
  assert.match(failed.stderr, /未知命令/)
  failed = runFail(['prepared', '--state', path.join(path.dirname(state), 'missing.json')])
  assert.equal(failed.status, 1)
  assert.match(failed.stderr, /还没有安装进度/)
})

test('--json and begin --modules none work', t => {
  const state = tempState(t)
  const none = JSON.parse(run(['begin', '--modules', 'none', '--state', state, '--json']))
  assert.match(none.message, /共 1 步（1 步依赖准备 \+ 0 个模块）/)
  assert.deepEqual(none.state.selected, [])
  const prepared = JSON.parse(run(['prepared', '--state', state, '--json']))
  assert.match(prepared.message, /进度 \[██████████\] 1\/1/)
  assert.match(prepared.message, /本次只准备仓库与依赖/)
  assert.match(run(['finish', '--state', state]), /0\/0 个模块/)
})

test('embedded module snapshot stays in sync with modules.json and works for a standalone script', t => {
  const modules = JSON.parse(readFileSync(path.join(ROOT, 'modules.json'), 'utf8')).modules
  const source = readFileSync(SCRIPT, 'utf8')
  for (const module of modules) {
    const line = `id: '${module.id}', row: '${module.row}', defaultSelected: ${module.defaultSelected !== false}, title: { zh: '${module.title.zh}' } }`
    assert.ok(source.includes(line), `standalone snapshot is out of sync for ${module.id}`)
  }
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dsh-scher-progress-standalone-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const standalone = path.join(dir, 'install-progress.mjs')
  copyFileSync(SCRIPT, standalone)
  const state = path.join(dir, 'progress.json')
  const out = execFileSync(process.execPath, [standalone, 'begin', '--modules', 'defaults', '--state', state], {
    cwd: dir,
    encoding: 'utf8',
  })
  assert.match(out, /共 13 步（1 步依赖准备 \+ 12 个模块）/)
  const saved = JSON.parse(readFileSync(state, 'utf8'))
  assert.deepEqual(saved.selected, modules.filter(module => module.defaultSelected !== false).map(module => module.id))
  assert.ok(saved.selected.includes('dsh-tips'))
})
