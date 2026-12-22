/* Self-check for dsh-glass-theme: no browser required.
 *
 * The client bundle is loaded against a tiny DOM + React stub. The test covers
 * the material contract (frame-only CSS, no Markdown selectors), the settings
 * registration, preference persistence (localStorage + cookie), clamping, the
 * enable/disable switch, the alpha/blur custom properties and teardown.
 */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const moduleFile = path.join(__dirname, '..', 'client.js');
const source = fs.readFileSync(moduleFile, 'utf8');

function makeStyle() {
  const props = new Map();
  return {
    setProperty(name, value) { props.set(name, String(value)); },
    removeProperty(name) { props.delete(name); },
    getPropertyValue(name) { return props.get(name) || ''; },
  };
}

const elements = new Map();
const attrs = new Map();
const localStorageMap = new Map();
const cookieMap = new Map();

global.window = {
  __ModuleLoader__: {
    load(definition) { window.__glassDefinition = definition; },
  },
  localStorage: {
    getItem(key) { return localStorageMap.has(key) ? localStorageMap.get(key) : null; },
    setItem(key, value) { localStorageMap.set(key, String(value)); },
    removeItem(key) { localStorageMap.delete(key); },
  },
  location: { reload() {} },
};

const documentStub = {
  documentElement: {
    style: makeStyle(),
    setAttribute(name, value) { attrs.set(name, String(value)); },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    removeAttribute(name) { attrs.delete(name); },
  },
  head: {
    appendChild(el) {
      if (el.id) elements.set(el.id, el);
      return el;
    },
  },
  createElement(tag) {
    return {
      tagName: String(tag).toUpperCase(),
      id: '',
      textContent: '',
      remove() { elements.delete(this.id); },
    };
  },
  getElementById(id) { return elements.has(id) ? elements.get(id) : null; },
};
Object.defineProperty(documentStub, 'cookie', {
  get() {
    return [...cookieMap.entries()].map(([k, v]) => k + '=' + v).join('; ');
  },
  set(value) {
    const pair = String(value).split(';')[0];
    const index = pair.indexOf('=');
    if (index < 0) return;
    const key = pair.slice(0, index).trim();
    const val = pair.slice(index + 1).trim();
    if (/Max-Age=0/i.test(String(value)) || val === '') cookieMap.delete(key);
    else cookieMap.set(key, val);
  },
});
global.document = documentStub;

const ReactStub = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children: children.flat() } };
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}];
  },
  useEffect() {},
};

global.require = undefined;

require(moduleFile);

const definition = window.__glassDefinition;
assert.ok(definition, 'the module registers with __ModuleLoader__');
assert.strictEqual(definition.id, 'dsh-glass-theme', 'module id is stable');
const plugin = definition.factory((name) => {
  assert.strictEqual(name, 'react');
  return ReactStub;
});
assert.ok(plugin && typeof plugin.apply === 'function', 'factory returns a plugin');

const effects = [];
const slots = [];
const dictionaries = {};
const locale = {
  register(namespace, value) {
    dictionaries[namespace] = value;
    return () => { delete dictionaries[namespace]; };
  },
  bind(namespace) {
    return (key) => (dictionaries[namespace] && dictionaries[namespace].zh[key]) || key;
  },
  subscribe() { return () => {}; },
};
const ctx = {
  effect(fn, label) {
    const cleanup = fn();
    effects.push({ label, cleanup });
  },
  slots: {
    inject(name, fn) { fn(); },
    register(meta, component) { slots.push({ meta, component }); return () => {}; },
  },
  locale,
};

plugin.apply(ctx);

const style = document.getElementById('dsh-glass-theme-sheet');
assert.ok(style, 'stylesheet is injected');
const css = style.textContent;
assert.ok(css.includes('html[data-dsh-glass-theme="on"]'), 'theme is gated by the html attribute');
assert.ok(css.includes('--dsh-glass-alpha') && css.includes('--dsh-glass-blur'), 'opacity and blur are CSS variables');
for (const selector of ['_frame', '_sidebarCol', '_rightbarCol', '_header', '_composerStack', '_paneCard', '_overlay', 'role="menu"', 'role="dialog"']) {
  assert.ok(css.includes(selector), 'theme targets ' + selector);
}
for (const selector of ['[class*="_logoRow"]', 'button[class*="_newSession"]', 'button[data-rw-ide-toggle]', '[class*="_scrollFade"]', '[class*="_scrollArea"]']) {
  assert.ok(css.includes(selector), 'top-left / top-chip / sidebar-fade integration is present: ' + selector);
}
assert.ok(!css.includes('[class*="_sidebarCol"] [class*="_newSession"]'), 'new-session styling is scoped to the button, not its nested labels');
assert.ok(css.includes('color-mix(in srgb, var(--dsw-alias-bg-layer-'), 'glass tints follow the active DSH palette tokens');
for (const forbidden of ['_markdown_', '.md-code', 'md-code-block', '_messageBody', 'syntax']) {
  assert.ok(!css.includes(forbidden), 'no Markdown selector or syntax styling: ' + forbidden);
}
assert.ok(!css.includes('--dsw-alias-label-primary:') && !css.includes('--dsw-alias-label-primary :'), 'does not override the ink tokens');

// Whole-window single sheet: only the app frame carries the backdrop blur; the
// structural modules and inner trays must not grow their own frosted panes.
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim(), body: match[2] }));
const sheet = blocks.find((block) => block.selector.includes('_frame') && block.selector.includes('_sidebarCol'));
assert.ok(sheet, 'a single selector picks the whole app frame');
assert.ok(/backdrop-filter:\s*blur\(var\(--dsh-glass-blur\)\)/.test(sheet.body), 'the app frame carries the one whole-window blur');
assert.ok(sheet.body.includes('var(--dsh-glass-sheen)'), 'the sheet owns the shared soft sheen');
assert.ok(!css.includes('--dsh-glass-noise') && !css.includes('feTurbulence') && !css.includes('background-blend-mode'), 'the material is clean and smooth: no grain/noise texture');
assert.ok(css.includes('linear-gradient(135deg, #1d2d57 0%, #3f2a60 48%, #133f3d 100%)') && css.includes('radial-gradient(60vw 62vh at 12% 18%'), 'the dark scene matches the clean blue–violet–teal preview field');
assert.ok(css.includes('linear-gradient(135deg, #e9f1ff 0%, #f1e8ff 48%, #e3fbf5 100%)'), 'the light scene has a matching pastel field');
for (const moduleToken of ['_sidebarCol', '_rightbarCol', 'header[class*="_header"]', '_composerStack', '_paneCard']) {
  const moduleBlocks = blocks.filter((block) => block.selector.includes(moduleToken) && !block.selector.includes('_frame'));
  assert.ok(moduleBlocks.length > 0, 'has transparent structural rules for ' + moduleToken);
  for (const block of moduleBlocks) {
    assert.ok(!/backdrop-filter:\s*blur\(/.test(block.body), 'module must not carry its own glass blur: ' + block.selector.replace(/\s+/g, ' ').slice(0, 100));
    assert.ok(!block.body.includes('var(--dsh-glass-sheen)') && !block.body.includes('backdrop-filter: blur('), 'module must not repeat the sheet glass: ' + block.selector.replace(/\s+/g, ' ').slice(0, 100));
  }
}
const sidebarRule = blocks.find((block) => block.selector.includes('[class*="_sidebarCol"]') && !block.selector.includes('_frame') && block.body.includes('background-color: transparent !important'));
assert.ok(sidebarRule && sidebarRule.body.includes('background-color: transparent !important'), 'the sidebar is cut out of the single sheet, not a second glass pane');

assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-theme'), 'on', 'theme is enabled by default');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-alpha'), '0.48');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-blur'), '28px');

const section = slots.find((item) => item.meta.name === 'settings.section' && item.meta.id === 'glass-theme');
const icon = slots.find((item) => item.meta.name === 'settings.section.icon' && item.meta.id === 'glass-theme');
assert.ok(section && icon, 'settings section and icon are registered');
assert.strictEqual(section.meta.label(), '毛玻璃主题', 'section label is localised');
assert.strictEqual(section.meta.locale, 'settings.glass-theme');
assert.ok(dictionaries['settings.glass-theme'] && dictionaries['settings.glass-theme'].en, 'English dictionary is registered');
assert.ok(dictionaries['settings.glass-theme'].zh.intro.includes('Markdown'), 'Chinese intro explains the Markdown boundary');

const api = window.__DSH_GLASS_THEME__;
assert.ok(api, 'test/preview seam is present');
assert.deepStrictEqual(api.getPrefs(), { enabled: true, alpha: 48, blur: 28 });

api.setPrefs({ alpha: 70, blur: 30 });
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-alpha'), '0.7');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-blur'), '30px');
let stored = JSON.parse(localStorageMap.get('dsh.glass-theme.prefs.v1'));
assert.deepStrictEqual(stored, { enabled: true, alpha: 70, blur: 30 });
assert.ok(cookieMap.has('dsh.glass-theme.prefs.v1'), 'cookie mirror is written');
const cookieValue = decodeURIComponent(cookieMap.get('dsh.glass-theme.prefs.v1'));
assert.deepStrictEqual(JSON.parse(cookieValue), { enabled: true, alpha: 70, blur: 30 });

api.setPrefs({ alpha: 1, blur: 999 });
assert.deepStrictEqual(api.getPrefs(), { enabled: true, alpha: 24, blur: 40 }, 'alpha and blur are clamped');

api.setPrefs({ enabled: false });
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-theme'), null, 'switching off removes the theme attribute');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-alpha'), '', 'switching off removes the inline opacity');
assert.strictEqual(api.readPrefs().enabled, false, 'disabled preference is readable');
assert.ok(document.getElementById('dsh-glass-theme-sheet'), 'stylesheet stays ready for re-enabling');

api.setPrefs({ enabled: true, alpha: 48, blur: 28 });
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-theme'), 'on');

// Cookie fallback survives a local port change (new origin => empty localStorage).
localStorageMap.clear();
const fromCookie = api.readPrefs();
assert.deepStrictEqual(fromCookie, { enabled: true, alpha: 48, blur: 28 }, 'cookie fallback restores preferences when localStorage is empty');

api.resetPrefs();
assert.deepStrictEqual(api.getPrefs(), { enabled: true, alpha: 48, blur: 28 }, 'reset returns to defaults');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-blur'), '28px');

const sheetEffect = effects.find((item) => item.label === 'glass-theme: stylesheet');
assert.ok(sheetEffect && typeof sheetEffect.cleanup === 'function', 'stylesheet effect has a cleanup');
sheetEffect.cleanup();
assert.strictEqual(document.getElementById('dsh-glass-theme-sheet'), null, 'teardown removes the stylesheet');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-theme'), null, 'teardown removes the attribute');

console.log('glass-theme selfcheck ok: one smooth whole-window sheet, no grain, preview-matched scene, palette-derived tint, settings, defaults, persistence, clamping, teardown');
