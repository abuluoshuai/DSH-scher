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
    const DEFAULTS = { enabled: true, alpha: 62, blur: 22 };

    const CSS = `
html[data-dsh-glass-theme="on"] {
  --dsh-glass-alpha: 0.62;
  --dsh-glass-blur: 22px;
  --dsh-glass-edge: rgba(255,255,255,.14);
  --dsh-glass-edge-strong: rgba(255,255,255,.28);
  --dsh-glass-highlight: rgba(255,255,255,.34);
  --dsh-glass-shadow: 0 28px 58px -30px rgba(0,0,0,.7), 0 10px 22px -14px rgba(0,0,0,.45);
  --dsh-glass-soft-shadow: 0 12px 30px -18px rgba(0,0,0,.55), 0 2px 6px rgba(0,0,0,.2);
  --dsh-glass-noise: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.5'/%3E%3C/svg%3E");
  --dsh-glass-sheen: linear-gradient(135deg, rgba(255,255,255,.13) 0%, rgba(255,255,255,.03) 24%, rgba(255,255,255,0) 46%);
}
body:not([data-ds-dark-theme]) {
  --dsh-glass-edge: rgba(255,255,255,.48);
  --dsh-glass-edge-strong: rgba(255,255,255,.76);
  --dsh-glass-highlight: rgba(255,255,255,.74);
  --dsh-glass-shadow: 0 28px 58px -30px rgba(30,40,60,.36), 0 10px 22px -14px rgba(30,40,60,.24);
  --dsh-glass-soft-shadow: 0 12px 30px -18px rgba(30,40,60,.26), 0 2px 6px rgba(30,40,60,.1);
  --dsh-glass-sheen: linear-gradient(135deg, rgba(255,255,255,.62) 0%, rgba(255,255,255,.18) 24%, rgba(255,255,255,0) 48%);
}

/* canvas: the active palette + soft aurora + fine grain (frame material only) */
html[data-dsh-glass-theme="on"] body {
  background-image:
    radial-gradient(1000px 720px at 8% -12%, rgba(111,168,255,.25), transparent 64%),
    radial-gradient(900px 680px at 92% 108%, rgba(178,140,255,.2), transparent 62%),
    radial-gradient(800px 560px at 60% 8%, rgba(127,227,212,.11), transparent 68%),
    var(--dsh-glass-noise) !important;
  background-blend-mode: normal, normal, normal, overlay !important;
  background-attachment: fixed !important;
}
html[data-dsh-glass-theme="on"] body[data-ds-dark-theme] {
  background-image:
    radial-gradient(1000px 720px at 8% -12%, rgba(111,168,255,.28), transparent 64%),
    radial-gradient(900px 680px at 92% 108%, rgba(178,140,255,.24), transparent 62%),
    radial-gradient(800px 560px at 60% 8%, rgba(127,227,212,.13), transparent 68%),
    var(--dsh-glass-noise) !important;
  background-blend-mode: normal, normal, normal, overlay !important;
}
html[data-dsh-glass-theme="on"] #root,
html[data-dsh-glass-theme="on"] #root > div,
html[data-dsh-glass-theme="on"] [class*="_frame"]:has(> [class*="_sidebarCol"]),
html[data-dsh-glass-theme="on"] [class*="_root"]:has([data-conversation-content]),
html[data-dsh-glass-theme="on"] [class*="_body"]:has([data-conversation-content]) {
  background-color: transparent !important;
  background-image: none !important;
}

/* left sidebar */
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-1) calc(var(--dsh-glass-alpha) * 100%), transparent) !important;
  background-image: var(--dsh-glass-sheen), var(--dsh-glass-noise) !important;
  background-blend-mode: normal, overlay !important;
  -webkit-backdrop-filter: blur(var(--dsh-glass-blur)) saturate(155%) !important;
  backdrop-filter: blur(var(--dsh-glass-blur)) saturate(155%) !important;
  border-right: 1px solid var(--dsh-glass-edge) !important;
  box-shadow: inset -1px 0 0 rgba(255,255,255,.06), 26px 0 60px -38px rgba(0,0,0,.65) !important;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] > div,
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [class*="_root"] {
  background-color: transparent !important;
  background-image: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [class*="_newSession"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-3) 42%, transparent) !important;
  border: 1px solid var(--dsh-glass-edge) !important;
  box-shadow: inset 0 1px 0 var(--dsh-glass-highlight), var(--dsh-glass-soft-shadow) !important;
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  backdrop-filter: blur(16px) saturate(140%);
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [class*="_panelRow"]:hover {
  background-color: rgba(255,255,255,.08) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.12);
}
html[data-dsh-glass-theme="on"] [class*="_sidebarCol"] [data-row-key^="session:"]:hover {
  box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 8px 18px -12px rgba(0,0,0,.5) !important;
}

/* right sidebar + bottom panel */
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-1) calc(var(--dsh-glass-alpha) * 100%), transparent) !important;
  background-image: var(--dsh-glass-sheen), var(--dsh-glass-noise) !important;
  background-blend-mode: normal, overlay !important;
  -webkit-backdrop-filter: blur(var(--dsh-glass-blur)) saturate(155%) !important;
  backdrop-filter: blur(var(--dsh-glass-blur)) saturate(155%) !important;
  border-left: 1px solid var(--dsh-glass-edge) !important;
  box-shadow: inset 1px 0 0 rgba(255,255,255,.06), -26px 0 60px -38px rgba(0,0,0,.65) !important;
}
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] > div,
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] [class*="_surface"],
html[data-dsh-glass-theme="on"] [class*="_rightbarCol"] :is([class$="_pane"], [class*="_pane "]) {
  background-color: transparent !important;
  background-image: none !important;
}
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-1) calc(var(--dsh-glass-alpha) * 100%), transparent) !important;
  background-image: var(--dsh-glass-sheen), var(--dsh-glass-noise) !important;
  background-blend-mode: normal, overlay !important;
  -webkit-backdrop-filter: blur(var(--dsh-glass-blur)) saturate(155%) !important;
  backdrop-filter: blur(var(--dsh-glass-blur)) saturate(155%) !important;
  border-top: 1px solid var(--dsh-glass-edge) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 -24px 50px -34px rgba(0,0,0,.55) !important;
}
html[data-dsh-glass-theme="on"] [class*="_bottomPanel"] > :is([class$="_pane"], [class*="_pane "]) {
  background-color: transparent !important;
  background-image: none !important;
}

/* header */
html[data-dsh-glass-theme="on"] header[class*="_header"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 48%, transparent) !important;
  background-image: var(--dsh-glass-sheen), var(--dsh-glass-noise) !important;
  background-blend-mode: normal, overlay !important;
  -webkit-backdrop-filter: blur(calc(var(--dsh-glass-blur) * .85)) saturate(150%) !important;
  backdrop-filter: blur(calc(var(--dsh-glass-blur) * .85)) saturate(150%) !important;
  border-bottom: 1px solid var(--dsh-glass-edge) !important;
  border-radius: 0 0 20px 20px !important;
  box-shadow: inset 0 1px 0 var(--dsh-glass-highlight), 0 18px 34px -30px rgba(0,0,0,.65) !important;
}

/* composer */
html[data-dsh-glass-theme="on"] [class*="_composerSeat"] {
  background-image: none !important;
  background-color: transparent !important;
}
html[data-dsh-glass-theme="on"] [class*="_composerStack"] [class*="_card"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) calc(var(--dsh-glass-alpha) * 100%), transparent) !important;
  background-image: var(--dsh-glass-sheen), var(--dsh-glass-noise) !important;
  background-blend-mode: normal, overlay !important;
  -webkit-backdrop-filter: blur(calc(var(--dsh-glass-blur) * 1.25)) saturate(165%) !important;
  backdrop-filter: blur(calc(var(--dsh-glass-blur) * 1.25)) saturate(165%) !important;
  border: 1px solid var(--dsh-glass-edge) !important;
  box-shadow: var(--dsh-glass-shadow), inset 0 1px 0 var(--dsh-glass-highlight) !important;
}

/* cards inside the frame */
html[data-dsh-glass-theme="on"] [class*="_paneCard"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) calc(var(--dsh-glass-alpha) * 80%), transparent) !important;
  background-image: var(--dsh-glass-sheen), var(--dsh-glass-noise) !important;
  background-blend-mode: normal, overlay !important;
  border: 1px solid var(--dsh-glass-edge) !important;
  border-radius: 18px !important;
  box-shadow: inset 0 1px 0 var(--dsh-glass-highlight), var(--dsh-glass-soft-shadow) !important;
  -webkit-backdrop-filter: blur(calc(var(--dsh-glass-blur) * .8)) saturate(140%);
  backdrop-filter: blur(calc(var(--dsh-glass-blur) * .8)) saturate(140%);
  transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
}
html[data-dsh-glass-theme="on"] [class*="_paneCard"]:hover {
  border-color: var(--dsh-glass-edge-strong) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.4), 0 16px 34px -18px rgba(0,0,0,.6) !important;
}

/* floating surfaces: menus, dialogs, popovers, settings panels */
html[data-dsh-glass-theme="on"] [role="menu"],
html[data-dsh-glass-theme="on"] [role="listbox"],
html[data-dsh-glass-theme="on"] [role="dialog"],
html[data-dsh-glass-theme="on"] [class*="_popover"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_modal"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_dialog"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_panel"] {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-2) calc(var(--dsh-glass-alpha) * 100%), transparent) !important;
  background-image: var(--dsh-glass-sheen), var(--dsh-glass-noise) !important;
  background-blend-mode: normal, overlay !important;
  -webkit-backdrop-filter: blur(calc(var(--dsh-glass-blur) * 1.3)) saturate(165%) !important;
  backdrop-filter: blur(calc(var(--dsh-glass-blur) * 1.3)) saturate(165%) !important;
  border: 1px solid var(--dsh-glass-edge) !important;
  box-shadow: var(--dsh-glass-shadow), inset 0 1px 0 var(--dsh-glass-highlight) !important;
}
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_modal"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_dialog"],
html[data-dsh-glass-theme="on"] [class*="_overlay"] > [class*="_panel"] {
  border-radius: 22px !important;
}

/* light theme sheen */
body:not([data-ds-dark-theme]) [class*="_sidebarCol"],
body:not([data-ds-dark-theme]) [class*="_rightbarCol"],
body:not([data-ds-dark-theme]) [class*="_composerStack"] [class*="_card"],
body:not([data-ds-dark-theme]) [class*="_paneCard"],
body:not([data-ds-dark-theme]) header[class*="_header"] {
  background-image: linear-gradient(135deg, rgba(255,255,255,.55) 0%, rgba(255,255,255,.1) 26%, rgba(255,255,255,0) 48%), var(--dsh-glass-noise) !important;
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
.dgt-preview { position:relative; height:176px; border-radius:16px; overflow:hidden; isolation:isolate; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.2)); background:linear-gradient(135deg, #22345d 0%, #4c3670 52%, #1d4b49 100%); }
.dgt-preview::before { content:""; position:absolute; inset:-40%; background:radial-gradient(circle at 20% 20%, rgba(111,168,255,.65), transparent 42%), radial-gradient(circle at 82% 76%, rgba(178,140,255,.6), transparent 46%), radial-gradient(circle at 58% 30%, rgba(127,227,212,.35), transparent 40%); filter:blur(8px); z-index:-1; }
.dgt-preview-window { position:absolute; inset:18px 18px 0; display:flex; overflow:hidden; border-radius:13px 13px 0 0; border:1px solid var(--dsw-glass-edge, rgba(255,255,255,.22)); border-bottom:0; background-color:color-mix(in srgb, var(--dsw-alias-bg-layer-1) calc(var(--dgt-alpha, .62) * 100%), transparent); background-image:linear-gradient(135deg, rgba(255,255,255,.16), rgba(255,255,255,0) 42%), var(--dsh-glass-noise, none); box-shadow:0 18px 40px -20px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.35); -webkit-backdrop-filter:blur(var(--dgt-blur, 22px)) saturate(160%); backdrop-filter:blur(var(--dgt-blur, 22px)) saturate(160%); }
.dgt-preview-side { width:30%; min-width:108px; padding:14px 10px; display:flex; flex-direction:column; gap:8px; border-right:1px solid rgba(255,255,255,.14); background:color-mix(in srgb, var(--dsw-alias-bg-layer-1) 42%, transparent); }
.dgt-preview-main { flex:1; padding:15px 16px; display:flex; flex-direction:column; gap:8px; }
.dgt-preview-bar { height:6px; border-radius:99px; background:rgba(255,255,255,.34); }
.dgt-preview-bar.dim { background:rgba(255,255,255,.16); }
.dgt-preview-chip { width:42px; height:9px; border-radius:99px; background:color-mix(in srgb, var(--dsw-alias-brand-primary, #8b7cf6) 58%, rgba(255,255,255,.3)); margin-bottom:4px; }
.dgt-preview-row { display:flex; align-items:center; gap:7px; padding:6px 7px; border-radius:8px; background:rgba(255,255,255,.06); }
.dgt-preview-row i { width:7px; height:7px; border-radius:50%; background:rgba(255,255,255,.55); flex:none; }
.dgt-preview-row span { height:5px; flex:1; border-radius:99px; background:rgba(255,255,255,.3); }
.dgt-preview-float { position:absolute; right:20px; bottom:16px; width:45%; height:52px; border-radius:11px; border:1px solid rgba(255,255,255,.34); background:color-mix(in srgb, var(--dsw-alias-bg-layer-2) calc(var(--dgt-alpha, .62) * 100%), transparent); -webkit-backdrop-filter:blur(var(--dgt-blur, 22px)) saturate(160%); backdrop-filter:blur(var(--dgt-blur, 22px)) saturate(160%); box-shadow:0 12px 26px -14px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.35); padding:9px 10px; display:flex; flex-direction:column; justify-content:center; gap:6px; }
.dgt-preview-float b { height:6px; width:62%; border-radius:99px; background:rgba(255,255,255,.48); }
.dgt-preview-float em { height:5px; width:88%; border-radius:99px; background:rgba(255,255,255,.22); }
@media (max-width: 620px) {
  .dgt-slider { width:132px; }
  .dgt-row-control { width:100%; justify-content:flex-start; }
  .dgt-preview { height:150px; }
}
`;

    const DICTIONARIES = {
      zh: {
        nav: '毛玻璃主题',
        title: '毛玻璃主题',
        intro:
          '只改变 DSH 的框架材质：侧栏、顶栏、输入区、面板与弹层变成半透明磨砂玻璃。不定义配色，也不触碰 Markdown 的文字、表格、代码与语法配色，可与「配色方案」任意组合。',
        enable: '启用毛玻璃框架',
        enableHint: '关闭后恢复 DSH 原本的框架外观；配色方案与 Markdown 样式不受影响。',
        alpha: '玻璃不透明度',
        alphaHint: '控制侧栏、输入区、卡片与浮层的底色浓度；文字保持不透明。',
        blur: '模糊强度',
        blurHint: '毛玻璃背景的模糊半径，数值越大越“雾”。',
        preview: '材质预览',
        reset: '恢复默认',
        resetHint: '透明度 62% · 模糊 22px · 开启',
        note: '仅样式：不写入 DSH 安装目录，不修改会话或 Markdown 内容。偏好保存在本机浏览器。',
      },
      en: {
        nav: 'Glass theme',
        title: 'Frosted glass theme',
        intro:
          'Changes only the DSH frame material: the sidebar, header, composer, panels and floating surfaces become translucent frosted glass. It defines no color palette and never touches Markdown text, tables, code or syntax colors, so it combines with any Colour scheme.',
        enable: 'Enable frosted glass frame',
        enableHint: 'Turning this off restores the stock DSH frame; colour schemes and Markdown remain untouched.',
        alpha: 'Glass opacity',
        alphaHint: 'Density of the tint behind the sidebar, composer, cards and popovers; text stays opaque.',
        blur: 'Blur strength',
        blurHint: 'Backdrop blur radius for the glass material.',
        preview: 'Material preview',
        reset: 'Restore defaults',
        resetHint: '62% opacity · 22px blur · enabled',
        note: 'Styling only: no DSH installation files, notes or Markdown are modified. Preferences stay in this browser.',
      },
    };

    function clampNum(value, fallback, min, max) {
      const num = Number(value);
      if (!Number.isFinite(num)) return fallback;
      return Math.min(max, Math.max(min, Math.round(num)));
    }

    function normalizePrefs(raw) {
      const src = raw !== null && typeof raw === 'object' ? raw : {};
      return {
        enabled: src.enabled !== false,
        alpha: clampNum(src.alpha, DEFAULTS.alpha, 30, 95),
        blur: clampNum(src.blur, DEFAULTS.blur, 6, 40),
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

    function applyTheme() {
      if (typeof document === 'undefined' || document.documentElement === null) return;
      const html = document.documentElement;
      if (currentPrefs.enabled) {
        html.setAttribute('data-dsh-glass-theme', 'on');
        html.style.setProperty('--dsh-glass-alpha', String(currentPrefs.alpha / 100));
        html.style.setProperty('--dsh-glass-blur', currentPrefs.blur + 'px');
      } else {
        html.removeAttribute('data-dsh-glass-theme');
        html.style.removeProperty('--dsh-glass-alpha');
        html.style.removeProperty('--dsh-glass-blur');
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
            ),
          ),
          h('div', { className: 'dgt-preview-float' }, h('b'), h('em')),
        ),
      );
    }

    function GlassThemePage() {
      const [, force] = React.useState(0);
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
                min: 30,
                max: 95,
                step: 1,
                value: prefs.alpha,
                'aria-label': t('alpha'),
                onChange: (event) => setPrefs({ alpha: clampNum(event.target.value, DEFAULTS.alpha, 30, 95) }),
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
        ),
        h('div', { className: 'dgt-actions' },
          h('div', { className: 'dgt-note' }, t('note') + ' · ' + t('resetHint')),
          h('button', { type: 'button', className: 'dgt-btn', onClick: () => resetPrefs() }, t('reset')),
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
            if (typeof document !== 'undefined') {
              const style = document.getElementById(STYLE_ID);
              if (style !== null) style.remove();
              const html = document.documentElement;
              if (html !== null) {
                html.removeAttribute('data-dsh-glass-theme');
                html.style.removeProperty('--dsh-glass-alpha');
                html.style.removeProperty('--dsh-glass-blur');
              }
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
