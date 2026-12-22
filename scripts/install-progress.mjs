#!/usr/bin/env node
/**
 * DSH-Scher 安装进度助手（给代装的 Agent 用）。
 *
 * Agent 在安装/升级 DSH-Scher 时按 INSTALL.md 调用本脚本，把输出的短消息
 * 逐条发到对话里：先一条「开始」说明（含进度条与长耗时提示），依赖装好后
 * 一条「仓库与依赖已安装」，之后每启用一个模块一条「已安装并启用」，最后
 * 一条「安装完成」。这样用户不会在安装过程中一直等不到声音。
 *
 * 用法：
 *   node scripts/install-progress.mjs begin --modules defaults
 *   node scripts/install-progress.mjs prepared
 *   node scripts/install-progress.mjs next --module dsh-tips
 *   node scripts/install-progress.mjs finish
 *   node scripts/install-progress.mjs status
 *
 * 所有命令都接受 `--state <文件>`（默认按 DSH_PROFILE 放在系统临时目录），
 * `begin` 的 `--modules` 接受逗号分隔的模块 id、`all`、`none`、`defaults`。
 * 只读写进度状态文件并打印消息；不调用 plugin_manager，也不修改 profile。
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const CATALOG_PATH = path.join(ROOT, 'modules.json')
const BAR_WIDTH = 10

// Snapshot used only when this single script is run outside the repository
// (the pre-install bootstrap). Keep it in sync with modules.json; the test
// suite compares it with the actual catalog.
const FALLBACK_MODULES = [
  { id: 'color-style', row: 'color-style', defaultSelected: true, title: { zh: '配色方案 + 完成时闪烁任务栏' } },
  { id: 'glass-theme', row: 'glass-theme', defaultSelected: true, title: { zh: '毛玻璃主题' } },
  { id: 'ws-recency', row: 'ws-recency', defaultSelected: true, title: { zh: '工作区最近顺序侧栏' } },
  { id: 'terminal-keys', row: 'terminal-keys', defaultSelected: true, title: { zh: '终端快捷键优先' } },
  { id: 'better-sidebar', row: 'better-sidebar', defaultSelected: true, title: { zh: '右侧栏' } },
  { id: 'remote', row: 'dsh-remote', defaultSelected: true, title: { zh: '远程工作区' } },
  { id: 'countdown', row: 'dsh-offwork-countdown', defaultSelected: true, title: { zh: '下班倒计时' } },
  { id: 'system-monitor', row: 'system-monitor', defaultSelected: true, title: { zh: '系统监控' } },
  { id: 'pet', row: 'dsh-pet', defaultSelected: true, title: { zh: '桌面宠物（大肥鱼）' } },
  { id: 'global-todo', row: 'global-todo', defaultSelected: true, title: { zh: '全局待办' } },
  { id: 'dsh-tips', row: 'dsh-tips', defaultSelected: true, title: { zh: '便笺' } },
  { id: 'sch-skills', row: 'sch-skills', defaultSelected: true, title: { zh: '技能' } },
  { id: 'im', row: 'xmanrui-dsh-im', defaultSelected: false, title: { zh: 'IM 机器人' } },
  { id: 'feishu-notify', row: 'feishu-notify', defaultSelected: false, title: { zh: '飞书完成推送' } },
  { id: 'comfyui', row: 'comfyui-workspace', defaultSelected: false, title: { zh: 'ComfyUI 简易工作台' } },
]

function fail(message) {
  const error = new Error(message)
  error.userMessage = message
  throw error
}

function parseArgs(argv) {
  const args = [...argv]
  const command = args.shift()
  const options = {}
  while (args.length > 0) {
    const flag = args.shift()
    if (!flag.startsWith('--')) fail(`多余的参数：${flag}`)
    const key = flag.slice(2)
    if (key === 'json') {
      options[key] = true
      continue
    }
    if (key !== 'state' && key !== 'modules' && key !== 'module') fail(`未知选项：${flag}`)
    if (args.length === 0 || args[0].startsWith('--')) fail(`${flag} 缺少值`)
    options[key] = args.shift()
  }
  return { command, options }
}

function loadModules() {
  let parsed
  try {
    parsed = JSON.parse(readFileSync(CATALOG_PATH, 'utf8'))
  } catch (error) {
    // A pre-install agent often has no checkout: it can download only this
    // script to a temp directory. Use the embedded module snapshot then; the
    // test suite keeps it in sync with modules.json. Also lose no time on a
    // network round trip while the user is waiting for install progress.
    if (error?.code === 'ENOENT') {
      parsed = { modules: FALLBACK_MODULES }
    } else {
      fail(`无法读取 modules.json：${error.message}`)
    }
  }
  if (!Array.isArray(parsed?.modules) || parsed.modules.length === 0) fail('modules.json 没有 modules 数组')
  for (const module of parsed.modules) {
    if (typeof module?.id !== 'string' || module.id === '') fail('modules.json 中有缺少 id 的模块')
    if (typeof module.row !== 'string' || module.row === '') fail(`模块 ${module.id} 缺少 row`)
  }
  return parsed.modules
}

function labelOf(module) {
  const title = module.title
  if (title !== null && typeof title === 'object') {
    if (typeof title.zh === 'string' && title.zh.trim() !== '') return `${title.zh.trim()}（${module.id}）`
    if (typeof title.en === 'string' && title.en.trim() !== '') return `${title.en.trim()}（${module.id}）`
  }
  return module.id
}

function selectionOf(modules, spec) {
  if (typeof spec !== 'string' || spec.trim() === '') fail('begin 需要 --modules <ids|all|none|defaults>')
  const value = spec.trim()
  if (value === 'all') return [...modules]
  if (value === 'none') return []
  if (value === 'defaults') return modules.filter(module => module.defaultSelected !== false)
  const wanted = [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))]
  const known = new Set(modules.map(module => module.id))
  const unknown = wanted.filter(id => !known.has(id))
  if (unknown.length > 0) fail(`未知模块 id：${unknown.join(', ')}（见 modules.json）`)
  if (wanted.length === 0) fail('--modules 没有给出任何模块 id')
  return modules.filter(module => wanted.includes(module.id))
}

function defaultStatePath() {
  const profile = String(process.env.DSH_PROFILE || 'desktop').replace(/[^a-zA-Z0-9._-]/g, '_') || 'desktop'
  return path.join(os.tmpdir(), `dsh-scher-install-progress-${profile}.json`)
}

function resolveStatePath(options) {
  const value = typeof options.state === 'string' && options.state !== '' ? options.state : defaultStatePath()
  return path.resolve(value)
}

function targetLabel(module) {
  return labelOf(module)
}

/** Keep one progress message short even when 14 modules are involved. */
function listText(modules, max = 6) {
  const labels = modules.map(targetLabel)
  if (labels.length <= max) return labels.join('、')
  return `${labels.slice(0, max).join('、')} 等 ${labels.length} 个`
}

function renderBar(done, total, width = BAR_WIDTH) {
  const safeTotal = total > 0 ? total : 1
  const filled = Math.max(0, Math.min(width, Math.round((done / safeTotal) * width)))
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`
}

function progressLine(done, total) {
  return `进度 [${renderBar(done, total)}] ${done}/${total}`
}

function writeState(statePath, state) {
  mkdirSync(path.dirname(statePath), { recursive: true })
  writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

function readState(statePath) {
  if (!existsSync(statePath)) fail(`还没有安装进度（${statePath}）；先执行 begin --modules <已选模块>`)
  let state
  try {
    state = JSON.parse(readFileSync(statePath, 'utf8'))
  } catch (error) {
    fail(`进度状态文件不是合法 JSON：${statePath}（${error.message}）`)
  }
  if (state?.version !== 1 || !Array.isArray(state.selected) || !Array.isArray(state.done) || typeof state.prepared !== 'boolean') {
    fail(`进度状态文件无效：${statePath}`)
  }
  return state
}

function moduleMap(modules) {
  return new Map(modules.map(module => [module.id, module]))
}

function checkState(state, modules) {
  const map = moduleMap(modules)
  for (const id of [...state.selected, ...state.done]) {
    if (!map.has(id)) fail(`进度状态里有未知模块 id：${id}`)
  }
  if (new Set(state.selected).size !== state.selected.length) fail('进度状态里 selected 有重复模块')
  if (state.done.some(id => !state.selected.includes(id))) fail('进度状态里 done 含有未选择的模块')
  if (new Set(state.done).size !== state.done.length) fail('进度状态里 done 有重复模块')
  return map
}

function begin(modules, options, statePath) {
  const selected = selectionOf(modules, options.modules)
  const skipped = modules.filter(module => !selected.some(item => item.id === module.id))
  const total = 1 + selected.length
  const state = {
    version: 1,
    startedAt: new Date().toISOString(),
    prepared: false,
    selected: selected.map(module => module.id),
    done: [],
  }
  writeState(statePath, state)
  const lines = [
    `🚀 DSH-Scher 开始安装 · 共 ${total} 步（1 步依赖准备 + ${selected.length} 个模块）`,
    progressLine(0, total),
    '当前：拉取 GitHub 仓库并安装依赖，约 1–3 分钟可能没有新输出，不是卡住；若 DSH 弹出构建审批，我会先来问你。',
  ]
  if (selected.length > 0) lines.push(`将安装：${listText(selected)}`)
  else lines.push('本次没有选中任何模块（只准备仓库与依赖）。')
  if (skipped.length > 0) lines.push(`未选择：${listText(skipped)}`)
  return { lines, state }
}

function prepared(modules, options, statePath) {
  const state = readState(statePath)
  checkState(state, modules)
  if (!state.prepared) {
    state.prepared = true
    writeState(statePath, state)
  }
  const selected = state.selected.map(id => modules.find(module => module.id === id))
  const total = 1 + selected.length
  const done = 1 + state.done.length
  const lines = [
    progressLine(done, total),
    `✅ DSH-Scher 仓库与依赖已安装（${selected.length} 个模块准备就绪）`,
  ]
  if (selected.length > 0 && state.done.length < selected.length) {
    lines.push('接下来逐个启用模块；每装好一个我会发一条进度。')
  } else if (selected.length === 0) {
    lines.push('本次只准备仓库与依赖，没有要启用的模块；可以直接执行 finish。')
  }
  return { lines, state }
}

function next(modules, options, statePath) {
  const state = readState(statePath)
  checkState(state, modules)
  if (!state.prepared) fail('仓库与依赖还没完成（先执行 prepared）')
  const map = moduleMap(modules)
  const pending = state.selected.filter(id => !state.done.includes(id))
  if (pending.length === 0) fail('已选模块都已完成播报；请执行 finish')
  let wanted = typeof options.module === 'string' ? options.module.trim() : ''
  if (wanted === '') {
    wanted = pending[0]
  } else if (!state.selected.includes(wanted)) {
    fail(`模块 ${wanted} 不在本次已选列表中（已选：${state.selected.join(', ')}）`)
  } else if (state.done.includes(wanted)) {
    fail(`模块 ${wanted} 已经播报过完成；不能重复 next`)
  }
  state.done.push(wanted)
  writeState(statePath, state)
  const total = 1 + state.selected.length
  const lines = [
    progressLine(1 + state.done.length, total),
    `✅ ${targetLabel(map.get(wanted))}已安装并启用`,
  ]
  return { lines, state }
}

function finish(modules, options, statePath) {
  const state = readState(statePath)
  checkState(state, modules)
  if (!state.prepared) fail('仓库与依赖还没完成（先执行 prepared）')
  const pending = state.selected.filter(id => !state.done.includes(id))
  if (pending.length > 0) fail(`还有 ${pending.length} 个已选模块未完成：${pending.join(', ')}（全部完成后再 finish）`)
  const map = moduleMap(modules)
  const skipped = modules.filter(module => !state.selected.includes(module.id))
  const total = 1 + state.selected.length
  const lines = [
    progressLine(total, total),
    `🎉 DSH-Scher 安装完成：已安装并启用 ${state.done.length}/${state.selected.length} 个模块`,
  ]
  if (state.selected.length > 0) lines.push(`已安装：${listText(state.selected.map(id => map.get(id)))}`)
  if (skipped.length > 0) lines.push(`未选择：${listText(skipped)}`)
  lines.push('如页面没有出现新模块或模块报旧路径错误，请完全退出并重新打开 DSH 后再复核。')
  return { lines, state }
}

function status(modules, options, statePath) {
  const state = readState(statePath)
  checkState(state, modules)
  const total = 1 + state.selected.length
  const done = Number(state.prepared) + state.done.length
  const pending = state.selected.filter(id => !state.done.includes(id))
  const lines = [progressLine(done, total)]
  if (!state.prepared) lines.push('当前：等待仓库与依赖安装完成。')
  else if (pending.length > 0) lines.push(`待启用：${pending.map(id => targetLabel(moduleMap(modules).get(id))).join('、')}`)
  else lines.push('所有已选模块均已完成播报；执行 finish 输出收尾消息。')
  return { lines, state }
}

function main() {
  const { command, options } = parseArgs(process.argv.slice(2))
  const modules = loadModules()
  const statePath = resolveStatePath(options)
  let result
  switch (command) {
    case 'begin':
      result = begin(modules, options, statePath)
      break
    case 'prepared':
      result = prepared(modules, options, statePath)
      break
    case 'next':
      result = next(modules, options, statePath)
      break
    case 'finish':
      result = finish(modules, options, statePath)
      break
    case 'status':
      result = status(modules, options, statePath)
      break
    default:
      fail(`未知命令：${String(command ?? '')}。可用：begin | prepared | next | finish | status`)
  }
  if (options.json === true) {
    process.stdout.write(`${JSON.stringify({ message: result.lines.join('\n'), state: result.state }, null, 2)}\n`)
  } else {
    process.stdout.write(`${result.lines.join('\n')}\n`)
  }
}

try {
  main()
} catch (error) {
  process.stderr.write(`install-progress: ${error.userMessage ?? error.message ?? String(error)}\n`)
  process.exitCode = 1
}
