/**
 * dsh-glass-theme — a translucent frosted-glass material for the DeepSeek
 * Harness frame (sidebar, header, composer, panels, menus and dialogs).
 *
 * It is deliberately a *frame material*, not a colour scheme: all glass tints
 * are mixed from the active `--dsw-*` surface tokens, so it layers on top of
 * any dsh-color-style reading palette without touching Markdown typography,
 * tables, code blocks or syntax colours. Disabling the theme removes the
 * attribute and its stylesheet; DSH-color-style keeps working either way.
 */
window.__ModuleLoader__.load({
  id: 'dsh-glass-theme',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const LOCALE_NS = 'settings.glass-theme';
    const STYLE_ID = 'dsh-glass-theme-sheet';
    const PREFS_KEY = 'dsh.glass-theme.prefs.v1';
    const DEFAULTS = { enabled: true, alpha: 48, blur: 28, bottomMode: 'a', titlebarGlass: true, glassPresetId: 'aurora', glassPresets: [] };
    const BOTTOM_MODES = ['a', 'b', 'c'];
    const GLASS_PRESETS = [
      { id: 'aurora', colors: { base1: '#1d2d57', base2: '#3f2a60', base3: '#133f3d', glow1: '#4b79ff', glow2: '#b058ff', glow3: '#1ec4b8', glow4: '#ff895e' } },
      { id: 'rose', colors: { base1: '#3a1d4d', base2: '#6b2a55', base3: '#2a1738', glow1: '#ff6fa8', glow2: '#c05cff', glow3: '#ffb86b', glow4: '#6f7dff' } },
      { id: 'mint', colors: { base1: '#0f333c', base2: '#15525a', base3: '#0d2c3d', glow1: '#2fd6c2', glow2: '#3f8dff', glow3: '#b7f26d', glow4: '#2bb3d8' } },
      { id: 'amber', colors: { base1: '#3d2416', base2: '#6b371c', base3: '#2a1a25', glow1: '#ffb347', glow2: '#ff6b5e', glow3: '#ffd27a', glow4: '#9a5cff' } },
      { id: 'frost', colors: { base1: '#17253e', base2: '#2b3b60', base3: '#101f33', glow1: '#7db7ff', glow2: '#a8d8ff', glow3: '#c6b8ff', glow4: '#67e0e0' } },
      { id: 'forest', colors: { base1: '#0f2a24', base2: '#1b3a2f', base3: '#0c1f2c', glow1: '#43d17a', glow2: '#2ab6a6', glow3: '#b6e36a', glow4: '#4a7dff' } },
    ];
    const PRESET_COLOR_KEYS = ['base1', 'base2', 'base3', 'glow1', 'glow2', 'glow3', 'glow4'];
    const SCROLL_TIMELINE_SUPPORTED = (() => {
      try {
        const cssApi = typeof globalThis !== 'undefined' ? globalThis.CSS : undefined;
        return !!(cssApi && typeof cssApi.supports === 'function' && cssApi.supports('animation-timeline: scroll()'));
      } catch (error) {
        return false;
      }
    })();
    const PRESET_COLOR_FIELDS = [
      ['base1', 'colorBase1'], ['base2', 'colorBase2'], ['base3', 'colorBase3'],
      ['glow1', 'colorGlow1'], ['glow2', 'colorGlow2'], ['glow3', 'colorGlow3'], ['glow4', 'colorGlow4'],
    ];
    const AURORA_COLORS = GLASS_PRESETS[0].colors;

    const CSS = `
/* DSH glass-theme — one smooth, clean glass sheet for the whole window (no grain) */
html[data-dsh-glass-theme="on"] {
  --dsh-glass-alpha: 0.48;
  --dsh-glass-blur: 28px;
  --dsh-glass-edge: rgba(255,255,255,.22);
  --dsh-glass-edge-strong: rgba(255,255,255,.34);
  --dsh-glass-highlight: rgba(255,255,255,.5);
  --dsh-glass-hairline: rgba(255,255,255,.085);
  --dsh-glass-hairline-strong: rgba(255,255,255,.14);
  --dsh-glass-shadow: 0 30px 64px -30px rgba(0,0,0,.75), 0 12px 24px -14px rgba(0,0,0,.5);
  --dsh-glass-soft-shadow: 0 18px 36px -22px rgba(0,0,0,.55), 0 4px 10px -6px rgba(0,0,0,.25);
  --dsh-glass-sheen: linear-gradient(135deg, rgba(255,255,255,.16) 0%, rgba(255,255,255,.05) 18%, rgba(255,255,255,.01) 32%, rgba(255,255,255,0) 44%);
  --dsh-glass-scene-1: #1d2d57;
  --dsh-glass-scene-2: #3f2a60;
  --dsh-glass-scene-3: #133f3d;
  --dsh-glass-glow-1: #4b79ff;
  --dsh-glass-glow-2: #b058ff;
  --dsh-glass-glow-3: #1ec4b8;
  --dsh-glass-glow-4: #ff895e;
}
body:not([data-ds-dark-theme]) {
  --dsh-glass-edge: rgba(255,255,255,.68);
  --dsh-glass-edge-strong: rgba(255,255,255,.9);
  --dsh-glass-highlight: rgba(255,255,255,.9);
  --dsh-glass-hairline: rgba(15,25,45,.075);
  --dsh-glass-hairline-strong: rgba(15,25,45,.13);
  --dsh-glass-shadow: 0 30px 64px -30px rgba(30,38,64,.36), 0 12px 24px -14px rgba(30,38,64,.24);
  --dsh-glass-soft-shadow: 0 18px 36px -22px rgba(30,38,64,.3), 0 4px 10px -6px rgba(30,38,64,.12);
  --dsh-glass-sheen: linear-gradient(135deg, rgba(255,255,255,.72) 0%, rgba(255,255,255,.24) 20%, rgba(255,255,255,.04) 36%, rgba(255,255,255,0) 48%);
}

/* the clean scene behind the glass, driven by the selected glass palette (default = Aurora) */
html[data-dsh-glass-theme="on"] body {
  background-color: var(--dsh-glass-scene-1) !important;
  background-image:
    radial-gradient(60vw 62vh at 12% 18%, color-mix(in srgb, var(--dsh-glass-glow-1) 95%, transparent), transparent 64%),
    radial-gradient(64vw 66vh at 88% 84%, color-mix(in srgb, var(--dsh-glass-glow-2) 90%, transparent), transparent 64%),
    radial-gradient(54vw 56vh at 78% 8%, color-mix(in srgb, var(--dsh-glass-glow-3) 64%, transparent), transparent 62%),
    radial-gradient(44vw 46vh at 8% 94%, color-mix(in srgb, var(--dsh-glass-glow-4) 38%, transparent), transparent 62%),
    linear-gradient(135deg, var(--dsh-glass-scene-1) 0%, var(--dsh-glass-scene-2) 48%, var(--dsh-glass-scene-3) 100%) !important;
  background-attachment: fixed !important;
}
html[data-dsh-glass-theme="on"] body:not([data-ds-dark-theme]) {
  background-color: color-mix(in srgb, var(--dsh-glass-scene-1) 30%, #f7f9ff) !important;
  background-image:
    radial-gradient(60vw 62vh at 12% 18%, color-mix(in srgb, var(--dsh-glass-glow-1) 55%, #ffffff), transparent 64%),
    radial-gradient(64vw 66vh at 88% 84%, color-mix(in srgb, var(--dsh-glass-glow-2) 52%, #ffffff), transparent 64%),
    radial-gradient(54vw 56vh at 78% 8%, color-mix(in srgb, var(--dsh-glass-glow-3) 48%, #ffffff), transparent 62%),
    radial-gradient(44vw 46vh at 8% 94%, color-mix(in srgb, var(--dsh-glass-glow-4) 46%, #ffffff), transparent 62%),
    linear-gradient(135deg, color-mix(in srgb, var(--dsh-glass-scene-1) 30%, #ffffff) 0%, color-mix(in srgb, var(--dsh-glass-scene-2) 28%, #ffffff) 48%, color-mix(in srgb, var(--dsh-glass-scene-3) 28%, #ffffff) 100%) !important;
}

/* ============ ONE STATIC SHEET: the app frame paints the frosted material once ============ */
html[data-dsh-glass-theme="on"] [class*="_frame"]:has(> [class*="_sidebarCol"]) {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-1) calc(var(--dsh-glass-alpha) * 100%), transparent) !important;
  background-image: var(--dsh-glass-sheen) !important;
  box-shadow: inset 0 0 0 1px var(--dsh-glass-edge), inset 0 1px 0 var(--dsh-glass-highlight) !important;
}

/* transparent structure — no second sheet, no second blur, no rounded module seams */
html[data-dsh-glass-theme="on"] #root,
html[data-dsh-glass-theme="on"] #root > div,
html[data-dsh-glass-theme="on"] [class*="_frame"]:has(> [class*="_sidebarCol"]) > *,
html[data-dsh-glass-theme="on"] [class*="_root"]:has([data-conversation-content]),
html[data-dsh-glass-theme="on"] [class*="_body"]:has([data-conversation-content]) {
  background-color: transparent !important;
  background-image: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"],
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] > div,
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [class*="_root"] {
  background-color: transparent !important;
  background-image: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] {
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: inset -1px 0 0 var(--dsh-glass-hairline) !important;
}
html[data-dsh-glass-theme="on"] header[class*="_header"] {
  background-color: transparent !important;
  background-image: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: inset 0 -1px 0 var(--dsh-glass-hairline) !important;
}
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"],
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] > div,
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] [class*="_surface"],
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] :is([class$="_pane"], [class*="_pane "]) {
  background-color: transparent !important;
  background-image: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  border: 0 !important;
  box-shadow: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] {
  box-shadow: inset 1px 0 0 var(--dsh-glass-hairline) !important;
}
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"],
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] > :is([class$="_pane"], [class*="_pane "]) {
  background-color: transparent !important;
  background-image: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  border: 0 !important;
  border-radius: 0 !important;
  box-shadow: inset 0 1px 0 var(--dsh-glass-hairline) !important;
}
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] > :is([class$="_pane"], [class*="_pane "]) {
  box-shadow: none !important;
}
/* Sidebar / bottom workbench components (better-sidebar panes, launcher cards,
   global-todo, terminal, files, notes, browser, …) are token-driven. Instead of
   restyling each plugin separately, scope DSH's own background tokens to
   translucent glass tints inside the right sidebar and bottom panel; every
   component that consumes them follows automatically.
   Registered <color> properties resolve on <body> *before* the scoped token
   override, otherwise --dsw-alias-bg-base: var(--dsh-glass-panel-base) would
   form a var() cycle and fall back to transparent. */
@property --dsh-glass-panel-base { syntax: '<color>'; inherits: true; initial-value: transparent; }
@property --dsh-glass-panel-layer1 { syntax: '<color>'; inherits: true; initial-value: transparent; }
@property --dsh-glass-panel-layer2 { syntax: '<color>'; inherits: true; initial-value: transparent; }
@property --dsh-glass-panel-active { syntax: '<color>'; inherits: true; initial-value: transparent; }
@property --dsh-glass-panel-terminal { syntax: '<color>'; inherits: true; initial-value: transparent; }
html[data-dsh-glass-theme="on"] body {
  --dsh-glass-panel-base: color-mix(in srgb, var(--dsw-alias-bg-base) 58%, transparent);
  --dsh-glass-panel-layer1: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 48%, transparent);
  --dsh-glass-panel-layer2: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 42%, transparent);
  --dsh-glass-panel-active: color-mix(in srgb, var(--dsw-alias-interactive-bg-active) 88%, transparent);
  --dsh-glass-panel-terminal: color-mix(in srgb, var(--dsw-alias-bg-base) 36%, transparent);
}
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"],
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] {
  --dsw-alias-bg-base: var(--dsh-glass-panel-base);
  --dsw-alias-bg-layer-1: var(--dsh-glass-panel-layer1);
  --dsw-alias-bg-layer-2: var(--dsh-glass-panel-layer2);
  --dsw-alias-interactive-bg-active: var(--dsh-glass-panel-active);
  --dsw-alias-button-ghost-active-fill: var(--dsh-glass-panel-active);
}
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] [class*="_tabActive"],
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] [class*="_tabActive"] {
  background-color: var(--dsh-glass-panel-active) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08) !important;
}
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] [class*="_shellBar"],
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] [class*="_shellBar"] {
  background-color: var(--dsh-glass-panel-layer1) !important;
  border-bottom-color: var(--dsh-glass-hairline) !important;
}
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] [class*="_shellBar"] button,
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] [class*="_shellBar"] select,
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] [class*="_shellBar"] button,
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] [class*="_shellBar"] select {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 60%, transparent) !important;
  border-color: var(--dsh-glass-hairline) !important;
}
/* Terminals: xterm paints its own opaque black through inline styles
   (.xterm-scrollable-element) and another opaque viewport layer in the right
   sidebar. Make both transparent and give the terminal wrapper a lighter
   glass tint (36% vs the 58% panel base) so the scene actually shows through. */
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] [class*="_screen"]:has(.xterm),
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] [class$="_pane"]:has(.xterm),
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] [class*="_pane "]:has(.xterm) {
  background-color: var(--dsh-glass-panel-terminal) !important;
}
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] .xterm,
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] .xterm-viewport,
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] .xterm-scrollable-element,
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] .xterm-screen,
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] .xterm,
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] .xterm-viewport,
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] .xterm-scrollable-element,
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] .xterm-screen {
  background-color: transparent !important;
}

/* inner trays: only a whisper of tint + hairline so every control belongs to the same sheet */
html[data-dsh-glass-theme="on"] [class*="_composerSeat"] {
  background-color: transparent !important;
  background-image: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_composerStack"] [class*="_card"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 22%, transparent) !important;
  background-image: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  border: 1px solid var(--dsh-glass-hairline-strong) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.14), 0 18px 38px -30px rgba(0,0,0,.6) !important;
}
/* top-left: keep the brand lockup and the new-session button on the same sheet.
   DSH-color-style's brand scope paints an opaque fill on _logoRow; that plate
   (and nested fills from the old _newSession selector) looked like a dark box. */
html[data-dsh-glass-theme="on"] [class*="_logoRow"] {
  background-color: transparent !important;
  background-image: none !important;
  border: 0 !important;
  box-shadow: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] button[class*="_newSession"] {
  background-color: transparent !important;
  background-image: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  border: 1px solid var(--dsh-glass-hairline) !important;
  border-radius: 12px !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.1) !important;
  transition: background-color .16s ease, border-color .16s ease;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] button[class*="_newSession"]:hover {
  background-color: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent) !important;
  border-color: var(--dsh-glass-hairline-strong) !important;
}
/* remote's IDE toggle carries inline palette fills; turn it into a quiet header chip */
html[data-dsh-glass-theme="on"] header[class*="_header"] [class*="_headerActions"] button[data-rw-ide-toggle] {
  background-color: transparent !important;
  background-image: none !important;
  border-color: transparent !important;
  box-shadow: none !important;
  color: color-mix(in srgb, var(--dsw-alias-label-primary) 68%, transparent) !important;
  border-radius: 999px !important;
  transition: background-color .16s ease, border-color .16s ease, color .16s ease;
}
html[data-dsh-glass-theme="on"] header[class*="_header"] [class*="_headerActions"] button[data-rw-ide-toggle]:hover {
  background-color: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent) !important;
  border-color: var(--dsh-glass-hairline) !important;
  color: var(--dsw-alias-label-primary) !important;
}
html[data-dsh-glass-theme="on"] header[class*="_header"] [class*="_headerActions"] button[data-rw-ide-toggle][aria-pressed="true"] {
  background-color: color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent) !important;
  border-color: var(--dsh-glass-hairline-strong) !important;
  color: var(--dsw-alias-label-primary) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.16) !important;
}
/* sidebar list: replace the opaque native bottom fade with a mask that dissolves into the glass */
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [class*="_scrollFade"] {
  display: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [class*="_scrollArea"] {
  -webkit-mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 52px), transparent 100%) !important;
  mask-image: linear-gradient(to bottom, #000 0, #000 calc(100% - 52px), transparent 100%) !important;
}

/* hover cards & tooltips: same glass family, densely tinted so they stay readable
   without a live backdrop blur (blurring these tiny popups was costing input latency) */
html[data-dsh-glass-theme="on"] [role="tooltip"],
html[data-dsh-glass-theme="on"] [class*="_compact"][class*="_copyable"][role="button"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 94%, transparent) !important;
  background-image: var(--dsh-glass-sheen) !important;
  border: 1px solid var(--dsh-glass-edge) !important;
  box-shadow: 0 16px 36px -20px rgba(0,0,0,.6), 0 6px 16px -10px rgba(0,0,0,.35), inset 0 1px 0 var(--dsh-glass-highlight) !important;
  color: var(--dsw-alias-label-primary) !important;
}
html[data-dsh-glass-theme="on"] [role="tooltip"] {
  border-radius: 10px !important;
}
html[data-dsh-glass-theme="on"] [class*="_compact"][class*="_copyable"][role="button"] {
  border-radius: 16px !important;
}

/* inline code chips: swap the opaque codeBackground for a soft translucent tint; text colour stays from the palette */
html[data-dsh-glass-theme="on"] [data-conversation-content] code:not(pre code) {
  background-color: color-mix(in srgb, var(--dsw-alias-label-primary) 11%, transparent) !important;
  border-color: var(--dsh-glass-hairline-strong) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.1) !important;
}

/* main panels (自动化任务 / 便笺 / 技能 / 演示文稿 …): drop the opaque page fills so the glass shows through */
html[data-dsh-glass-theme="on"] [class*="_mainPanel"] {
  background-color: transparent !important;
}
html[data-dsh-glass-theme="on"] [class*="_mainPanel"] section[class$="_page"],
html[data-dsh-glass-theme="on"] [class*="dsh-tips-root"],
html[data-dsh-glass-theme="on"] [class*="sch-skills-root"],
html[data-dsh-glass-theme="on"] [class*="ppt-workbench"] {
  background-color: transparent !important;
  background-image: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_pageBar"]::before {
  background-color: transparent !important;
  background-image: none !important;
}
html[data-dsh-glass-theme="on"] [class*="sch-skills-root"] .ss-card {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 22%, transparent) !important;
  background-image: none !important;
  border: 1px solid var(--dsh-glass-hairline) !important;
  box-shadow: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  transition: background-color .16s ease, border-color .16s ease;
}
html[data-dsh-glass-theme="on"] [class*="sch-skills-root"] .ss-card:hover {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 34%, transparent) !important;
  border-color: var(--dsh-glass-hairline-strong) !important;
}
/* 便笺墙：保留每种便签的色相，把不透明色卡换成带 color tint 的玻璃卡片 */
html[data-dsh-glass-theme="on"] .dsh-tips-root .tips-card {
  background-color: color-mix(in srgb, var(--nc-bg) 46%, transparent) !important;
  background-image: var(--dsh-glass-sheen) !important;
  border: 1px solid color-mix(in srgb, var(--nc-accent) 40%, var(--dsh-glass-hairline-strong)) !important;
  border-radius: 14px !important;
  -webkit-backdrop-filter: blur(calc(var(--dsh-glass-blur) * .55)) saturate(150%) !important;
  backdrop-filter: blur(calc(var(--dsh-glass-blur) * .55)) saturate(150%) !important;
  box-shadow: 0 16px 36px -24px rgba(0,0,0,.65), inset 0 1px 0 rgba(255,255,255,.24) !important;
}
html[data-dsh-glass-theme="on"] .dsh-tips-root .tips-card:hover {
  border-color: var(--nc-accent) !important;
  box-shadow: 0 20px 40px -22px rgba(0,0,0,.55), 0 0 0 3px var(--nc-soft), inset 0 1px 0 rgba(255,255,255,.3) !important;
  transform: translateY(-2px);
}
html[data-dsh-glass-theme="on"] .dsh-tips-root .tips-card:active {
  transform: translateY(0);
}

/* Windows Desktop: optionally bring the injected caption/titlebar strip into the same glass */
html[data-windows-titlebar][data-dsh-glass-theme="on"][data-dsh-glass-titlebar="on"] [class*="_frame"]:has(> [class*="_sidebarCol"])::before {
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: inset 0 -1px 0 var(--dsh-glass-hairline), inset 0 1px 0 var(--dsh-glass-highlight) !important;
}
html[data-windows-titlebar][data-dsh-glass-theme="on"][data-dsh-glass-titlebar="on"] body > span[style*="--dsw-specific-sidebar-fill"] {
  background-color: rgba(0, 0, 0, 0) !important;
}

/* ===== bottom scrolling treatments: A content fade · B glass dock · C tinted scrim ===== */
html[data-dsh-glass-theme="on"][data-dsh-glass-bottom="a"] [data-conversation-content] [class*="_scrollBody"] [class*="_viewArea"] {
  -webkit-mask-repeat: no-repeat !important;
  mask-repeat: no-repeat !important;
  animation: dsh-glass-viewport-mask linear both !important;
  animation-timeline: scroll(nearest block) !important;
}
@keyframes dsh-glass-viewport-mask {
  from { -webkit-mask-position: 0px 0px; mask-position: 0px 0px; }
  to { -webkit-mask-position: 0px var(--dsh-glass-mask-end, 100%); mask-position: 0px var(--dsh-glass-mask-end, 100%); }
}
html[data-dsh-glass-theme="on"][data-dsh-glass-bottom="a"] [class*="_composerStack"] [class*="_card"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 34%, transparent) !important;
  border-color: var(--dsh-glass-hairline-strong) !important;
}
html[data-dsh-glass-theme="on"][data-dsh-glass-bottom="b"] [class*="_composerSeat"],
html[data-dsh-glass-theme="on"][data-dsh-glass-bottom="c"] [class*="_composerSeat"] {
  isolation: isolate;
}
html[data-dsh-glass-theme="on"][data-dsh-glass-bottom="b"] [class*="_composerSeat"]::before {
  content: "";
  position: absolute;
  inset: calc(var(--dsh-glass-bottom-gap, 72px) * -1) 0 0;
  z-index: -1;
  pointer-events: none;
  background: linear-gradient(to bottom, transparent 0, color-mix(in srgb, var(--dsw-alias-bg-layer-2) 18%, transparent) 30%, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 58%, transparent) 52%, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 78%, transparent) 100%);
  -webkit-backdrop-filter: blur(calc(var(--dsh-glass-blur) * .85)) saturate(155%);
  backdrop-filter: blur(calc(var(--dsh-glass-blur) * .85)) saturate(155%);
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 44px);
  mask-image: linear-gradient(to bottom, transparent 0, #000 44px);
}
html[data-dsh-glass-theme="on"][data-dsh-glass-bottom="b"] [class*="_composerStack"] [class*="_card"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 42%, transparent) !important;
}
html[data-dsh-glass-theme="on"][data-dsh-glass-bottom="c"] [class*="_composerSeat"]::before {
  content: "";
  position: absolute;
  inset: calc(var(--dsh-glass-bottom-gap, 72px) * -1) 0 0;
  z-index: -1;
  pointer-events: none;
  background: linear-gradient(to bottom, transparent 0, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 64%, transparent) 24%, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 96%, transparent) 52%, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 98%, transparent) 100%);
}
html[data-dsh-glass-theme="on"][data-dsh-glass-bottom="c"] [class*="_composerStack"] [class*="_card"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 32%, transparent) !important;
}

html[data-dsh-glass-theme="on"] [class*="_paneCard"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 20%, transparent) !important;
  background-image: none !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
  border: 1px solid var(--dsh-glass-hairline) !important;
  border-radius: 18px !important;
  box-shadow: none !important;
  transition: background-color .16s ease, border-color .16s ease;
}
html[data-dsh-glass-theme="on"] [class*="_paneCard"]:hover {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 32%, transparent) !important;
  border-color: var(--dsh-glass-hairline-strong) !important;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [class*="_panelRow"]:hover {
  background-color: rgba(255,255,255,.07) !important;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [data-row-key^="session:"]:hover {
  box-shadow: inset 0 0 0 1px var(--dsh-glass-hairline-strong) !important;
}

/* elevated sheets (menus, dialogs, settings): the same glass, a little denser */
html[data-dsh-glass-theme="on"] [role="menu"],
html[data-dsh-glass-theme="on"] [role="listbox"],
html[data-dsh-glass-theme="on"] [role="dialog"],
html[data-dsh-glass-theme="on"] [class*="_popover"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_modal"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_dialog"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_panel"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 78%, transparent) !important;
  background-image: var(--dsh-glass-sheen) !important;
  -webkit-backdrop-filter: blur(calc(var(--dsh-glass-blur) * 1.15)) saturate(160%) !important;
  backdrop-filter: blur(calc(var(--dsh-glass-blur) * 1.15)) saturate(160%) !important;
  border: 1px solid var(--dsh-glass-edge) !important;
  box-shadow: var(--dsh-glass-shadow), inset 0 1px 0 var(--dsh-glass-highlight) !important;
}
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_modal"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_dialog"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_panel"] {
  border-radius: 22px !important;
}

/* settings page */
.dgt-page { display:flex; flex-direction:column; gap:14px; max-width:780px; padding:0 0 24px; }
.dgt-hero { display:flex; gap:13px; align-items:flex-start; padding-top:2px; }
.dgt-hero-icon { flex:none; width:38px; height:38px; display:grid; place-items:center; border-radius:11px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.16)); background:linear-gradient(145deg, color-mix(in srgb, var(--dsw-alias-bg-layer-3) 75%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-1) 55%, transparent)); box-shadow:inset 0 1px 0 rgba(255,255,255,.26), 0 8px 20px -12px rgba(0,0,0,.5); color:var(--dsw-alias-label-primary, #f1f2f5); }
.dgt-title { margin:0; font-size:20px; line-height:28px; font-weight:650; color:var(--dsw-alias-label-primary, #f1f2f5); }
.dgt-sub { margin-top:3px; font-size:12px; line-height:19px; color:var(--dsw-alias-label-secondary, #a6a8b4); }
.dgt-card { position:relative; padding:14px 16px; border-radius:16px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.14)); background:linear-gradient(135deg, color-mix(in srgb, var(--dsw-alias-bg-layer-2) 72%, transparent), color-mix(in srgb, var(--dsw-alias-bg-layer-1) 48%, transparent)); box-shadow:inset 0 1px 0 rgba(255,255,255,.16), 0 12px 28px -22px rgba(0,0,0,.5); overflow:hidden; }
.dgt-card::before { content:""; position:absolute; inset:0; pointer-events:none; background:radial-gradient(80% 60% at 100% 0%, rgba(255,255,255,.12), transparent 65%); }
.dgt-card > * { position:relative; z-index:1; }
.dgt-row { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px 16px; padding:7px 0; }
.dgt-row + .dgt-row { border-top:1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(255,255,255,.12)) 68%, transparent); }
.dgt-row-text { flex:1 1 230px; min-width:0; }
.dgt-row-title { font-size:13px; line-height:19px; font-weight:600; color:var(--dsw-alias-label-primary, #f1f2f5); }
.dgt-row-hint { margin-top:1px; font-size:11.5px; line-height:18px; color:var(--dsw-alias-label-secondary, #a6a8b4); }
.dgt-row-control { display:flex; align-items:center; justify-content:flex-end; gap:9px; flex:0 1 auto; flex-wrap:wrap; max-width:100%; }
.dgt-slider { width:170px; max-width:100%; accent-color:var(--dsw-alias-brand-primary, #8b7cf6); }
.dgt-value { min-width:44px; text-align:right; font-size:12px; font-variant-numeric:tabular-nums; color:var(--dsw-alias-label-primary, #f1f2f5); }
.dgt-switch { position:relative; width:42px; height:24px; flex:none; border-radius:999px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.2)); background:color-mix(in srgb, var(--dsw-alias-bg-layer-3) 72%, transparent); cursor:pointer; padding:0; transition:background .18s ease, border-color .18s ease, box-shadow .18s ease; }
.dgt-switch::after { content:""; position:absolute; top:3px; left:3px; width:16px; height:16px; border-radius:50%; background:var(--dsw-alias-label-primary, #f1f2f5); box-shadow:0 2px 5px rgba(0,0,0,.35); transition:transform .18s ease; }
.dgt-switch[aria-checked="true"] { background:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 62%, transparent); border-color:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 72%, white); box-shadow:0 0 18px -6px var(--dsw-alias-brand-primary, #8b7cf6); }
.dgt-switch[aria-checked="true"]::after { transform:translateX(18px); }
.dgt-switch:focus-visible, .dgt-btn:focus-visible, .dgt-slider:focus-visible { outline:2px solid var(--dsw-alias-brand-primary, #8b7cf6); outline-offset:2px; }
.dgt-btn { height:30px; padding:0 12px; border-radius:9px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.18)); background:color-mix(in srgb, var(--dsw-alias-bg-layer-3) 56%, transparent); color:var(--dsw-alias-label-primary, #f1f2f5); font:inherit; font-size:12px; cursor:pointer; }
.dgt-btn:hover { background:color-mix(in srgb, var(--dsw-alias-bg-layer-3) 82%, transparent); }
.dgt-actions { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px 16px; }
.dgt-note { font-size:11.5px; line-height:18px; color:var(--dsw-alias-label-secondary, #a6a8b4); }
.dgt-modes { display:flex; flex-direction:column; gap:7px; margin-top:2px; }
.dgt-mode { display:flex; align-items:flex-start; gap:10px; width:100%; padding:9px 11px; text-align:left; border-radius:11px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.14)); background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) 18%, transparent); color:var(--dsw-alias-label-primary, #f1f2f5); font:inherit; cursor:pointer; transition:background-color .16s ease, border-color .16s ease, box-shadow .16s ease; }
.dgt-mode:hover { background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) 30%, transparent); border-color:var(--dsw-alias-border-l3, rgba(255,255,255,.22)); }
.dgt-mode.is-active { border-color:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 70%, transparent); background:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 11%, transparent); box-shadow:inset 0 1px 0 rgba(255,255,255,.14); }
.dgt-mode:focus-visible { outline:2px solid var(--dsw-alias-brand-primary, #8b7cf6); outline-offset:2px; }
.dgt-mode-dot { position:relative; flex:none; width:14px; height:14px; margin-top:3px; border-radius:50%; border:1.5px solid var(--dsw-alias-border-l3, rgba(255,255,255,.3)); }
.dgt-mode.is-active .dgt-mode-dot { border-color:var(--dsw-alias-brand-primary, #8b7cf6); }
.dgt-mode.is-active .dgt-mode-dot::after { content:""; position:absolute; inset:2.5px; border-radius:50%; background:var(--dsw-alias-brand-primary, #8b7cf6); }
.dgt-mode-body { display:flex; flex-direction:column; gap:1px; min-width:0; }
.dgt-mode-title { font-size:12.5px; line-height:18px; font-weight:600; color:var(--dsw-alias-label-primary, #f1f2f5); }
.dgt-mode-hint { font-size:11.5px; line-height:17px; color:var(--dsw-alias-label-secondary, #a6a8b4); }
.dgt-presets { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:9px; margin-top:4px; }
.dgt-preset { display:flex; flex-direction:column; gap:4px; min-width:0; }
.dgt-preset-btn { position:relative; display:flex; flex-direction:column; padding:0; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.14)); border-radius:12px; background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) 22%, transparent); overflow:hidden; cursor:pointer; font:inherit; color:var(--dsw-alias-label-primary, #f1f2f5); text-align:left; transition:border-color .16s ease, box-shadow .16s ease, transform .16s ease; }
.dgt-preset-btn:hover { border-color:var(--dsw-alias-border-l3, rgba(255,255,255,.26)); transform:translateY(-1px); }
.dgt-preset-btn.is-active { border-color:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 72%, transparent); box-shadow:0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 60%, transparent), 0 10px 24px -18px rgba(0,0,0,.5); }
.dgt-preset-scene { position:relative; display:block; width:100%; height:52px; overflow:hidden; background:linear-gradient(135deg, var(--sw-b1, #1d2d57) 0%, var(--sw-b2, #3f2a60) 48%, var(--sw-b3, #133f3d) 100%); }
.dgt-preset-scene::before { content:""; position:absolute; inset:-22%; background:radial-gradient(circle at 12% 18%, var(--sw-g1, #4b79ff), transparent 41%), radial-gradient(circle at 88% 84%, var(--sw-g2, #b058ff), transparent 44%), radial-gradient(circle at 78% 8%, var(--sw-g3, #1ec4b8), transparent 42%), radial-gradient(circle at 8% 94%, var(--sw-g4, #ff895e), transparent 40%); filter:blur(7px); }
.dgt-preset-scene::after { content:""; position:absolute; inset:9px 10px 7px; border-radius:8px; border:1px solid rgba(255,255,255,.42); background:linear-gradient(135deg, rgba(255,255,255,.14), rgba(255,255,255,.02) 46%); box-shadow:inset 0 1px 0 rgba(255,255,255,.35), 0 6px 14px -10px rgba(0,0,0,.5); }
.dgt-preset-name { display:flex; align-items:center; gap:5px; padding:6px 8px 7px; font-size:11.5px; line-height:16px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dgt-preset-name::before { content:""; width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-border-l3, rgba(255,255,255,.25)); flex:none; }
.dgt-preset-btn.is-active .dgt-preset-name::before { background:var(--dsw-alias-brand-primary, #8b7cf6); box-shadow:0 0 8px var(--dsw-alias-brand-primary, #8b7cf6); }
.dgt-preset-actions { display:flex; gap:4px; justify-content:flex-end; }
.dgt-mini-btn { height:22px; padding:0 7px; border-radius:6px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.14)); background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) 26%, transparent); color:var(--dsw-alias-label-secondary, #a6a8b4); font:inherit; font-size:10.5px; cursor:pointer; }
.dgt-mini-btn:hover { color:var(--dsw-alias-label-primary, #f1f2f5); border-color:var(--dsw-alias-border-l3, rgba(255,255,255,.26)); }
.dgt-mini-btn.dgt-danger:hover { color:#ff9b9b; border-color:rgba(255,120,120,.4); }
.dgt-add-preset { width:100%; margin-top:8px; height:32px; border-radius:9px; border:1px dashed var(--dsw-alias-border-l2, rgba(255,255,255,.2)); background:transparent; color:var(--dsw-alias-label-secondary, #a6a8b4); font:inherit; font-size:12px; cursor:pointer; }
.dgt-add-preset:hover { color:var(--dsw-alias-label-primary, #f1f2f5); border-color:var(--dsw-alias-brand-primary, #8b7cf6); background:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 8%, transparent); }
.dgt-custom-empty { font-size:11.5px; line-height:18px; color:var(--dsw-alias-label-secondary, #a6a8b4); padding:4px 0; }
.dgt-editor { display:flex; flex-direction:column; gap:10px; padding:11px; border-radius:12px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.16)); background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) 16%, transparent); margin-top:8px; }
.dgt-editor-title { font-size:12.5px; line-height:18px; font-weight:600; color:var(--dsw-alias-label-primary, #f1f2f5); }
.dgt-field { display:flex; flex-direction:column; gap:4px; font-size:11px; color:var(--dsw-alias-label-secondary, #a6a8b4); }
.dgt-input { height:30px; border-radius:8px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.18)); background:color-mix(in srgb, var(--dsw-alias-bg-layer-1) 40%, transparent); color:var(--dsw-alias-label-primary, #f1f2f5); font:inherit; font-size:12px; padding:0 9px; outline:none; }
.dgt-input:focus { border-color:var(--dsw-alias-brand-primary, #8b7cf6); }
.dgt-colors { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:8px; }
.dgt-color { display:flex; flex-direction:column; gap:3px; min-width:0; font-size:10.5px; line-height:15px; color:var(--dsw-alias-label-secondary, #a6a8b4); }
.dgt-color input { width:100%; height:28px; padding:0; border-radius:7px; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.18)); background:transparent; cursor:pointer; }
.dgt-editor-preview { position:relative; height:82px; border-radius:10px; overflow:hidden; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.18)); background:linear-gradient(135deg, var(--sw-b1, #1d2d57) 0%, var(--sw-b2, #3f2a60) 48%, var(--sw-b3, #133f3d) 100%); }
.dgt-editor-preview::before { content:""; position:absolute; inset:-24%; background:radial-gradient(circle at 12% 18%, var(--sw-g1, #4b79ff), transparent 42%), radial-gradient(circle at 88% 84%, var(--sw-g2, #b058ff), transparent 44%), radial-gradient(circle at 78% 8%, var(--sw-g3, #1ec4b8), transparent 42%), radial-gradient(circle at 8% 94%, var(--sw-g4, #ff895e), transparent 40%); filter:blur(8px); }
.dgt-editor-preview::after { content:""; position:absolute; inset:12px 16px 9px; border-radius:9px; border:1px solid rgba(255,255,255,.42); background:linear-gradient(135deg, rgba(255,255,255,.14), rgba(255,255,255,.02) 46%); box-shadow:inset 0 1px 0 rgba(255,255,255,.35), 0 8px 18px -12px rgba(0,0,0,.55); }
.dgt-editor-actions { display:flex; gap:8px; justify-content:flex-end; }
.dgt-preset-heading { font-size:11px; line-height:16px; font-weight:600; color:var(--dsw-alias-label-secondary, #a6a8b4); margin:9px 0 5px; }
.dgt-btn-primary { background:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 62%, transparent); border-color:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 74%, white); color:#fff; font-weight:600; }
.dgt-btn-primary:hover { background:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 78%, transparent); }
.dgt-btn-ghost { background:transparent; color:var(--dsw-alias-label-secondary, #a6a8b4); }
.dgt-btn-ghost:hover { background:color-mix(in srgb, var(--dsw-alias-label-primary, #f1f2f5) 8%, transparent); }
@media (max-width: 620px) { .dgt-presets { grid-template-columns:repeat(2, minmax(0,1fr)); } .dgt-colors { grid-template-columns:repeat(2, minmax(0,1fr)); } }

/* whole-window preview: the mock scene + exactly one glass sheet */
.dgt-preview { position:relative; height:186px; border-radius:16px; overflow:hidden; isolation:isolate; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.2)); background:linear-gradient(135deg, var(--dsh-glass-scene-1) 0%, var(--dsh-glass-scene-2) 48%, var(--dsh-glass-scene-3) 100%); }
.dgt-preview::before { content:""; position:absolute; inset:-30%; background:radial-gradient(circle at 12% 18%, color-mix(in srgb, var(--dsh-glass-glow-1) 92%, transparent), transparent 38%), radial-gradient(circle at 88% 84%, color-mix(in srgb, var(--dsh-glass-glow-2) 84%, transparent), transparent 42%), radial-gradient(circle at 78% 8%, color-mix(in srgb, var(--dsh-glass-glow-3) 62%, transparent), transparent 40%), radial-gradient(circle at 8% 94%, color-mix(in srgb, var(--dsh-glass-glow-4) 38%, transparent), transparent 36%); filter:blur(10px); z-index:-1; }
body:not([data-ds-dark-theme]) .dgt-preview { background:linear-gradient(135deg, color-mix(in srgb, var(--dsh-glass-scene-1) 30%, #ffffff) 0%, color-mix(in srgb, var(--dsh-glass-scene-2) 28%, #ffffff) 48%, color-mix(in srgb, var(--dsh-glass-scene-3) 28%, #ffffff) 100%); }
body:not([data-ds-dark-theme]) .dgt-preview::before { background:radial-gradient(circle at 12% 18%, color-mix(in srgb, var(--dsh-glass-glow-1) 55%, #ffffff), transparent 38%), radial-gradient(circle at 88% 84%, color-mix(in srgb, var(--dsh-glass-glow-2) 52%, #ffffff), transparent 42%), radial-gradient(circle at 78% 8%, color-mix(in srgb, var(--dsh-glass-glow-3) 48%, #ffffff), transparent 40%), radial-gradient(circle at 8% 94%, color-mix(in srgb, var(--dsh-glass-glow-4) 46%, #ffffff), transparent 36%); }
.dgt-preview-window { position:absolute; inset:14px; display:flex; overflow:hidden; border-radius:12px; border:1px solid var(--dsh-glass-edge, rgba(255,255,255,.24)); background-color:color-mix(in srgb, var(--dsw-alias-bg-layer-1) calc(var(--dgt-alpha, .48) * 100%), transparent); background-image:linear-gradient(135deg, rgba(255,255,255,.16), rgba(255,255,255,0) 42%); box-shadow:inset 0 1px 0 rgba(255,255,255,.42), 0 18px 40px -22px rgba(0,0,0,.65); -webkit-backdrop-filter:blur(var(--dgt-blur, 28px)) saturate(148%); backdrop-filter:blur(var(--dgt-blur, 28px)) saturate(148%); }
body:not([data-ds-dark-theme]) .dgt-preview-window { background-image:linear-gradient(135deg, rgba(255,255,255,.72), rgba(255,255,255,0) 46%); }
.dgt-preview-side { width:29%; min-width:104px; padding:13px 10px; display:flex; flex-direction:column; gap:8px; border-right:1px solid rgba(255,255,255,.12); }
.dgt-preview-main { flex:1; padding:14px 15px; display:flex; flex-direction:column; gap:8px; }
.dgt-preview-bar { height:6px; border-radius:99px; background:rgba(255,255,255,.36); }
.dgt-preview-bar.dim { background:rgba(255,255,255,.16); }
.dgt-preview-chip { width:42px; height:9px; border-radius:99px; background:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 58%, rgba(255,255,255,.3)); margin-bottom:4px; }
.dgt-preview-row { display:flex; align-items:center; gap:7px; padding:6px 7px; border-radius:8px; background:rgba(255,255,255,.055); }
.dgt-preview-row i { width:7px; height:7px; border-radius:50%; background:rgba(255,255,255,.55); flex:none; }
.dgt-preview-row span { height:5px; flex:1; border-radius:99px; background:rgba(255,255,255,.3); }
.dgt-preview-tray { margin-top:auto; display:flex; align-items:center; gap:8px; padding:8px 9px; border-radius:10px; border:1px solid rgba(255,255,255,.15); background:rgba(255,255,255,.055); }
.dgt-preview-tray b { height:5px; flex:1; border-radius:99px; background:rgba(255,255,255,.27); }
.dgt-preview-tray em { width:16px; height:16px; border-radius:50%; background:rgba(255,255,255,.42); flex:none; }
@media (max-width: 620px) {
  .dgt-slider { width:132px; }
  .dgt-row-control { width:100%; justify-content:flex-start; }
  .dgt-preview { height:158px; }
}
`;

    const DICTIONARIES = {
      zh: {
        nav: '毛玻璃主题',
        title: '毛玻璃主题',
        intro:
          '把整个 DSH 窗口做成一块平滑、干净的静态毛玻璃：整窗共用同一层底色、柔光高光与亮边，背景是通透的蓝紫青色场——和上面的预览一致，没有颗粒噪点；整窗材质只绘制一次，不再逐像素实时模糊。侧栏、顶栏、输入区和卡片只用细线轻轻分隔，不再各自套玻璃边框。只改材质、不定义配色，也不触碰 Markdown 的文字、表格、代码与语法配色，可与「配色方案」任意组合。',
        enable: '启用整窗毛玻璃',
        enableHint: '关闭后恢复 DSH 原本的框架外观；配色方案与 Markdown 样式不受影响。',
        alpha: '玻璃浓度',
        alphaHint: '整块窗口共用的毛玻璃底色深浅；越低越能透出背后的环境光，文字保持不透明。',
        blur: '浮层 / Dock 局部模糊',
        blurHint: '仅用于底部 Dock、菜单与对话框等浮层的局部模糊；整窗材质是静态的，不会每帧重算。',
        bottomTitle: '底部滚动内容处理',
        bottomHint: '向上滚动会话时，内容进入输入区附近怎么处理。三种方案都保留整窗玻璃，只影响底部过渡；先都做成选项，选定后可以只留一个。',
        bottomA: 'A · 内容渐隐（推荐）',
        bottomAHint: '内容到输入区上方柔和淡出，露出整窗玻璃；输入卡片略实，不再叠字。',
        bottomB: 'B · 底部 Dock 玻璃带',
        bottomBHint: '输入区背后做一条渐入的局部模糊 Dock，内容从后面流过并被模糊。',
        bottomC: 'C · 同色渐隐遮罩',
        bottomCHint: '用接近整窗底色的半透明渐变把内容盖住，输入区最稳，但会有一条柔和色带。',
        titlebar: '顶部标题栏也使用毛玻璃',
        titlebarHint: '仅 Windows 桌面版生效：把最上方「应用 / 编辑」标题栏也融入整窗玻璃；窗口按钮保留。',
        glassPalette: '玻璃配色',
        glassPaletteHint: '只改变整窗背后的环境光色场与预览，不改变 Markdown 配色。内置 6 套；也可以自己调 7 个颜色并保存多套。',
        builtinPresets: '内置配色',
        customPresets: '我的配色',
        presetAurora: '极光蓝紫',
        presetRose: '玫瑰暮光',
        presetMint: '青岚薄荷',
        presetAmber: '琥珀日落',
        presetFrost: '冰蓝星雾',
        presetForest: '森夜极光',
        newPreset: '＋ 新建自定义配色',
        editPreset: '编辑自定义配色',
        newPresetTitle: '新建自定义配色',
        editPresetTitle: '编辑自定义配色',
        customEmpty: '还没有自定义配色。点「新建自定义配色」，挑一组底色和光斑保存下来。',
        edit: '编辑',
        delete: '删除',
        cancel: '取消',
        savePreset: '保存并应用',
        presetName: '配色名称',
        presetNamePlaceholder: '例如：海盐苏打',
        colorsTitle: '底色与光斑',
        colorBase1: '底色 · 起点',
        colorBase2: '底色 · 中段',
        colorBase3: '底色 · 终点',
        colorGlow1: '光斑 · 左上',
        colorGlow2: '光斑 · 右下',
        colorGlow3: '光斑 · 右上',
        colorGlow4: '光斑 · 左下',
        presetDefaultName: '自定义配色',
        preview: '整窗预览',
        reset: '恢复默认',
        resetHint: '恢复默认（浓度 48% · 模糊 28px）',
        current: '当前',
        stateOn: '开启',
        stateOff: '已关闭',
        note: '仅样式：不写入 DSH 安装目录，不修改会话或 Markdown 内容。偏好保存在本机浏览器。',
      },
      en: {
        nav: 'Glass theme',
        title: 'Frosted glass theme',
        intro:
          'Turns the whole DSH window into one smooth, clean static glass sheet: a single tint, soft sheen and rim across the entire window, over a luminous blue–violet–teal field just like the preview above — no grain or speckle. The window sheet is painted once rather than re-blurred pixel by pixel every frame. Only fine hairlines separate the sidebar, header, composer and cards — no per-module glass. Frame material only, no colour palette, and Markdown text, tables, code and syntax colours stay untouched, so it combines with any Colour scheme.',
        enable: 'Enable whole-window frosted glass',
        enableHint: 'Turning this off restores the stock DSH frame; colour schemes and Markdown remain untouched.',
        alpha: 'Glass tint density',
        alphaHint: 'One tint shared by the entire window; lower lets more of the ambient light through. Text stays opaque.',
        blur: 'Local overlay / dock blur',
        blurHint: 'Only for the bottom dock and floating menus/dialogs. The window sheet itself is static and never re-blurred every frame.',
        bottomTitle: 'Bottom scrolling treatment',
        bottomHint: 'How transcript content behaves near the composer as you scroll up. All three keep the single glass sheet; pick the one you like and we can keep just that.',
        bottomA: 'A · Content fade (recommended)',
        bottomAHint: 'Content softly fades out above the composer, revealing the sheet; the composer tray is slightly denser so text never overlaps.',
        bottomB: 'B · Bottom glass dock',
        bottomBHint: 'A softly blurred dock band grows behind the composer; content flows behind it and gets blurred.',
        bottomC: 'C · Tinted fade scrim',
        bottomCHint: 'A translucent sheet-coloured gradient covers content behind the composer; sturdier, with a soft colour band.',
        titlebar: 'Glass titlebar too',
        titlebarHint: 'Windows Desktop only: bring the top “Application / Edit” titlebar into the same glass sheet; native window buttons stay.',
        glassPalette: 'Glass palette',
        glassPaletteHint: 'Changes only the ambient colour field behind the glass and the preview — never the Markdown palette. Six built-ins; tune seven colours and save as many custom presets as you like.',
        builtinPresets: 'Built-in palettes',
        customPresets: 'My palettes',
        presetAurora: 'Aurora',
        presetRose: 'Rose Dusk',
        presetMint: 'Mint Breeze',
        presetAmber: 'Amber Dusk',
        presetFrost: 'Frost Haze',
        presetForest: 'Forest Aurora',
        newPreset: '＋ New custom palette',
        editPreset: 'Edit custom palette',
        newPresetTitle: 'New custom palette',
        editPresetTitle: 'Edit custom palette',
        customEmpty: 'No custom palettes yet. Choose “New custom palette”, pick a base and four glows, then save it here.',
        edit: 'Edit',
        delete: 'Delete',
        cancel: 'Cancel',
        savePreset: 'Save & apply',
        presetName: 'Palette name',
        presetNamePlaceholder: 'e.g. Sea Salt Soda',
        colorsTitle: 'Base & glows',
        colorBase1: 'Base · start',
        colorBase2: 'Base · middle',
        colorBase3: 'Base · end',
        colorGlow1: 'Glow · top-left',
        colorGlow2: 'Glow · bottom-right',
        colorGlow3: 'Glow · top-right',
        colorGlow4: 'Glow · bottom-left',
        presetDefaultName: 'Custom palette',
        preview: 'Whole-window preview',
        reset: 'Restore defaults',
        resetHint: 'Restore defaults (48% tint · 28px blur)',
        current: 'Current',
        stateOn: 'on',
        stateOff: 'off',
        note: 'Styling only: no DSH installation files, notes or Markdown are modified. Preferences stay in this browser.',
      },
    };

    function clampNum(value, fallback, min, max) {
      const num = Number(value);
      if (!Number.isFinite(num)) return fallback;
      return Math.min(max, Math.max(min, Math.round(num)));
    }

    function normalizeHexColor(value, fallback) {
      const raw = typeof value === 'string' ? value.trim() : '';
      return /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : fallback;
    }

    function normalizePresetColors(raw) {
      const src = raw !== null && typeof raw === 'object' ? raw : {};
      const out = {};
      for (const key of PRESET_COLOR_KEYS) out[key] = normalizeHexColor(src[key], AURORA_COLORS[key]);
      return out;
    }

    function normalizeCustomPresets(raw) {
      if (!Array.isArray(raw)) return [];
      const out = [];
      const seen = new Set();
      for (const item of raw.slice(0, 16)) {
        if (item === null || typeof item !== 'object') continue;
        let id = typeof item.id === 'string' ? item.id.trim() : '';
        if (!/^custom-[a-z0-9-]{2,40}$/i.test(id) || seen.has(id)) {
          id = 'custom-' + Math.random().toString(36).slice(2, 10);
        }
        seen.add(id);
        const name = (typeof item.name === 'string' ? item.name.trim() : '').slice(0, 32) || '自定义配色';
        out.push({ id, name, colors: normalizePresetColors(item.colors) });
      }
      return out;
    }

    function allGlassPresets(custom) {
      return GLASS_PRESETS.concat(Array.isArray(custom) ? custom : []);
    }

    function findGlassPreset(id, custom) {
      const list = allGlassPresets(custom);
      return list.find((preset) => preset.id === id) || GLASS_PRESETS[0];
    }

    function presetSwatchVars(colors) {
      const c = normalizePresetColors(colors);
      return {
        '--sw-b1': c.base1,
        '--sw-b2': c.base2,
        '--sw-b3': c.base3,
        '--sw-g1': c.glow1,
        '--sw-g2': c.glow2,
        '--sw-g3': c.glow3,
        '--sw-g4': c.glow4,
      };
    }

    function normalizePrefs(raw) {
      const src = raw !== null && typeof raw === 'object' ? raw : {};
      const glassPresets = normalizeCustomPresets(src.glassPresets);
      const presetIds = new Set(allGlassPresets(glassPresets).map((preset) => preset.id));
      return {
        enabled: src.enabled !== false,
        alpha: clampNum(src.alpha, DEFAULTS.alpha, 24, 85),
        blur: clampNum(src.blur, DEFAULTS.blur, 6, 40),
        bottomMode: BOTTOM_MODES.indexOf(src.bottomMode) >= 0 ? src.bottomMode : DEFAULTS.bottomMode,
        titlebarGlass: src.titlebarGlass !== false,
        glassPresetId: typeof src.glassPresetId === 'string' && presetIds.has(src.glassPresetId) ? src.glassPresetId : DEFAULTS.glassPresetId,
        glassPresets,
      };
    }

    function readPrefsFromCookie() {
      try {
        const match = document.cookie.match(/(?:^|;\s*)dsh\.glass-theme\.prefs\.v1=([^;]*)/);
        if (match !== null && match[1] !== '') return JSON.parse(decodeURIComponent(match[1]));
      } catch (error) {
        /* ignore a malformed or unavailable cookie */
      }
      return null;
    }

    function readPrefs() {
      try {
        const raw = window.localStorage.getItem(PREFS_KEY);
        if (raw !== null) return normalizePrefs(JSON.parse(raw));
      } catch (error) {
        /* fall through to cookie */
      }
      return normalizePrefs(readPrefsFromCookie());
    }

    function writePrefs(prefs) {
      const clean = normalizePrefs(prefs);
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(clean));
      } catch (error) {
        /* private mode */
      }
      try {
        // Cookies survive a change of DSH's localhost port (localStorage does not).
        document.cookie =
          'dsh.glass-theme.prefs.v1=' + encodeURIComponent(JSON.stringify(clean)) +
          '; Max-Age=31536000; Path=/; SameSite=Lax';
      } catch (error) {
        /* cookie unavailable */
      }
      return clean;
    }

    let localeRef = null;
    let waiters = new Set();
    let currentPrefs = normalizePrefs(readPrefs());

    function bump() {
      for (const waiter of Array.from(waiters)) {
        try { waiter(); } catch (error) { /* one listener must not break others */ }
      }
    }

    function ensureStyle() {
      if (typeof document === 'undefined' || document.head === null) return;
      const existing = document.getElementById(STYLE_ID);
      if (existing !== null) {
        if (existing.textContent !== CSS) existing.textContent = CSS;
        return;
      }
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    /** Ask the Windows Desktop preload to re-read its titlebar probe (no-op in a browser). */
    function notifyNativeTitlebar() {
      try {
        if (typeof document !== 'undefined' && document.body && document.body.style) {
          document.body.style.setProperty('--dsh-glass-probe', String(Date.now()));
        }
      } catch (error) {
        /* desktop probe is optional */
      }
    }

    /**
     * Bottom treatments exist only while the glass theme is enabled.
     *
     * Perf design:
     *  - A's mask-position is driven by a CSS scroll-driven animation on the viewArea
     *    (compositor-side, no JS style writes per scroll frame). JS only maintains the
     *    mask image/size when the button-safe gap or composer height changes.
     *  - No inherited CSS variables are written on <html>; B/C's gap is scoped to the
     *    small composerSeat subtree and A's mask is an inline style on the viewArea.
     *  - The control scan (214 buttons in a long conversation) runs once after scroll
     *    settles, on apply/resize, and never per frame. While scrolling down the band
     *    immediately collapses to a safe 8px so action buttons cannot enter it; when
     *    scrolling stops the full button-aware gap is restored once.
     *  - Listeners + the bottom-panel title guard exist only while the theme is on and
     *    are removed (with native title restored) on disable/teardown.
     */
    let fadeListenersInstalled = false;
    let fadeTimeoutId = 0;
    let fadeSettleId = 0;
    let fadeScrollTop = 0;
    let fadeCollapsed = false;
    let fadeOnScroll = null;
    let fadeOnResize = null;
    let fadeContentObserver = null;
    let fadeMutationObserver = null;
    let fadeObservedViewArea = null;
    let fadeResizeFirstCallback = false;
    let fadeContentDirty = false;
    let maskedViewArea = null;
    let gapSeat = null;
    let lastMaskImage = '';
    let lastMaskSize = '';
    let lastMaskPosition = '';
    let lastMaskEnd = '';
    let lastBottomGap = '';
    const FADE_SETTLE_MS = 140;
    const MASK_PROPS = ['-webkit-mask-image', 'mask-image', '-webkit-mask-size', 'mask-size', '-webkit-mask-position', 'mask-position', '--dsh-glass-mask-end'];

    function clearMaskedViewArea() {
      if (fadeContentObserver !== null) {
        try { fadeContentObserver.disconnect(); } catch (error) { /* observer is optional */ }
        fadeContentObserver = null;
      }
      if (fadeMutationObserver !== null) {
        try { fadeMutationObserver.disconnect(); } catch (error) { /* observer is optional */ }
        fadeMutationObserver = null;
      }
      fadeObservedViewArea = null;
      fadeResizeFirstCallback = false;
      fadeContentDirty = false;
      if (maskedViewArea === null) return;
      for (const prop of MASK_PROPS) maskedViewArea.style.removeProperty(prop);
      maskedViewArea = null;
      lastMaskImage = '';
      lastMaskSize = '';
      lastMaskPosition = '';
      lastMaskEnd = '';
    }
    function clearGapSeat() {
      if (gapSeat === null) return;
      gapSeat.style.removeProperty('--dsh-glass-bottom-gap');
      gapSeat = null;
      lastBottomGap = '';
    }
    function clearConversationFadeGeometry() {
      clearMaskedViewArea();
      clearGapSeat();
    }

    /**
     * Full measurement (after a scroll settles / on apply / on resize): scan content
     * controls once and derive the button-safe gap. quickGap=8 is used while scrolling
     * down, without any scan, so action buttons never enter the band.
     */
    function updateConversationFade(quickGap) {
      try {
        if (typeof document === 'undefined' || document.documentElement === null) return;
        if (!currentPrefs.enabled) {
          clearConversationFadeGeometry();
          return;
        }
        const body = document.querySelector('[data-conversation-content] [class*="_scrollBody"]');
        if (body === null) {
          clearConversationFadeGeometry();
          return;
        }
        const rect = body.getBoundingClientRect();
        const height = body.clientHeight;
        if (rect.height < 1 || height < 1) return;
        fadeScrollTop = body.scrollTop;
        const mode = currentPrefs.bottomMode;
        const composerCard = body.querySelector('[class*="_composerStack"] [class*="_card"]') || body.querySelector('[class*="_composerSeat"]');
        if (composerCard === null) return;
        let composerTop = composerCard.getBoundingClientRect().top;
        composerTop = Math.min(rect.bottom, Math.max(rect.top, composerTop));
        let gap;
        if (typeof quickGap === 'number') {
          gap = quickGap;
        } else {
          let lowestBottom = -1;
          const controls = body.querySelectorAll('button, [role="button"]');
          for (let i = 0; i < controls.length; i += 1) {
            const el = controls[i];
            const cls = typeof el.className === 'string' ? el.className : '';
            const aria = el.getAttribute('aria-label') || el.getAttribute('title') || '';
            // Floating jump controls must not shrink the fade gap; message action rows and
            // other content controls (copy / like / dislike / branch, diff-card buttons…)
            // must stay crisp.
            if (/toBottom|_mark|markActive|markUnloaded/i.test(cls) || /回到底部|跳转到第|加载并跳转到/.test(aria)) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) continue;
            if (r.top < rect.top - 2 || r.bottom > composerTop + 1) continue;
            if (r.bottom > lowestBottom) lowestBottom = r.bottom;
          }
          if (lowestBottom > 0) gap = (composerTop - lowestBottom) / 2;
          else gap = mode === 'a' ? 100 : 72;
        }
        gap = Math.max(0, Math.min(120, gap));
        const composerOffset = Math.max(0, Math.round(rect.bottom - composerTop));
        if (mode === 'a') {
          clearGapSeat();
          const viewArea = body.querySelector('[class*="_viewArea"]');
          if (viewArea === null) {
            clearMaskedViewArea();
            return;
          }
          if (maskedViewArea !== viewArea) {
            clearMaskedViewArea();
            maskedViewArea = viewArea;
          }
          observeFadeContent(viewArea);
          const fadeEnd = Math.max(0, height - composerOffset - 2);
          const fadeStart = Math.max(0, Math.min(fadeEnd, height - composerOffset - gap));
          const maskImage = 'linear-gradient(to bottom, #000 0px, #000 ' + fadeStart.toFixed(1) + 'px, transparent ' + fadeEnd.toFixed(1) + 'px, transparent 100%)';
          const maskSize = '100% ' + height + 'px';
          const maskPosition = '0px ' + body.scrollTop + 'px';
          if (maskImage !== lastMaskImage) {
            viewArea.style.setProperty('-webkit-mask-image', maskImage, 'important');
            viewArea.style.setProperty('mask-image', maskImage, 'important');
            lastMaskImage = maskImage;
          }
          if (maskSize !== lastMaskSize) {
            viewArea.style.setProperty('-webkit-mask-size', maskSize, 'important');
            viewArea.style.setProperty('mask-size', maskSize, 'important');
            lastMaskSize = maskSize;
          }
          // The viewArea is usually taller than the scroll viewport (it stops at the
          // composer top), so a 0→100% scroll-driven mask would align its bottom to the
          // composer top at max scroll: the viewport-sized gradient then sits
          // composerOffset px too high, hiding the last lines above the composer.
          // mask y% moves the mask by (viewAreaHeight - maskHeight) * y%, so compute the
          // exact end percentage that gives the needed max travel (= maxScrollTop).
          const viewAreaHeight = viewArea.getBoundingClientRect().height;
          const maxScroll = Math.max(0, body.scrollHeight - height);
          const maskTravel = viewAreaHeight - height;
          let maskEnd = '100%';
          if (Math.abs(maskTravel) > 0.5) maskEnd = ((maxScroll / maskTravel) * 100).toFixed(3) + '%';
          else if (maxScroll < 0.5) maskEnd = '0%';
          if (maskEnd !== lastMaskEnd) {
            viewArea.style.setProperty('--dsh-glass-mask-end', maskEnd);
            lastMaskEnd = maskEnd;
          }
          if (!SCROLL_TIMELINE_SUPPORTED && maskPosition !== lastMaskPosition) {
            // Fallback for Chromium builds without CSS scroll-driven animations:
            // keep the mask viewport-pinned from JS, still only on the viewArea.
            viewArea.style.setProperty('-webkit-mask-position', maskPosition, 'important');
            viewArea.style.setProperty('mask-position', maskPosition, 'important');
            lastMaskPosition = maskPosition;
          }
          return;
        }
        // modes B/C: the dock/scrim pseudo-element is positioned by a gap variable
        // scoped to the small composerSeat subtree (never the document root).
        clearMaskedViewArea();
        const seat = body.querySelector('[class*="_composerSeat"]');
        if (seat === null) {
          clearGapSeat();
          return;
        }
        if (gapSeat !== seat) {
          clearGapSeat();
          gapSeat = seat;
        }
        const gapValue = gap.toFixed(1) + 'px';
        if (gapValue !== lastBottomGap) {
          gapSeat.style.setProperty('--dsh-glass-bottom-gap', gapValue);
          lastBottomGap = gapValue;
        }
      } catch (error) {
        /* no conversation is open */
      }
    }

    /**
     * Scroll events do not measure anything. The compositor moves A's mask via the
     * scroll-driven animation. On downward scroll the band collapses to 8px once so
     * action buttons can never enter the fade; after 140ms of quiet the full gap is
     * measured once. Scrolling up leaves the band alone (buttons move away from it).
     */
    function scheduleFadeSettle() {
      if (fadeSettleId !== 0) clearTimeout(fadeSettleId);
      fadeSettleId = setTimeout(() => {
        fadeSettleId = 0;
        fadeCollapsed = false;
        fadeContentDirty = false;
        if (currentPrefs.enabled) updateConversationFade();
      }, FADE_SETTLE_MS);
    }

    /**
     * Streaming answers grow the viewArea every frame. The observer only resets
     * the settle timer, so repeated scroll-induced "collapse → full button scan
     * → expand" cycles mid-stream are avoided and the full scan runs once after
     * content growth actually stops. The settled visual gap stays identical.
     */
    function observeFadeContent(viewArea) {
      if (typeof ResizeObserver !== 'function' || viewArea === null || viewArea === undefined) return;
      if (fadeObservedViewArea === viewArea && fadeContentObserver !== null) return;
      if (fadeContentObserver !== null) {
        try { fadeContentObserver.disconnect(); } catch (error) { /* observer is optional */ }
      }
      if (fadeMutationObserver !== null) {
        try { fadeMutationObserver.disconnect(); } catch (error) { /* observer is optional */ }
        fadeMutationObserver = null;
      }
      fadeObservedViewArea = viewArea;
      fadeResizeFirstCallback = true;
      try {
        fadeContentObserver = new ResizeObserver(() => {
          if (!currentPrefs.enabled) return;
          if (fadeContentDirty) return;
          if (fadeResizeFirstCallback) {
            fadeResizeFirstCallback = false;
            return;
          }
          scheduleFadeSettle();
        });
        fadeContentObserver.observe(viewArea);
        if (typeof MutationObserver === 'function') {
          fadeMutationObserver = new MutationObserver(() => {
            if (!currentPrefs.enabled) return;
            fadeContentDirty = true;
            scheduleFadeSettle();
          });
          fadeMutationObserver.observe(viewArea, { subtree: true, childList: true, characterData: true });
        }
      } catch (error) {
        fadeContentObserver = null;
        fadeMutationObserver = null;
        fadeObservedViewArea = null;
      }
    }

    function onConversationScroll() {
      if (!currentPrefs.enabled || typeof document === 'undefined') return;
      const body = document.querySelector('[data-conversation-content] [class*="_scrollBody"]');
      if (body === null) return;
      const top = body.scrollTop;
      const down = top > fadeScrollTop + 1;
      fadeScrollTop = top;
      if (!SCROLL_TIMELINE_SUPPORTED && currentPrefs.bottomMode === 'a' && maskedViewArea !== null) {
        maskedViewArea.style.setProperty('-webkit-mask-position', '0px ' + top + 'px', 'important');
        maskedViewArea.style.setProperty('mask-position', '0px ' + top + 'px', 'important');
      }
      if (down && !fadeCollapsed) {
        fadeCollapsed = true;
        updateConversationFade(8);
      }
      if (fadeContentDirty) return;
      scheduleFadeSettle();
    }
    function ensureConversationFadeListeners() {
      if (!currentPrefs.enabled || fadeListenersInstalled || typeof document === 'undefined') return;
      fadeListenersInstalled = true;
      try {
        fadeOnScroll = onConversationScroll;
        fadeOnResize = () => {
          if (currentPrefs.enabled) updateConversationFade();
        };
        document.addEventListener('scroll', fadeOnScroll, true);
        if (typeof window !== 'undefined') window.addEventListener('resize', fadeOnResize, { passive: true });
      } catch (error) {
        /* listeners are only an optimisation */
      }
    }
    function stopConversationFade() {
      if (fadeSettleId !== 0) {
        clearTimeout(fadeSettleId);
        fadeSettleId = 0;
      }
      fadeCollapsed = false;
      fadeScrollTop = 0;
      if (fadeTimeoutId !== 0) {
        clearTimeout(fadeTimeoutId);
        fadeTimeoutId = 0;
      }
      if (fadeListenersInstalled && typeof document !== 'undefined') {
        if (fadeOnScroll !== null) document.removeEventListener('scroll', fadeOnScroll, true);
        if (typeof window !== 'undefined' && fadeOnResize !== null) window.removeEventListener('resize', fadeOnResize);
      }
      fadeListenersInstalled = false;
      fadeOnScroll = null;
      fadeOnResize = null;
      clearConversationFadeGeometry();
    }

    /**
     * The bottom-panel toggle carries both a DSH custom tooltip (aria-label) and a native
     * title. While the glass theme is on the native browser tooltip would show up as a
     * second, unstyled label next to our glass tooltip, so strip the redundant title
     * on hover and restore it when the theme is switched off / unloaded.
     */
    const NATIVE_BOTTOM_TITLE_SELECTOR = '[data-dsh-bottom-toggle], button[title][aria-label*="底部面板"]';
    let nativeTitleGuardInstalled = false;
    let nativeTitlePointerHandler = null;
    let nativeTitleObserver = null;
    function stripNativeBottomTitle(el) {
      if (el === null || typeof el.getAttribute !== 'function') return;
      const title = el.getAttribute('title');
      if (!title) return;
      el.setAttribute('data-dsh-glass-native-title', title);
      el.removeAttribute('title');
    }
    function installNativeBottomTitleGuard() {
      if (nativeTitleGuardInstalled || typeof document === 'undefined') return;
      nativeTitleGuardInstalled = true;
      try {
        nativeTitlePointerHandler = (event) => {
          const target = event.target;
          if (target === null || typeof target.closest !== 'function') return;
          stripNativeBottomTitle(target.closest(NATIVE_BOTTOM_TITLE_SELECTOR));
        };
        document.addEventListener('pointerover', nativeTitlePointerHandler, true);
        if (typeof document.querySelectorAll === 'function') {
          const els = document.querySelectorAll(NATIVE_BOTTOM_TITLE_SELECTOR);
          for (let i = 0; i < els.length; i += 1) stripNativeBottomTitle(els[i]);
        }
        if (typeof MutationObserver === 'function' && document.body) {
          nativeTitleObserver = new MutationObserver(() => {
            if (typeof document.querySelectorAll !== 'function') return;
            const els = document.querySelectorAll(NATIVE_BOTTOM_TITLE_SELECTOR);
            for (let i = 0; i < els.length; i += 1) stripNativeBottomTitle(els[i]);
          });
          nativeTitleObserver.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['title'] });
        }
      } catch (error) {
        /* optional progressive enhancement */
      }
    }
    function removeNativeBottomTitleGuard() {
      try {
        if (typeof document !== 'undefined') {
          if (nativeTitleObserver !== null) {
            nativeTitleObserver.disconnect();
            nativeTitleObserver = null;
          }
          if (nativeTitleGuardInstalled && nativeTitlePointerHandler !== null && typeof document.removeEventListener === 'function') {
            document.removeEventListener('pointerover', nativeTitlePointerHandler, true);
          }
          if (typeof document.querySelectorAll === 'function') {
            const els = document.querySelectorAll('[data-dsh-glass-native-title]');
            for (let i = 0; i < els.length; i += 1) {
              const el = els[i];
              const title = el.getAttribute('data-dsh-glass-native-title');
              el.removeAttribute('data-dsh-glass-native-title');
              if (title !== null && !el.hasAttribute('title')) el.setAttribute('title', title);
            }
          }
        }
      } catch (error) {
        /* optional progressive enhancement */
      }
      nativeTitleGuardInstalled = false;
      nativeTitlePointerHandler = null;
    }

    function applyTheme() {
      if (typeof document === 'undefined' || document.documentElement === null) return;
      const html = document.documentElement;
      const palette = findGlassPreset(currentPrefs.glassPresetId, currentPrefs.glassPresets).colors;
      html.style.setProperty('--dsh-glass-scene-1', palette.base1);
      html.style.setProperty('--dsh-glass-scene-2', palette.base2);
      html.style.setProperty('--dsh-glass-scene-3', palette.base3);
      html.style.setProperty('--dsh-glass-glow-1', palette.glow1);
      html.style.setProperty('--dsh-glass-glow-2', palette.glow2);
      html.style.setProperty('--dsh-glass-glow-3', palette.glow3);
      html.style.setProperty('--dsh-glass-glow-4', palette.glow4);
      if (currentPrefs.enabled) {
        html.setAttribute('data-dsh-glass-theme', 'on');
        html.setAttribute('data-dsh-glass-bottom', currentPrefs.bottomMode);
        if (currentPrefs.titlebarGlass) html.setAttribute('data-dsh-glass-titlebar', 'on');
        else html.removeAttribute('data-dsh-glass-titlebar');
        html.style.setProperty('--dsh-glass-alpha', String(currentPrefs.alpha / 100));
        html.style.setProperty('--dsh-glass-blur', currentPrefs.blur + 'px');
      } else {
        html.removeAttribute('data-dsh-glass-theme');
        html.removeAttribute('data-dsh-glass-bottom');
        html.removeAttribute('data-dsh-glass-titlebar');
        html.style.removeProperty('--dsh-glass-alpha');
        html.style.removeProperty('--dsh-glass-blur');
      }
      if (currentPrefs.enabled) installNativeBottomTitleGuard();
      else removeNativeBottomTitleGuard();
      notifyNativeTitlebar();
      if (currentPrefs.enabled) {
        ensureConversationFadeListeners();
        updateConversationFade();
        if (fadeTimeoutId !== 0) clearTimeout(fadeTimeoutId);
        if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
          fadeTimeoutId = window.setTimeout(() => {
            fadeTimeoutId = 0;
            if (currentPrefs.enabled) updateConversationFade();
          }, 450);
        }
      } else {
        stopConversationFade();
      }
    }

    function setPrefs(patch) {
      currentPrefs = writePrefs({ ...currentPrefs, ...patch });
      applyTheme();
      bump();
    }

    function resetPrefs() {
      currentPrefs = writePrefs({ ...DEFAULTS });
      applyTheme();
      bump();
    }

    // Small read/test seam for the settings page and self-check; not used by DSH.
    if (typeof window !== 'undefined') {
      window.__DSH_GLASS_THEME__ = {
        getPrefs: () => ({ ...currentPrefs }),
        readPrefs,
        setPrefs,
        resetPrefs,
        defaults: { ...DEFAULTS },
      };
    }

    function useDictionaries() {
      const t = localeRef !== null ? localeRef.bind(LOCALE_NS) : (key) => key;
      return t;
    }

    function SectionIcon({ size }) {
      const px = typeof size === 'number' ? size : 16;
      return h(
        'svg',
        { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 4 }),
        h('path', { d: 'M3.5 15.5c4.2 0 5.2-6.5 9-6.5 2.8 0 3.1 4.7 8 4.7' }),
        h('path', { d: 'M7.5 8.5h4', opacity: '.75' }),
      );
    }

    function Preview({ alpha, blur }) {
      const t = useDictionaries();
      return h('div', { className: 'dgt-card' },
        h('div', { className: 'dgt-row', style: { paddingTop: 0 } },
          h('div', { className: 'dgt-row-text' },
            h('div', { className: 'dgt-row-title' }, t('preview')),
          ),
        ),
        h('div', {
          className: 'dgt-preview',
          'aria-label': t('preview'),
          style: { '--dgt-alpha': String(alpha / 100), '--dgt-blur': blur + 'px' },
        },
          h('div', { className: 'dgt-preview-window' },
            h('div', { className: 'dgt-preview-side' },
              h('div', { className: 'dgt-preview-chip' }),
              ...[0, 1, 2, 3].map((i) => h('div', { className: 'dgt-preview-row', key: i }, h('i'), h('span'), h('span', { style: { flex: 'none', width: 14 } }))),
            ),
            h('div', { className: 'dgt-preview-main' },
              h('div', { className: 'dgt-preview-bar', style: { width: '42%', height: 9 } }),
              h('div', { className: 'dgt-preview-bar dim', style: { width: '76%' } }),
              h('div', { className: 'dgt-preview-bar dim', style: { width: '62%' } }),
              h('div', { className: 'dgt-preview-bar', style: { width: '34%', height: 9, marginTop: 6 } }),
              h('div', { className: 'dgt-preview-bar dim', style: { width: '84%' } }),
              h('div', { className: 'dgt-preview-tray' }, h('b'), h('em')),
            ),
          ),
        ),
      );
    }

    function GlassThemePage() {
      const [, force] = React.useState(0);
      const [editor, setEditor] = React.useState(null);
      React.useEffect(() => {
        const waiter = () => force((value) => value + 1);
        waiters.add(waiter);
        const offLocale = localeRef !== null && typeof localeRef.subscribe === 'function' ? localeRef.subscribe(waiter) : null;
        return () => {
          waiters.delete(waiter);
          if (typeof offLocale === 'function') offLocale();
        };
      }, []);
      const t = useDictionaries();
      const prefs = currentPrefs;
      const customPresets = prefs.glassPresets || [];
      const presetLabel = (preset) => {
        if (GLASS_PRESETS.some((item) => item.id === preset.id)) {
          const key = 'preset' + preset.id.charAt(0).toUpperCase() + preset.id.slice(1);
          return t(key);
        }
        return preset.name;
      };
      const startNewPreset = () => {
        const base = findGlassPreset(prefs.glassPresetId, customPresets).colors;
        setEditor({ id: null, name: t('presetDefaultName') + ' ' + (customPresets.length + 1), colors: { ...base } });
      };
      const startEditPreset = (preset) => setEditor({ id: preset.id, name: preset.name, colors: { ...preset.colors } });
      const savePresetDraft = () => {
        if (editor === null) return;
        const name = String(editor.name || '').trim().slice(0, 32) || t('presetDefaultName');
        const colors = normalizePresetColors(editor.colors);
        let savedId = editor.id;
        let next;
        if (savedId !== null) {
          next = customPresets.map((preset) => (preset.id === savedId ? { ...preset, name, colors } : preset));
        } else {
          savedId = 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
          next = customPresets.concat([{ id: savedId, name, colors }]);
        }
        setPrefs({ glassPresets: next, glassPresetId: savedId });
        setEditor(null);
      };
      const deletePreset = (preset) => {
        const next = customPresets.filter((item) => item.id !== preset.id);
        const patch = { glassPresets: next };
        if (prefs.glassPresetId === preset.id) patch.glassPresetId = 'aurora';
        if (editor !== null && editor.id === preset.id) setEditor(null);
        setPrefs(patch);
      };
      const renderPreset = (preset, custom) => {
        const active = prefs.glassPresetId === preset.id;
        return h('div', { className: 'dgt-preset', key: preset.id },
          h('button', {
            type: 'button',
            className: 'dgt-preset-btn' + (active ? ' is-active' : ''),
            'aria-pressed': active ? 'true' : 'false',
            onClick: () => setPrefs({ glassPresetId: preset.id }),
          },
            h('span', { className: 'dgt-preset-scene', style: presetSwatchVars(preset.colors) }),
            h('span', { className: 'dgt-preset-name' }, presetLabel(preset)),
          ),
          custom ? h('div', { className: 'dgt-preset-actions' },
            h('button', { type: 'button', className: 'dgt-mini-btn', onClick: () => startEditPreset(preset) }, t('edit')),
            h('button', { type: 'button', className: 'dgt-mini-btn dgt-danger', onClick: () => deletePreset(preset) }, t('delete')),
          ) : null,
        );
      };
      return h('div', { className: 'dgt-page', 'data-dsh-glass-settings': 'true' },
        h('div', { className: 'dgt-hero' },
          h('div', { className: 'dgt-hero-icon' }, h(SectionIcon, { size: 20 })),
          h('div', null,
            h('h2', { className: 'dgt-title' }, t('title')),
            h('div', { className: 'dgt-sub' }, t('intro')),
          ),
        ),
        h(Preview, { alpha: prefs.alpha, blur: prefs.blur }),
        h('div', { className: 'dgt-card' },
          h('div', { className: 'dgt-row', style: { paddingTop: 0 } },
            h('div', { className: 'dgt-row-text' },
              h('div', { className: 'dgt-row-title' }, t('glassPalette')),
              h('div', { className: 'dgt-row-hint' }, t('glassPaletteHint')),
            ),
          ),
          h('div', { className: 'dgt-preset-heading' }, t('builtinPresets')),
          h('div', { className: 'dgt-presets' }, GLASS_PRESETS.map((preset) => renderPreset(preset, false))),
          h('div', { className: 'dgt-preset-heading' }, t('customPresets')),
          customPresets.length === 0
            ? h('div', { className: 'dgt-custom-empty' }, t('customEmpty'))
            : h('div', { className: 'dgt-presets' }, customPresets.map((preset) => renderPreset(preset, true))),
          h('button', { type: 'button', className: 'dgt-add-preset', onClick: startNewPreset }, t('newPreset')),
          editor === null ? null : h('div', { className: 'dgt-editor' },
            h('div', { className: 'dgt-editor-title' }, t(editor.id === null ? 'newPresetTitle' : 'editPresetTitle')),
            h('label', { className: 'dgt-field' }, t('presetName'),
              h('input', {
                className: 'dgt-input',
                type: 'text',
                value: editor.name,
                maxLength: 32,
                placeholder: t('presetNamePlaceholder'),
                onChange: (event) => setEditor({ ...editor, name: event.target.value }),
              }),
            ),
            h('div', { className: 'dgt-field' }, t('colorsTitle'),
              h('div', { className: 'dgt-colors' },
                ...PRESET_COLOR_FIELDS.map(([key, labelKey]) =>
                  h('label', { className: 'dgt-color', key },
                    h('span', null, t(labelKey)),
                    h('input', {
                      type: 'color',
                      value: editor.colors[key],
                      onChange: (event) => setEditor({ ...editor, colors: { ...editor.colors, [key]: event.target.value } }),
                    }),
                  ),
                ),
              ),
            ),
            h('div', { className: 'dgt-editor-preview', style: presetSwatchVars(editor.colors) }),
            h('div', { className: 'dgt-editor-actions' },
              h('button', { type: 'button', className: 'dgt-btn dgt-btn-ghost', onClick: () => setEditor(null) }, t('cancel')),
              h('button', { type: 'button', className: 'dgt-btn dgt-btn-primary', onClick: savePresetDraft }, t('savePreset')),
            ),
          ),
        ),
        h('div', { className: 'dgt-card' },
          h('div', { className: 'dgt-row' },
            h('div', { className: 'dgt-row-text' },
              h('div', { className: 'dgt-row-title' }, t('enable')),
              h('div', { className: 'dgt-row-hint' }, t('enableHint')),
            ),
            h('div', { className: 'dgt-row-control' },
              h('button', {
                type: 'button',
                className: 'dgt-switch',
                role: 'switch',
                'aria-checked': prefs.enabled ? 'true' : 'false',
                'aria-label': t('enable'),
                onClick: () => setPrefs({ enabled: !prefs.enabled }),
              }),
            ),
          ),
          h('div', { className: 'dgt-row' },
            h('div', { className: 'dgt-row-text' },
              h('div', { className: 'dgt-row-title' }, t('alpha')),
              h('div', { className: 'dgt-row-hint' }, t('alphaHint')),
            ),
            h('div', { className: 'dgt-row-control' },
              h('input', {
                type: 'range',
                className: 'dgt-slider',
                min: 24,
                max: 85,
                step: 1,
                value: prefs.alpha,
                'aria-label': t('alpha'),
                onChange: (event) => setPrefs({ alpha: clampNum(event.target.value, DEFAULTS.alpha, 24, 85) }),
              }),
              h('span', { className: 'dgt-value' }, prefs.alpha + '%'),
            ),
          ),
          h('div', { className: 'dgt-row' },
            h('div', { className: 'dgt-row-text' },
              h('div', { className: 'dgt-row-title' }, t('blur')),
              h('div', { className: 'dgt-row-hint' }, t('blurHint')),
            ),
            h('div', { className: 'dgt-row-control' },
              h('input', {
                type: 'range',
                className: 'dgt-slider',
                min: 6,
                max: 40,
                step: 1,
                value: prefs.blur,
                'aria-label': t('blur'),
                onChange: (event) => setPrefs({ blur: clampNum(event.target.value, DEFAULTS.blur, 6, 40) }),
              }),
              h('span', { className: 'dgt-value' }, prefs.blur + 'px'),
            ),
          ),
          h('div', { className: 'dgt-row' },
            h('div', { className: 'dgt-row-text' },
              h('div', { className: 'dgt-row-title' }, t('titlebar')),
              h('div', { className: 'dgt-row-hint' }, t('titlebarHint')),
            ),
            h('div', { className: 'dgt-row-control' },
              h('button', {
                type: 'button',
                className: 'dgt-switch',
                role: 'switch',
                'aria-checked': prefs.titlebarGlass ? 'true' : 'false',
                'aria-label': t('titlebar'),
                onClick: () => setPrefs({ titlebarGlass: !prefs.titlebarGlass }),
              }),
            ),
          ),
        ),
        h('div', { className: 'dgt-card' },
          h('div', { className: 'dgt-row', style: { paddingTop: 0 } },
            h('div', { className: 'dgt-row-text' },
              h('div', { className: 'dgt-row-title' }, t('bottomTitle')),
              h('div', { className: 'dgt-row-hint' }, t('bottomHint')),
            ),
          ),
          h('div', { className: 'dgt-modes', role: 'radiogroup', 'aria-label': t('bottomTitle') },
            ...['a', 'b', 'c'].map((mode) => {
              const labelKey = 'bottom' + mode.toUpperCase();
              return h('button', {
                type: 'button',
                key: mode,
                role: 'radio',
                'aria-checked': prefs.bottomMode === mode ? 'true' : 'false',
                className: 'dgt-mode' + (prefs.bottomMode === mode ? ' is-active' : ''),
                onClick: () => setPrefs({ bottomMode: mode }),
              },
                h('span', { className: 'dgt-mode-dot' }),
                h('span', { className: 'dgt-mode-body' },
                  h('span', { className: 'dgt-mode-title' }, t(labelKey)),
                  h('span', { className: 'dgt-mode-hint' }, t(labelKey + 'Hint')),
                ),
              );
            }),
          ),
        ),
        h('div', { className: 'dgt-actions' },
          h('div', { className: 'dgt-note' }, t('note') + ' · ' + t('current') + ' ' + prefs.alpha + '% / ' + prefs.blur + 'px · ' + (prefs.enabled ? t('stateOn') : t('stateOff'))),
          h('button', { type: 'button', className: 'dgt-btn', title: t('resetHint'), onClick: () => resetPrefs() }, t('reset')),
        ),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        localeRef = ctx.locale;
        ctx.effect(() => {
          if (localeRef !== null && typeof localeRef.register === 'function') {
            return localeRef.register(LOCALE_NS, DICTIONARIES);
          }
          return undefined;
        }, 'glass-theme: dictionaries');

        ctx.effect(() => {
          ensureStyle();
          applyTheme();
          return () => {
            removeNativeBottomTitleGuard();
            stopConversationFade();
            if (typeof document !== 'undefined') {
              const style = document.getElementById(STYLE_ID);
              if (style !== null) style.remove();
              const html = document.documentElement;
              if (html !== null) {
                html.removeAttribute('data-dsh-glass-theme');
                html.removeAttribute('data-dsh-glass-bottom');
                html.removeAttribute('data-dsh-glass-titlebar');
                html.style.removeProperty('--dsh-glass-alpha');
                html.style.removeProperty('--dsh-glass-blur');
                for (const key of PRESET_COLOR_KEYS) html.style.removeProperty('--dsh-glass-' + (key.startsWith('base') ? 'scene-' : 'glow-') + key.slice(-1));
              }
              notifyNativeTitlebar();
            }
          };
        }, 'glass-theme: stylesheet');

        ctx.slots.inject('settings.section.icon', () =>
          ctx.slots.register(
            { name: 'settings.section.icon', id: 'glass-theme' },
            SectionIcon,
          ),
        );

        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: 'glass-theme',
              order: 31,
              label: () => {
                const t = useDictionaries();
                return t('nav');
              },
              locale: LOCALE_NS,
              inject: () => ({}),
            },
            GlassThemePage,
          ),
        );
      },
    };
  },
});
