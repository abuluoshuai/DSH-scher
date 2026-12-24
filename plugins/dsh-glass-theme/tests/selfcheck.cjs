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
const docListeners = [];
const winListeners = [];

function trackListener(list, add) {
  return (type, listener) => {
    if (add) {
      list.push({ type, listener });
    } else {
      const index = list.findIndex((item) => item.type === type && item.listener === listener);
      if (index >= 0) list.splice(index, 1);
    }
  };
}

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
  addEventListener: trackListener(winListeners, true),
  removeEventListener: trackListener(winListeners, false),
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
  querySelector() { return null; },
  addEventListener: trackListener(docListeners, true),
  removeEventListener: trackListener(docListeners, false),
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
for (const selector of ['[role="tooltip"]', '[class*="_compact"][class*="_copyable"]', 'code:not(pre code)', '[class*="dsh-tips-root"]', '[class*="sch-skills-root"]', '[class*="ppt-workbench"]', 'data-dsh-glass-bottom="a"', 'data-dsh-glass-bottom="b"', 'data-dsh-glass-bottom="c"', 'data-windows-titlebar', '--dsw-specific-sidebar-fill', '.dgt-mode']) {
  assert.ok(css.includes(selector), 'new floating / inline-code / panel / bottom-mode / titlebar feature is present: ' + selector);
}
for (const selector of ['--dsh-glass-scene-1: #1d2d57', '--dsh-glass-glow-4: #ff895e', '.dsh-tips-root .tips-card', '.dgt-preset-scene', '.dgt-editor-preview', '.dgt-add-preset']) {
  assert.ok(css.includes(selector), 'glass palette / tips glass feature is present: ' + selector);
}
assert.ok(css.includes('linear-gradient(135deg, var(--dsh-glass-scene-1) 0%, var(--dsh-glass-scene-2) 48%, var(--dsh-glass-scene-3) 100%)'), 'the window scene follows the selected glass palette variables');
assert.ok(css.includes('color-mix(in srgb, var(--dsh-glass-glow-1) 95%, transparent)'), 'dark scene glows derive from palette glow colours');
assert.ok(css.includes('color-mix(in srgb, var(--dsh-glass-scene-1) 30%, #f7f9ff)'), 'light scene derives a pastel version from the same palette');
assert.ok(css.includes('data-dsh-glass-bottom="a"') && css.includes('animation-timeline: scroll(nearest block)') && css.includes('@keyframes dsh-glass-viewport-mask'), 'bottom mode A moves its viewport-sized mask via a compositor scroll-driven animation');
assert.ok(source.includes("const maskPosition = '0px ' + body.scrollTop + 'px'") && source.includes("const maskImage = 'linear-gradient") && source.includes('if (!SCROLL_TIMELINE_SUPPORTED'), 'mode A updates mask image/size from the measured gap and only writes mask-position as a fallback');
assert.ok(css.includes('--dsh-glass-mask-end') && source.includes('const maskTravel = viewAreaHeight - height') && source.includes('maxScroll / maskTravel'), 'the scroll-driven mask computes its end percentage from viewArea vs viewport height so the fade stays pinned to the composer at bottom');
assert.ok(!css.includes('--dsh-glass-scroll-top') && !css.includes('--dsh-glass-scroll-h') && !css.includes('--dsh-glass-fade-start') && !css.includes('--dsh-glass-fade-end'), 'there are no inherited fade variables on the document root');
assert.ok(!source.includes("html.style.setProperty('--dsh-glass-scroll-top'") && !source.includes("html.style.setProperty('--dsh-glass-bottom-gap'"), 'scroll updates never write inherited variables on <html>');
assert.ok(css.includes('var(--dsh-glass-bottom-gap, 72px)'), 'dock / scrim bands shrink to the dynamic button-to-composer gap');
assert.ok(source.includes("gapSeat.style.setProperty('--dsh-glass-bottom-gap'"), 'the B/C gap is scoped to the small composerSeat subtree');
assert.ok(source.includes('lowestBottom') && source.includes('toBottom') && source.includes('_mark') && source.includes('composerTop'), 'fade gap is measured from content controls while floating jump buttons are ignored');
assert.ok(css.includes('@property --dsh-glass-panel-base') && css.includes('--dsh-glass-panel-base: color-mix'), 'panel tints are registered <color> properties so scoped token overrides do not form var() cycles');
assert.ok(css.includes('--dsw-alias-bg-base: var(--dsh-glass-panel-base)') && css.includes('--dsw-alias-bg-layer-1: var(--dsh-glass-panel-layer1)') && css.includes('--dsw-alias-bg-layer-2: var(--dsh-glass-panel-layer2)'), 'right sidebar / bottom workbench panels derive their backgrounds from translucent glass tints');
assert.ok(css.includes('[class*="_rightbarCol"] [class*="_tabActive"]') && css.includes('[class*="_bottomPanel"] [class*="_tabActive"]') && css.includes('[class*="_shellBar"]'), 'active tabs and terminal shell bars are explicitly glass-styled');
assert.ok(css.includes('--dsh-glass-panel-terminal: color-mix') && css.includes(':has(.xterm)'), 'terminal panes get a lighter dedicated glass tint');
assert.ok(css.includes('.xterm-scrollable-element') && css.includes('.xterm-viewport') && css.includes('background-color: transparent !important'), 'xterm inline black layers are made transparent for both sidebar and bottom terminals');
assert.ok(source.includes('onConversationScroll') && source.includes('fadeSettleId') && source.includes('updateConversationFade(8)') && source.includes('stopConversationFade'), 'scrolling defers the control scan until it settles and collapses to a safe band while scrolling down');
assert.ok(source.includes('clearTimeout(fadeSettleId)'), 'the scroll-settle timer is cleaned up on disable/teardown');
assert.ok(source.includes('fadeMutationObserver') && source.includes('characterData: true') && source.includes('fadeContentDirty') && source.includes('if (fadeContentDirty) return'), 'streaming content mutations/resize debounce the settle timer so the full button scan never loops collapse→scan→expand mid-stream');
assert.ok(source.includes('if (!currentPrefs.enabled || fadeListenersInstalled') && source.includes('removeEventListener'), 'fade listeners are gated by the enabled theme and removed when off');
assert.ok(source.includes('NATIVE_BOTTOM_TITLE_SELECTOR') && source.includes('data-dsh-glass-native-title') && source.includes("addEventListener('pointerover'"), 'the bottom-panel native title is stripped on hover and restored when the theme is off');
assert.ok(!css.includes('[class*="_sidebarCol"] [class*="_newSession"]'), 'new-session styling is scoped to the button, not its nested labels');
assert.ok(css.includes('color-mix(in srgb, var(--dsw-alias-bg-layer-'), 'glass tints follow the active DSH palette tokens');
for (const forbidden of ['_markdown_', '.md-code', 'md-code-block', '_messageBody', 'hljs', 'prism']) {
  assert.ok(!css.includes(forbidden), 'no Markdown selector or syntax styling: ' + forbidden);
}
assert.ok(!css.includes('--dsw-alias-label-primary:') && !css.includes('--dsw-alias-label-primary :'), 'does not override the ink tokens');

// Whole-window single static sheet: the app frame paints the tint once; no live
// whole-window backdrop blur. Structural modules and inner trays stay transparent.
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim(), body: match[2] }));
const sheet = blocks.find((block) => block.selector.includes('_frame') && block.selector.includes('_sidebarCol'));
assert.ok(sheet, 'a single selector picks the whole app frame');
assert.ok(!/backdrop-filter\s*:/.test(sheet.body), 'the app frame is a static sheet: no live whole-window backdrop blur');
assert.ok(sheet.body.includes('var(--dsh-glass-sheen)'), 'the sheet owns the shared soft sheen');
const tooltipRule = blocks.find((block) => block.selector.includes('role="tooltip"'));
assert.ok(tooltipRule && !/backdrop-filter\s*:\s*blur\(/.test(tooltipRule.body) && tooltipRule.body.includes('94%'), 'tooltip/hover-card glass is densely tinted without a live backdrop blur');
assert.ok(!css.includes('--dsh-glass-noise') && !css.includes('feTurbulence') && !css.includes('background-blend-mode'), 'the material is clean and smooth: no grain/noise texture');
assert.ok(css.includes('radial-gradient(60vw 62vh at 12% 18%'), 'the dark scene keeps the clean blue–violet–teal field shape');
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
const inlineCodeRule = blocks.find((block) => block.selector.includes('code:not(pre code)'));
assert.ok(inlineCodeRule, 'inline code chip rule exists');
assert.ok(!/(?:^|;)\s*color\s*:/.test(inlineCodeRule.body), 'inline code only softens its background/border; the palette text colour is untouched');
assert.ok(inlineCodeRule.body.includes('background-color: color-mix('), 'inline code background becomes a translucent glass tint');

assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-theme'), 'on', 'theme is enabled by default');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-bottom'), 'a', 'bottom mode A is the default');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-titlebar'), 'on', 'glass titlebar is enabled by default');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-scene-1'), '#1d2d57', 'Aurora scene colours are applied by default');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-glow-1'), '#4b79ff');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-alpha'), '0.48');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-blur'), '28px');

const section = slots.find((item) => item.meta.name === 'settings.section' && item.meta.id === 'glass-theme');
const icon = slots.find((item) => item.meta.name === 'settings.section.icon' && item.meta.id === 'glass-theme');
assert.ok(section && icon, 'settings section and icon are registered');
assert.strictEqual(section.meta.label(), '毛玻璃主题', 'section label is localised');
assert.strictEqual(section.meta.locale, 'settings.glass-theme');
assert.ok(dictionaries['settings.glass-theme'] && dictionaries['settings.glass-theme'].en, 'English dictionary is registered');
assert.ok(dictionaries['settings.glass-theme'].zh.intro.includes('Markdown'), 'Chinese intro explains the Markdown boundary');
assert.ok(dictionaries['settings.glass-theme'].zh.bottomA && dictionaries['settings.glass-theme'].en.bottomAHint, 'bottom A/B/C option labels are localised');
assert.ok(dictionaries['settings.glass-theme'].zh.presetRose && dictionaries['settings.glass-theme'].en.newPreset, 'glass palette labels are localised');

const api = window.__DSH_GLASS_THEME__;
assert.ok(api, 'test/preview seam is present');
assert.deepStrictEqual(api.getPrefs(), { enabled: true, alpha: 48, blur: 28, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] });
const listenerCount = (list, type) => list.filter((item) => item.type === type).length;
assert.strictEqual(listenerCount(docListeners, 'scroll'), 1, 'an enabled theme installs exactly one scroll listener');
assert.strictEqual(listenerCount(winListeners, 'resize'), 1, 'an enabled theme installs one resize listener');
assert.strictEqual(listenerCount(docListeners, 'pointerover'), 1, 'an enabled theme installs the bottom-panel title guard');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-scroll-top'), '', 'enabling never writes fade state onto the root style');

api.setPrefs({ alpha: 70, blur: 30 });
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-alpha'), '0.7');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-blur'), '30px');
let stored = JSON.parse(localStorageMap.get('dsh.glass-theme.prefs.v1'));
assert.deepStrictEqual(stored, { enabled: true, alpha: 70, blur: 30, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] });
assert.ok(cookieMap.has('dsh.glass-theme.prefs.v1'), 'cookie mirror is written');
const cookieValue = decodeURIComponent(cookieMap.get('dsh.glass-theme.prefs.v1'));
assert.deepStrictEqual(JSON.parse(cookieValue), { enabled: true, alpha: 70, blur: 30, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] });

api.setPrefs({ alpha: 1, blur: 999 });
assert.deepStrictEqual(api.getPrefs(), { enabled: true, alpha: 24, blur: 40, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] }, 'alpha and blur are clamped');

api.setPrefs({ glassPresetId: 'rose' });
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-scene-1'), '#3a1d4d', 'selecting a built-in palette applies its base colours');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-glow-1'), '#ff6fa8', 'selecting a built-in palette applies its glow colours');
const customColors = { base1: '#112233', base2: '#334455', base3: '#556677', glow1: '#778899', glow2: '#99aabb', glow3: '#bbccdd', glow4: '#ddeeff' };
api.setPrefs({ glassPresets: [{ id: 'custom-test-1', name: '测试配色', colors: customColors }], glassPresetId: 'custom-test-1' });
assert.strictEqual(api.getPrefs().glassPresetId, 'custom-test-1', 'a custom palette can be saved and selected');
assert.strictEqual(api.getPrefs().glassPresets.length, 1);
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-scene-1'), '#112233', 'custom palette colours drive the scene variables');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-glow-4'), '#ddeeff');
api.setPrefs({ glassPresets: [
  { id: 'custom-test-1', name: '测试配色', colors: customColors },
  { id: 'custom-test-2', name: '第二套', colors: { ...customColors, base1: '#abcdef', glow1: 'not-a-color' } },
] });
assert.strictEqual(api.getPrefs().glassPresets.length, 2, 'multiple custom palettes can be stored');
assert.strictEqual(api.getPrefs().glassPresets[1].name, '第二套');
assert.strictEqual(api.getPrefs().glassPresets[1].colors.base1, '#abcdef');
assert.strictEqual(api.getPrefs().glassPresets[1].colors.glow1, '#4b79ff', 'invalid custom colours fall back to Aurora');
api.setPrefs({ glassPresetId: 'does-not-exist' });
assert.strictEqual(api.getPrefs().glassPresetId, 'aurora', 'an unknown glass palette falls back to Aurora');
api.setPrefs({ glassPresets: [], glassPresetId: 'aurora' });
assert.deepStrictEqual(api.getPrefs(), { enabled: true, alpha: 24, blur: 40, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] }, 'custom palettes can be removed again');

api.setPrefs({ bottomMode: 'b', titlebarGlass: false });
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-bottom'), 'b', 'bottom mode B is applied live');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-titlebar'), null, 'titlebar option can be switched off');
api.setPrefs({ bottomMode: 'c', titlebarGlass: true });
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-bottom'), 'c', 'bottom mode C is applied live');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-titlebar'), 'on', 'titlebar option can be switched back on');
api.setPrefs({ bottomMode: 'nope' });
assert.strictEqual(api.getPrefs().bottomMode, 'a', 'unknown bottom modes fall back to the default');

api.setPrefs({ enabled: false });
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-theme'), null, 'switching off removes the theme attribute');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-bottom'), null, 'switching off removes the bottom-mode attribute');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-titlebar'), null, 'switching off removes the titlebar attribute');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-alpha'), '', 'switching off removes the inline opacity');
assert.strictEqual(api.readPrefs().enabled, false, 'disabled preference is readable');
assert.ok(document.getElementById('dsh-glass-theme-sheet'), 'stylesheet stays ready for re-enabling');
assert.strictEqual(listenerCount(docListeners, 'scroll'), 0, 'disabling removes the scroll listener');
assert.strictEqual(listenerCount(winListeners, 'resize'), 0, 'disabling removes the resize listener');
assert.strictEqual(listenerCount(docListeners, 'pointerover'), 0, 'disabling removes the bottom-panel title guard');

api.setPrefs({ enabled: true, alpha: 48, blur: 28, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] });
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-theme'), 'on');
assert.strictEqual(listenerCount(docListeners, 'scroll'), 1, 're-enabling restores the scroll listener');
assert.strictEqual(listenerCount(docListeners, 'pointerover'), 1, 're-enabling restores the bottom-panel title guard');

// Cookie fallback survives a local port change (new origin => empty localStorage).
localStorageMap.clear();
const fromCookie = api.readPrefs();
assert.deepStrictEqual(fromCookie, { enabled: true, alpha: 48, blur: 28, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] }, 'cookie fallback restores preferences when localStorage is empty');

api.resetPrefs();
assert.deepStrictEqual(api.getPrefs(), { enabled: true, alpha: 48, blur: 28, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] }, 'reset returns to defaults');
assert.strictEqual(document.documentElement.style.getPropertyValue('--dsh-glass-blur'), '28px');

const sheetEffect = effects.find((item) => item.label === 'glass-theme: stylesheet');
assert.ok(sheetEffect && typeof sheetEffect.cleanup === 'function', 'stylesheet effect has a cleanup');
sheetEffect.cleanup();
assert.strictEqual(listenerCount(docListeners, 'scroll'), 0, 'teardown removes the scroll listener');
assert.strictEqual(listenerCount(winListeners, 'resize'), 0, 'teardown removes the resize listener');
assert.strictEqual(listenerCount(docListeners, 'pointerover'), 0, 'teardown removes the bottom-panel title guard');
assert.strictEqual(document.getElementById('dsh-glass-theme-sheet'), null, 'teardown removes the stylesheet');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-theme'), null, 'teardown removes the attribute');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-bottom'), null, 'teardown removes the bottom-mode attribute');
assert.strictEqual(document.documentElement.getAttribute('data-dsh-glass-titlebar'), null, 'teardown removes the titlebar attribute');

console.log('glass-theme selfcheck ok: one smooth sheet, preview-matched scene, tooltips/inline-code/panels/titlebar hooks, bottom modes A/B/C, settings, persistence, clamping, teardown');
