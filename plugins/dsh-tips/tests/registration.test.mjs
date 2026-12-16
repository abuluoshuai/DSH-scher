import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = await readFile(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')

/** Load `client.js` in a VM and build the plugin with a fake React. */
function loadPlugin() {
  let loaded = null
  const window = { __ModuleLoader__: { load(spec) { loaded = spec } } }
  const context = { window, console, URL, URLSearchParams, document: undefined }
  vm.runInNewContext(source, context, { filename: 'client.js' })
  assert.ok(loaded !== null, 'module loader registration')

  const createElementCalls = []
  const fakeReact = {
    createElement(type, props, ...children) {
      createElementCalls.push({ type, props, children })
      return { type, props, children }
    },
    useRef() { return { current: null } },
    useEffect() {},
  }
  const plugin = loaded.factory(id => {
    assert.equal(id, 'react')
    return fakeReact
  })
  return { plugin, createElementCalls }
}

/**
 * A minimal stand-in for the client Cordis context:
 * - `slots.inject(key, cb)` runs `cb` immediately (as if the slot were already
 *   declared) and its disposer tears down the disposer `cb` returned;
 * - `slots.register(options, component)` records the registration and returns
 *   a disposer;
 * - `ctx.inject(['betterSidebar'], cb)` runs `cb` only when the fake service is
 *   installed, mirroring Cordis' optional dependency wait;
 * - `scope.effect(fn)` runs `fn` now and owns its returned disposer.
 */
function createFakeCtx({ betterSidebar } = {}) {
  const state = {
    registers: [],
    slotInjections: [],
    effects: [],
    injections: [],
  }

  function runEffect(fn, label) {
    const entry = { label, dispose: null, disposed: false }
    state.effects.push(entry)
    const result = fn()
    entry.dispose = typeof result === 'function' ? result : null
    return () => {
      if (entry.disposed) return
      entry.disposed = true
      if (entry.dispose !== null) entry.dispose()
    }
  }

  const ctx = {
    slots: {
      inject(key, callback) {
        const record = { key, returned: undefined, disposed: false }
        state.slotInjections.push(record)
        record.returned = callback()
        return () => {
          if (record.disposed) return
          record.disposed = true
          if (typeof record.returned === 'function') record.returned()
        }
      },
      register(options, component) {
        const record = { options, component, disposed: false }
        state.registers.push(record)
        return () => { record.disposed = true }
      },
    },
    effect(fn, label) {
      return runEffect(fn, label)
    },
    inject(names, callback) {
      const record = { names: Array.from(names), called: false }
      state.injections.push(record)
      if (betterSidebar !== undefined && record.names.every(name => name === 'betterSidebar')) {
        record.called = true
        callback({
          betterSidebar,
          effect: runEffect,
          slots: ctx.slots,
          inject: ctx.inject,
        })
      }
      return () => {}
    },
  }

  /** Simulate the plugin fiber unloading: slot injections first, then effects. */
  function dispose() {
    for (const record of state.slotInjections) {
      if (record.disposed) continue
      record.disposed = true
      if (typeof record.returned === 'function') record.returned()
    }
    for (const entry of state.effects) {
      if (entry.disposed) continue
      entry.disposed = true
      if (entry.dispose !== null) entry.dispose()
    }
  }

  return { ctx, state, dispose }
}

test('apply registers the left-nav entry and the main panel through slots.inject', () => {
  const { plugin, createElementCalls } = loadPlugin()
  const { ctx, state } = createFakeCtx()
  plugin.apply(ctx)

  assert.deepEqual(state.slotInjections.map(record => record.key), ['sidebar.panellist', 'main'])

  const nav = state.registers.find(record => record.options.name === 'sidebar.panellist')
  assert.ok(nav, 'sidebar.panellist registration')
  assert.equal(nav.options.id, 'dsh-tips')
  assert.equal(nav.options.order, 87)
  assert.equal(typeof nav.options.label, 'function')
  assert.equal(nav.options.label(), '便笺')
  assert.equal(nav.component, plugin.__tips.TipsIcon)

  const main = state.registers.find(record => record.options.name === 'main')
  assert.ok(main, 'main registration')
  assert.equal(main.options.key, 'dsh-tips')
  assert.equal(main.component, plugin.__tips.MainView)

  // The sidebar hands the nav component its { size, active } owner share; the
  // icon draws the note glyph through React.createElement.
  createElementCalls.length = 0
  const glyph = nav.component({ size: 18, active: true })
  assert.equal(glyph.type, 'svg')
  assert.equal(glyph.props.width, 18)
  assert.equal(glyph.props.height, 18)
  assert.equal(glyph.children.length, 2)
  assert.equal(glyph.children[0].type, 'path')
  assert.equal(glyph.children[1].type, 'path')
  assert.equal(glyph.props.style.color, 'var(--dsw-alias-brand-primary, currentColor)')
  assert.equal(nav.component({ size: 14 }).props.style, undefined)
  assert.ok(createElementCalls.some(call => call.type === 'svg'))
})

test('better-sidebar absent: apply does not throw and the main panel still registers', () => {
  const { plugin } = loadPlugin()
  const { ctx, state } = createFakeCtx()

  assert.doesNotThrow(() => plugin.apply(ctx))
  assert.deepEqual(state.injections.map(record => record.names), [['betterSidebar']])
  assert.equal(state.injections[0].called, false)
  assert.equal(state.effects.length, 0)
  assert.ok(state.registers.some(record => record.options.name === 'main'))
  assert.ok(state.registers.some(record => record.options.name === 'sidebar.panellist'))
})

test('better-sidebar installed: registers the 便笺 tab for the right sidebar and the bottom workbench', () => {
  const { plugin, createElementCalls } = loadPlugin()
  const registerTabCalls = []
  let registerTabDisposer = null
  const betterSidebar = {
    registerTab(descriptor) {
      const call = { descriptor, disposed: false }
      registerTabCalls.push(call)
      registerTabDisposer = () => { call.disposed = true }
      return registerTabDisposer
    },
  }
  const { ctx, state, dispose } = createFakeCtx({ betterSidebar })
  plugin.apply(ctx)

  assert.equal(state.injections[0].called, true)
  assert.equal(registerTabCalls.length, 1)
  const { descriptor } = registerTabCalls[0]

  assert.equal(descriptor.id, 'dsh-tips:tips')
  assert.equal(descriptor.title, '便笺')
  assert.equal(descriptor.description, '便笺墙：随手记下，点开看 Markdown 详情')
  assert.equal(descriptor.order, 41)
  assert.equal(descriptor.single, true)
  assert.equal(descriptor.component, plugin.__tips.TabView)
  // Without `bottomOnly` the type is offered in both the right sidebar and the
  // bottom workbench's + menu.
  assert.equal('bottomOnly' in descriptor, false)
  assert.equal(descriptor.bottomOnly, undefined)

  assert.equal(typeof descriptor.icon, 'function')
  createElementCalls.length = 0
  const icon = descriptor.icon(14)
  assert.equal(icon.type, plugin.__tips.TipsIcon)
  assert.equal(icon.props.size, 14)
  assert.equal(Object.keys(icon.props).length, 1)
  assert.equal(createElementCalls[0].type, plugin.__tips.TipsIcon)
  assert.equal(createElementCalls[0].props.size, 14)

  // The effect owns registerTab's returned disposer, so unloading the plugin
  // disposes the tab registration.
  const tabEffect = state.effects.find(entry => entry.label === 'dsh-tips: better-sidebar tab')
  assert.ok(tabEffect, 'better-sidebar effect label')
  assert.equal(tabEffect.dispose, registerTabDisposer)
  assert.equal(registerTabCalls[0].disposed, false)
  dispose()
  assert.equal(registerTabCalls[0].disposed, true)
})

test('better-sidebar service without registerTab is tolerated', () => {
  const { plugin } = loadPlugin()
  const { ctx, state } = createFakeCtx({ betterSidebar: {} })

  assert.doesNotThrow(() => plugin.apply(ctx))
  assert.equal(state.injections[0].called, true)
  assert.equal(state.effects.length, 0)
  assert.ok(state.registers.some(record => record.options.name === 'main'))
})

test('slot registrations are disposed through the slots.inject controllers', () => {
  const { plugin } = loadPlugin()
  const { ctx, state, dispose } = createFakeCtx()
  plugin.apply(ctx)

  assert.equal(state.registers.length, 2)
  assert.ok(state.registers.every(record => record.disposed === false))
  dispose()
  assert.ok(state.registers.every(record => record.disposed === true))
  assert.ok(state.slotInjections.every(record => record.disposed === true))
})
