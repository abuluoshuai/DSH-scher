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
    const DEFAULTS = { enabled: true, alpha: 48, blur: 28 };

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

/* the clean scene behind the glass, matching the settings preview: vivid blue → violet → teal fields, no grain */
html[data-dsh-glass-theme="on"] body {
  background-color: #1d2d57 !important;
  background-image:
    radial-gradient(60vw 62vh at 12% 18%, rgba(75,121,255,.95), transparent 64%),
    radial-gradient(64vw 66vh at 88% 84%, rgba(176,88,255,.9), transparent 64%),
    radial-gradient(54vw 56vh at 78% 8%, rgba(30,196,184,.64), transparent 62%),
    radial-gradient(44vw 46vh at 8% 94%, rgba(255,137,94,.38), transparent 62%),
    linear-gradient(135deg, #1d2d57 0%, #3f2a60 48%, #133f3d 100%) !important;
  background-attachment: fixed !important;
}
html[data-dsh-glass-theme="on"] body[data-ds-dark-theme] {
  background-image:
    radial-gradient(60vw 62vh at 12% 18%, rgba(75,121,255,.95), transparent 64%),
    radial-gradient(64vw 66vh at 88% 84%, rgba(176,88,255,.9), transparent 64%),
    radial-gradient(54vw 56vh at 78% 8%, rgba(30,196,184,.64), transparent 62%),
    radial-gradient(44vw 46vh at 8% 94%, rgba(255,137,94,.38), transparent 62%),
    linear-gradient(135deg, #1d2d57 0%, #3f2a60 48%, #133f3d 100%) !important;
}
body:not([data-ds-dark-theme]) {
  background-image:
    radial-gradient(60vw 62vh at 12% 18%, rgba(126,174,255,.94), transparent 64%),
    radial-gradient(64vw 66vh at 88% 84%, rgba(214,178,255,.88), transparent 64%),
    radial-gradient(54vw 56vh at 78% 8%, rgba(154,236,228,.78), transparent 62%),
    radial-gradient(44vw 46vh at 8% 94%, rgba(255,205,176,.72), transparent 62%),
    linear-gradient(135deg, #e9f1ff 0%, #f1e8ff 48%, #e3fbf5 100%) !important;
}

/* ============ ONE SHEET: only the app frame carries the frosted material ============ */
html[data-dsh-glass-theme="on"] [class*="_frame"]:has(> [class*="_sidebarCol"]) {
  background-color: color-mix(in srgb, var(--dsw-alias-bg-layer-1) calc(var(--dsh-glass-alpha) * 100%), transparent) !important;
  background-image: var(--dsh-glass-sheen) !important;
  -webkit-backdrop-filter: blur(var(--dsh-glass-blur)) saturate(148%) !important;
  backdrop-filter: blur(var(--dsh-glass-blur)) saturate(148%) !important;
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

/* whole-window preview: the mock scene + exactly one glass sheet */
.dgt-preview { position:relative; height:186px; border-radius:16px; overflow:hidden; isolation:isolate; border:1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.2)); background:linear-gradient(135deg, #1d2d57 0%, #3f2a60 48%, #133f3d 100%); }
.dgt-preview::before { content:""; position:absolute; inset:-30%; background:radial-gradient(circle at 12% 18%, rgba(75,121,255,.9), transparent 38%), radial-gradient(circle at 88% 84%, rgba(176,88,255,.82), transparent 42%), radial-gradient(circle at 78% 8%, rgba(30,196,184,.6), transparent 40%), radial-gradient(circle at 8% 94%, rgba(255,137,94,.36), transparent 36%); filter:blur(10px); z-index:-1; }
body:not([data-ds-dark-theme]) .dgt-preview { background:linear-gradient(135deg, #e9f1ff 0%, #f1e8ff 48%, #e3fbf5 100%); }
body:not([data-ds-dark-theme]) .dgt-preview::before { background:radial-gradient(circle at 12% 18%, rgba(126,174,255,.94), transparent 38%), radial-gradient(circle at 88% 84%, rgba(214,178,255,.88), transparent 42%), radial-gradient(circle at 78% 8%, rgba(154,236,228,.78), transparent 40%), radial-gradient(circle at 8% 94%, rgba(255,205,176,.72), transparent 36%); }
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
          '把整个 DSH 窗口做成一块平滑、干净的连续毛玻璃：整窗共用同一层底色、模糊、柔光高光与亮边，背景是通透的蓝紫青色场——和上面的预览一致，没有颗粒噪点。侧栏、顶栏、输入区和卡片只用细线轻轻分隔，不再各自套玻璃边框。只改材质、不定义配色，也不触碰 Markdown 的文字、表格、代码与语法配色，可与「配色方案」任意组合。',
        enable: '启用整窗毛玻璃',
        enableHint: '关闭后恢复 DSH 原本的框架外观；配色方案与 Markdown 样式不受影响。',
        alpha: '玻璃浓度',
        alphaHint: '整块窗口共用的毛玻璃底色深浅；越低越能透出背后的环境光，文字保持不透明。',
        blur: '整窗模糊强度',
        blurHint: '整块窗口共用的背景模糊半径，数值越大越“雾”。',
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
          'Turns the whole DSH window into one smooth, clean continuous glass sheet: a single tint, blur, soft sheen and rim across the entire window, over a luminous blue–violet–teal field just like the preview above — no grain or speckle. Only fine hairlines separate the sidebar, header, composer and cards — no per-module glass. Frame material only, no colour palette, and Markdown text, tables, code and syntax colours stay untouched, so it combines with any Colour scheme.',
        enable: 'Enable whole-window frosted glass',
        enableHint: 'Turning this off restores the stock DSH frame; colour schemes and Markdown remain untouched.',
        alpha: 'Glass tint density',
        alphaHint: 'One tint shared by the entire window; lower lets more of the ambient light through. Text stays opaque.',
        blur: 'Whole-window blur',
        blurHint: 'One backdrop blur radius shared by the whole glass sheet.',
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

    function normalizePrefs(raw) {
      const src = raw !== null && typeof raw === 'object' ? raw : {};
      return {
        enabled: src.enabled !== false,
        alpha: clampNum(src.alpha, DEFAULTS.alpha, 24, 85),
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
              h('div', { className: 'dgt-preview-tray' }, h('b'), h('em')),
            ),
          ),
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
