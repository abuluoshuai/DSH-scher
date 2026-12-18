/**
 * dsh-tips — Client half.
 *
 * One self-contained Client module: the note store, the HTTP client, the
 * Markdown renderer, the imperative note-wall UI, the React mount wrappers and
 * the DSH sidebar/main + better-sidebar tab wiring.
 *
 * The UI itself is plain DOM so it can be mounted in the main panel, in a
 * better-sidebar tab (narrow right sidebar or wide bottom workbench) and in
 * `preview.html` without a build step. React is only used as the thin host
 * adapter the DSH slots and better-sidebar expect.
 */
(function () {
  'use strict'

  const PANEL_ID = 'dsh-tips'
  const TAB_ID = 'dsh-tips:tips'

  const COLORS = {
    indigo: { label: '靛紫', accent: '#a78bfa' },
    amber: { label: '暖黄', accent: '#f4c95d' },
    mint: { label: '薄荷', accent: '#6ee7cf' },
    pink: { label: '樱粉', accent: '#f6a6cf' },
    sky: { label: '天蓝', accent: '#7dd3fc' },
    graphite: { label: '石墨', accent: '#aeb3c2' },
  }
  const COLOR_ORDER = ['indigo', 'amber', 'mint', 'pink', 'sky', 'graphite']
  const DEFAULT_COLOR = 'indigo'
  const MAX_TITLE = 120

  const ICON = {
    note: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h8.5L19 8v12.5H6V3.5Z"/><path d="M14 3.5V8h4.5M9 12h7M9 15.5h5"/></svg>',
    plus: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    back: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>',
    edit: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="m13.5 7.5 3 3"/></svg>',
    trash: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l.8 13h9.4l.8-13M10 11v5.5M14 11v5.5"/></svg>',
    arrow: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>',
    bold: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h6a3.5 3.5 0 0 1 0 7H7V5Zm0 7h7a3.5 3.5 0 0 1 0 7H7v-7Z"/></svg>',
    italic: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5h7M7 19h7M14 5 10 19"/></svg>',
    list: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>',
    code: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4M13.5 5l-3 14"/></svg>',
    quote: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H5v6h4V7Zm10 0h-4v6h4V7ZM5 13c0 2.5 1.5 4 4 4M15 13c0 2.5 1.5 4 4 4"/></svg>',
    warn: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 3.5 19h17L12 4Z"/><path d="M12 9.5v4.2M12 16.5v.2"/></svg>',
    info: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.8v.2"/></svg>',
    close: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    check: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
    pin: '<svg class="tips-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 3.5h5.6l-.9 5 3.4 3.1-4.4 1.2L12 21l-1-8.2-4.4-1.2 3.4-3.1-.8-5Z"/><path d="M12 13v8"/></svg>',
  }

  const CSS = `
.dsh-tips-mount { height: 100%; min-height: 0; }
.dsh-tips-root {
  --tips-bg: #0e0e11; --tips-panel: #17181c; --tips-line: #292a31; --tips-line-soft: #202127;
  --tips-text: #f1f2f5; --tips-muted: #9597a2; --tips-dim: #6e707b;
  --tips-accent: #8b7cf6; --tips-accent-strong: #a78bfa; --tips-accent-soft: rgba(139,124,246,.14);
  --tips-accent-border: rgba(139,124,246,.4); --tips-danger: #f87171; --tips-danger-soft: rgba(248,113,113,.12);
  --tips-font: "Segoe UI", "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif;
  --tips-mono: "Cascadia Code", "JetBrains Mono", Consolas, "SFMono-Regular", monospace;
  height: 100%; min-height: 0; overflow: auto; background: var(--tips-bg); color: var(--tips-text);
  font-family: var(--tips-font); font-size: 13px; line-height: 1.55; container-type: inline-size;
  -webkit-font-smoothing: antialiased; box-sizing: border-box;
}
.dsh-tips-root *, .dsh-tips-root *::before, .dsh-tips-root *::after { box-sizing: border-box; }
.dsh-tips-root button, .dsh-tips-root input, .dsh-tips-root textarea { font: inherit; color: inherit; }
.dsh-tips-root button { cursor: pointer; }
.dsh-tips-root ::selection { background: rgba(139,124,246,.35); }
.dsh-tips-root .tips-ic { width: 16px; height: 16px; flex: none; stroke: currentColor; fill: none; stroke-width: 1.65; stroke-linecap: round; stroke-linejoin: round; }
.dsh-tips-root [data-color="indigo"]  { --nc-bg: #24213d; --nc-border: #3e3968; --nc-accent: #a78bfa; --nc-soft: rgba(167,139,250,.13); --nc-ink: #f2efff; }
.dsh-tips-root [data-color="amber"]   { --nc-bg: #342d1c; --nc-border: #5d4e29; --nc-accent: #f4c95d; --nc-soft: rgba(244,201,93,.12); --nc-ink: #fff8e9; }
.dsh-tips-root [data-color="mint"]    { --nc-bg: #1c322e; --nc-border: #31574e; --nc-accent: #6ee7cf; --nc-soft: rgba(110,231,207,.11); --nc-ink: #effdf9; }
.dsh-tips-root [data-color="pink"]    { --nc-bg: #35242d; --nc-border: #623b4d; --nc-accent: #f6a6cf; --nc-soft: rgba(246,166,207,.12); --nc-ink: #fff3fa; }
.dsh-tips-root [data-color="sky"]     { --nc-bg: #1c2c3a; --nc-border: #2f566f; --nc-accent: #7dd3fc; --nc-soft: rgba(125,211,252,.11); --nc-ink: #f0faff; }
.dsh-tips-root [data-color="graphite"]{ --nc-bg: #222329; --nc-border: #383a44; --nc-accent: #aeb3c2; --nc-soft: rgba(174,179,194,.10); --nc-ink: #f3f4f7; }
.dsh-tips-root .tips-page { padding: 34px 44px 32px; min-height: 100%; }
.dsh-tips-root.variant-tab { --tips-bg: #101013; }
.dsh-tips-root.variant-tab .tips-page { padding: 12px 14px 18px; }
.dsh-tips-root .tips-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 24px; }
.dsh-tips-root .tips-head-main { display: flex; align-items: flex-start; gap: 14px; min-width: 0; }
.dsh-tips-root .tips-head-icon { width: 44px; height: 44px; flex: none; border-radius: 12px; display: grid; place-items: center; background: linear-gradient(150deg, #38326b, #252143); border: 1px solid #48427e; color: #ddd8ff; box-shadow: 0 8px 24px rgba(92,78,200,.22); }
.dsh-tips-root .tips-head-icon .tips-ic { width: 22px; height: 22px; }
.dsh-tips-root .tips-kicker { font-size: 10.5px; letter-spacing: 1.6px; color: #8f84c9; font-weight: 700; margin: 1px 0 3px; }
.dsh-tips-root h1 { margin: 0; font-size: 26px; line-height: 1.25; letter-spacing: -.3px; font-weight: 700; display: flex; align-items: center; gap: 10px; }
.dsh-tips-root .tips-count { font-size: 11px; font-weight: 600; color: #c9c2ff; background: var(--tips-accent-soft); border: 1px solid rgba(139,124,246,.26); border-radius: 999px; padding: 2px 9px; line-height: 17px; }
.dsh-tips-root .tips-lede { margin: 7px 0 0; color: var(--tips-muted); font-size: 12.5px; }
.dsh-tips-root .tips-btn { height: 34px; padding: 0 13px; border-radius: 9px; border: 1px solid var(--tips-line); background: var(--tips-panel); display: inline-flex; align-items: center; gap: 7px; color: #e7e8ee; font-size: 12.5px; font-weight: 500; white-space: nowrap; }
.dsh-tips-root .tips-btn:hover { background: #1e1f24; border-color: #3a3b45; }
.dsh-tips-root .tips-btn:disabled { opacity: .55; cursor: default; }
.dsh-tips-root .tips-btn-primary { background: linear-gradient(180deg, #8f81f8, #7c6cef); border-color: #9e91ff; color: #fff; font-weight: 650; box-shadow: 0 8px 20px rgba(117,99,240,.25); }
.dsh-tips-root .tips-btn-primary:hover { background: linear-gradient(180deg, #9a8dfb, #8576f3); }
.dsh-tips-root .tips-btn-danger { color: #ffaaaa; border-color: rgba(248,113,113,.28); background: rgba(248,113,113,.07); }
.dsh-tips-root .tips-btn-danger:hover { background: rgba(248,113,113,.14); border-color: rgba(248,113,113,.44); }
.dsh-tips-root .tips-btn-ghost { background: transparent; border-color: transparent; color: var(--tips-muted); }
.dsh-tips-root .tips-btn-ghost:hover { background: var(--tips-panel); color: var(--tips-text); }
.dsh-tips-root .tips-btn-sm { height: 30px; padding: 0 10px; font-size: 12px; border-radius: 8px; }
.dsh-tips-root .tips-btn .tips-ic { width: 15px; height: 15px; }
.dsh-tips-root .tips-tab-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 11px; }
.dsh-tips-root .tips-tab-title { display: flex; align-items: center; gap: 7px; font-size: 14px; font-weight: 650; color: #f2f2f6; }
.dsh-tips-root .tips-tab-title .tips-ic { width: 15px; height: 15px; color: var(--tips-accent-strong); }

/* wall */
.dsh-tips-root .tips-wall { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 13px; align-content: start; }
.dsh-tips-root .tips-card { position: relative; text-align: left; min-height: 112px; padding: 12px 13px 10px; border-radius: 12px; border: 1px solid var(--nc-border); background: var(--nc-bg); color: var(--nc-ink); display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 10px 26px rgba(0,0,0,.18), inset 0 1px 0 rgba(255,255,255,.035); transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease; }
.dsh-tips-root .tips-card::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(120% 90% at 100% 0%, var(--nc-soft), transparent 60%); }
.dsh-tips-root .tips-card:hover { transform: translateY(-2px); border-color: var(--nc-accent); box-shadow: 0 14px 34px rgba(0,0,0,.30), 0 0 0 3px var(--nc-soft); }
.dsh-tips-root .tips-card:active { transform: translateY(0); }
.dsh-tips-root .tips-card-top { display: flex; align-items: center; gap: 6px; font-size: 10px; color: color-mix(in srgb, var(--nc-ink) 64%, transparent); margin-bottom: 8px; }
.dsh-tips-root .tips-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--nc-accent); box-shadow: 0 0 0 3px var(--nc-soft); flex: none; }
.dsh-tips-root .tips-card-date { margin-left: auto; }
.dsh-tips-root .tips-card h3 { margin: 0; font-size: 14px; line-height: 1.42; font-weight: 650; letter-spacing: -.1px; color: var(--nc-ink); position: relative; z-index: 1; overflow-wrap: anywhere; }
.dsh-tips-root .tips-card-foot { margin-top: auto; padding-top: 9px; display: flex; align-items: center; gap: 8px; color: color-mix(in srgb, var(--nc-ink) 54%, transparent); font-size: 10px; position: relative; z-index: 1; }
.dsh-tips-root .tips-card-arrow { margin-left: auto; width: 19px; height: 19px; border-radius: 5px; display: grid; place-items: center; background: rgba(255,255,255,.045); color: var(--nc-accent); opacity: .85; }
.dsh-tips-root .tips-card:hover .tips-card-arrow { opacity: 1; background: var(--nc-soft); }
.dsh-tips-root .tips-card-arrow .tips-ic { width: 12px; height: 12px; }
.dsh-tips-root.variant-tab .tips-card { min-height: 84px; padding: 9px 10px 8px; border-radius: 10px; }
.dsh-tips-root.variant-tab .tips-card-top { margin-bottom: 5px; font-size: 9px; }
.dsh-tips-root.variant-tab .tips-card h3 { font-size: 12px; }
.dsh-tips-root.variant-tab .tips-card-foot { padding-top: 6px; font-size: 9px; }
.dsh-tips-root.variant-tab .tips-card-arrow { width: 16px; height: 16px; }

.dsh-tips-root .tips-empty { min-height: 320px; border: 1px dashed #343541; border-radius: 16px; background: rgba(255,255,255,.012); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px; text-align: center; padding: 24px; }
.dsh-tips-root .tips-empty-icon { width: 48px; height: 48px; border-radius: 14px; background: #1b1c22; border: 1px solid #30313b; display: grid; place-items: center; color: #9d94df; margin-bottom: 3px; }
.dsh-tips-root .tips-empty-icon .tips-ic { width: 23px; height: 23px; }
.dsh-tips-root .tips-empty h3 { margin: 0; font-size: 16px; color: #ececf2; font-weight: 650; }
.dsh-tips-root .tips-empty p { margin: 0 0 8px; color: var(--tips-muted); font-size: 12px; }
.dsh-tips-root.variant-tab .tips-empty { min-height: 180px; border-radius: 12px; }

/* detail */
.dsh-tips-root .tips-detail { max-width: 900px; margin: 0 auto; }
.dsh-tips-root.variant-tab .tips-detail { max-width: none; margin: 0; }
.dsh-tips-root .tips-detail-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 13px; min-height: 34px; flex-wrap: wrap; }
.dsh-tips-root .tips-back { border: 0; background: transparent; color: var(--tips-muted); height: 32px; padding: 0 8px 0 3px; border-radius: 7px; display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; }
.dsh-tips-root .tips-back:hover { color: var(--tips-text); background: var(--tips-panel); }
.dsh-tips-root .tips-back .tips-ic { width: 15px; height: 15px; }
.dsh-tips-root .tips-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsh-tips-root .tips-swatch-label { font-size: 11px; color: var(--tips-dim); }
.dsh-tips-root .tips-swatches { display: flex; align-items: center; gap: 5px; }
.dsh-tips-root .tips-swatch-btn { width: 22px; height: 22px; padding: 0; border: 0; background: transparent; border-radius: 50%; display: grid; place-items: center; }
.dsh-tips-root .tips-swatch { width: 16px; height: 16px; border-radius: 50%; border: 2px solid transparent; display: block; background: var(--tips-swatch, #999); box-shadow: inset 0 0 0 2px rgba(0,0,0,.18); transition: transform .12s ease; }
.dsh-tips-root .tips-swatch-btn:hover .tips-swatch { transform: scale(1.14); }
.dsh-tips-root .tips-swatch-btn.selected .tips-swatch { border-color: #f4f2ff; box-shadow: 0 0 0 2px var(--tips-swatch, #999), inset 0 0 0 2px rgba(0,0,0,.18); }
.dsh-tips-root .tips-vsep { width: 1px; height: 20px; background: var(--tips-line); margin: 0 2px; }
.dsh-tips-root .tips-paper { position: relative; border-radius: 18px; border: 1px solid var(--nc-border); background: var(--nc-bg); color: var(--nc-ink); padding: 32px 38px 36px; box-shadow: 0 18px 50px rgba(0,0,0,.42), inset 0 1px 0 rgba(255,255,255,.035); overflow: hidden; }
.dsh-tips-root.variant-tab .tips-paper { border-radius: 12px; padding: 17px 16px 20px; box-shadow: 0 10px 26px rgba(0,0,0,.22); }
.dsh-tips-root .tips-paper::before { content: ""; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(110% 80% at 100% 0%, var(--nc-soft), transparent 58%); }
.dsh-tips-root .tips-paper-inner { position: relative; z-index: 1; }
.dsh-tips-root .tips-paper-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: color-mix(in srgb, var(--nc-ink) 62%, transparent); font-size: 11px; margin-bottom: 13px; }
.dsh-tips-root .tips-paper-meta .tips-dot { width: 7px; height: 7px; }
.dsh-tips-root .tips-paper-meta .sep { opacity: .4; }
.dsh-tips-root .tips-paper h1 { margin: 0 0 18px; font-size: 28px; line-height: 1.35; font-weight: 700; letter-spacing: -.35px; color: var(--nc-ink); overflow-wrap: anywhere; }
.dsh-tips-root.variant-tab .tips-paper h1 { font-size: 20px; margin-bottom: 12px; }
.dsh-tips-root .tips-md { font-size: 13.5px; line-height: 1.82; color: color-mix(in srgb, var(--nc-ink) 90%, transparent); overflow-wrap: anywhere; }
.dsh-tips-root .tips-md > :first-child { margin-top: 0; }
.dsh-tips-root .tips-md > :last-child { margin-bottom: 0; }
.dsh-tips-root .tips-md h2 { font-size: 16px; margin: 22px 0 9px; font-weight: 650; color: var(--nc-ink); letter-spacing: -.1px; }
.dsh-tips-root .tips-md h3 { font-size: 14px; margin: 19px 0 8px; font-weight: 650; color: var(--nc-ink); }
.dsh-tips-root .tips-md h4, .dsh-tips-root .tips-md h5, .dsh-tips-root .tips-md h6 { font-size: 13px; margin: 16px 0 7px; font-weight: 650; color: var(--nc-ink); letter-spacing: -.05px; }
.dsh-tips-root .tips-md h5, .dsh-tips-root .tips-md h6 { font-size: 12.5px; color: color-mix(in srgb, var(--nc-ink) 88%, transparent); }
.dsh-tips-root .tips-md p { margin: 9px 0; }
.dsh-tips-root .tips-md ul, .dsh-tips-root .tips-md ol { margin: 9px 0; padding-left: 22px; }
.dsh-tips-root .tips-md li { margin: 5px 0; padding-left: 2px; }
.dsh-tips-root .tips-md li::marker { color: var(--nc-accent); }
.dsh-tips-root .tips-md strong { color: var(--nc-ink); font-weight: 650; }
.dsh-tips-root .tips-md del { opacity: .68; text-decoration-thickness: 1px; }
.dsh-tips-root .tips-md a { color: var(--nc-accent); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
.dsh-tips-root .tips-md code { font-family: var(--tips-mono); font-size: 12px; background: rgba(0,0,0,.26); border: 1px solid rgba(255,255,255,.08); border-radius: 5px; padding: 1px 5px; color: var(--nc-ink); }
.dsh-tips-root .tips-md pre { margin: 13px 0; background: rgba(8,8,12,.48); border: 1px solid rgba(255,255,255,.09); border-radius: 10px; padding: 11px 13px; overflow: auto; }
.dsh-tips-root .tips-md pre code { background: transparent; border: 0; padding: 0; font-size: 12px; line-height: 1.7; display: block; white-space: pre; color: #dbd6ff; }
.dsh-tips-root .tips-md .code-cap { display: flex; align-items: center; gap: 6px; font-size: 10px; letter-spacing: .7px; color: color-mix(in srgb, var(--nc-ink) 44%, transparent); margin-bottom: 7px; text-transform: uppercase; }
.dsh-tips-root .tips-md .code-cap::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--nc-accent); opacity: .8; }
.dsh-tips-root .tips-md blockquote { margin: 13px 0; padding: 4px 0 4px 14px; border-left: 2px solid var(--nc-accent); color: color-mix(in srgb, var(--nc-ink) 72%, transparent); font-style: italic; }
.dsh-tips-root .tips-md blockquote p { margin: 4px 0; }
.dsh-tips-root .tips-md hr { border: 0; height: 1px; margin: 18px 0; background: color-mix(in srgb, var(--nc-ink) 16%, transparent); }
.dsh-tips-root .tips-md .tips-table-wrap { margin: 13px 0; overflow-x: auto; border: 1px solid rgba(255,255,255,.26); border-radius: 10px; background: rgba(0,0,0,.20); box-shadow: inset 0 1px 0 rgba(255,255,255,.04); -webkit-overflow-scrolling: touch; }
.dsh-tips-root .tips-md table.tips-table { width: 100%; border-collapse: collapse; border-spacing: 0; font-size: 12.5px; line-height: 1.65; color: color-mix(in srgb, var(--nc-ink) 90%, transparent); }
.dsh-tips-root .tips-md table.tips-table th { padding: 9px 12px; text-align: left; font-weight: 700; color: var(--nc-ink); background: rgba(255,255,255,.10); border-bottom: 1px solid rgba(255,255,255,.30); border-right: 1px solid rgba(255,255,255,.14); white-space: nowrap; vertical-align: bottom; }
.dsh-tips-root .tips-md table.tips-table td { padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,.14); border-right: 1px solid rgba(255,255,255,.11); vertical-align: top; overflow-wrap: anywhere; }
.dsh-tips-root .tips-md table.tips-table th:last-child, .dsh-tips-root .tips-md table.tips-table td:last-child { border-right: 0; }
.dsh-tips-root .tips-md table.tips-table tbody tr:last-child td { border-bottom: 0; }
.dsh-tips-root .tips-md table.tips-table tbody tr:nth-child(even) td { background: rgba(255,255,255,.035); }
.dsh-tips-root .tips-md table.tips-table p { margin: 0; }
.dsh-tips-root .tips-md table.tips-table th:empty, .dsh-tips-root .tips-md table.tips-table td:empty { min-width: 28px; }
.dsh-tips-root.variant-tab .tips-md .tips-table-wrap { margin: 10px 0; }
.dsh-tips-root.variant-tab .tips-md table.tips-table { font-size: 12px; }
.dsh-tips-root.variant-tab .tips-md table.tips-table th, .dsh-tips-root.variant-tab .tips-md table.tips-table td { padding: 7px 9px; }
.dsh-tips-root .tips-md li.task { list-style: none; margin-left: -20px; }
.dsh-tips-root .tips-md li.task input { accent-color: var(--nc-accent); margin-right: 7px; transform: translateY(1px); }

/* editor */
.dsh-tips-root .tips-editor { max-width: 920px; margin: 0 auto; }
.dsh-tips-root.variant-tab .tips-editor { max-width: none; margin: 0; }
.dsh-tips-root .tips-editor-card { border: 1px solid var(--tips-line); background: var(--tips-panel); border-radius: 16px; padding: 24px 26px 20px; box-shadow: 0 16px 40px rgba(0,0,0,.24); }
.dsh-tips-root.variant-tab .tips-editor-card { border-radius: 12px; padding: 15px 14px 14px; }
.dsh-tips-root .tips-field-label { font-size: 11px; letter-spacing: .6px; color: var(--tips-muted); margin-bottom: 7px; display: flex; align-items: center; justify-content: space-between; }
.dsh-tips-root .tips-title-input { width: 100%; height: 44px; background: #131418; border: 1px solid var(--tips-line); border-radius: 10px; padding: 0 14px; font-size: 18px; font-weight: 650; letter-spacing: -.2px; outline: none; color: var(--tips-text); }
.dsh-tips-root .tips-title-input::placeholder, .dsh-tips-root .tips-body-input::placeholder { color: #5e606b; }
.dsh-tips-root .tips-title-input:focus, .dsh-tips-root .tips-body-input:focus { border-color: var(--tips-accent-border); box-shadow: 0 0 0 3px rgba(139,124,246,.10); }
.dsh-tips-root.variant-tab .tips-title-input { height: 38px; font-size: 15px; }
.dsh-tips-root .tips-editor-body-head { display: flex; align-items: center; justify-content: space-between; margin: 15px 0 7px; gap: 8px; flex-wrap: wrap; }
.dsh-tips-root .tips-md-hint { font-size: 11px; color: var(--tips-dim); display: flex; align-items: center; gap: 5px; }
.dsh-tips-root .tips-md-hint .tips-ic { width: 13px; height: 13px; }
.dsh-tips-root .tips-toolbar { display: flex; align-items: center; gap: 2px; padding: 5px 6px; border: 1px solid var(--tips-line); border-bottom: 0; border-radius: 10px 10px 0 0; background: #15161a; }
.dsh-tips-root .tips-toolbar button { width: 28px; height: 26px; border: 0; background: transparent; color: var(--tips-muted); border-radius: 6px; display: grid; place-items: center; }
.dsh-tips-root .tips-toolbar button:hover { background: #25262e; color: var(--tips-text); }
.dsh-tips-root .tips-toolbar .tb-sep { width: 1px; height: 16px; background: var(--tips-line); margin: 0 4px; }
.dsh-tips-root .tips-toolbar .tb-note { margin-left: auto; font-size: 10.5px; color: var(--tips-dim); padding-right: 4px; }
.dsh-tips-root .tips-body-input { width: 100%; height: 260px; resize: vertical; display: block; background: #131418; border: 1px solid var(--tips-line); border-radius: 0 0 10px 10px; padding: 12px 14px; font-family: var(--tips-mono); font-size: 12px; line-height: 1.75; color: #dedbea; outline: none; }
.dsh-tips-root.variant-tab .tips-body-input { height: 180px; }
.dsh-tips-root .tips-color-sect { margin-top: 15px; display: flex; align-items: center; gap: 11px; flex-wrap: wrap; }
.dsh-tips-root .tips-color-sect .label { font-size: 11px; color: var(--tips-muted); letter-spacing: .4px; }
.dsh-tips-root .tips-color-options { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.dsh-tips-root .tips-color-opt { height: 30px; border-radius: 8px; border: 1px solid var(--tips-line); background: #15161a; color: #c3c4cd; padding: 0 9px; display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; }
.dsh-tips-root .tips-color-opt:hover { border-color: #3c3d46; background: #1b1c21; }
.dsh-tips-root .tips-color-opt.selected { border-color: var(--tips-accent-border); background: var(--tips-accent-soft); color: #ece9ff; }
.dsh-tips-root .tips-color-opt .tips-swatch { width: 12px; height: 12px; border: 0; box-shadow: inset 0 0 0 1px rgba(0,0,0,.2); }
.dsh-tips-root .tips-editor-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--tips-line-soft); flex-wrap: wrap; }
.dsh-tips-root .tips-editor-status { font-size: 11px; color: var(--tips-dim); display: flex; align-items: center; gap: 6px; }
.dsh-tips-root .tips-editor-status::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: #6f7180; }
.dsh-tips-root .tips-editor-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }

/* state / banner */
.dsh-tips-root .tips-state { min-height: 320px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; color: var(--tips-muted); font-size: 12.5px; }
.dsh-tips-root .tips-state-icon { width: 44px; height: 44px; border-radius: 12px; border: 1px solid #30313b; background: #1b1c22; display: grid; place-items: center; color: #9d94df; }
.dsh-tips-root .tips-state-icon .tips-ic { width: 21px; height: 21px; }
.dsh-tips-root .tips-state h3 { margin: 0; font-size: 15px; color: #ececf2; font-weight: 650; }
.dsh-tips-root .tips-state p { margin: 0; max-width: 420px; line-height: 1.65; }
.dsh-tips-root .tips-spinner { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #2f303b; border-top-color: var(--tips-accent); animation: tips-spin .8s linear infinite; }
@keyframes tips-spin { to { transform: rotate(360deg); } }
.dsh-tips-root .tips-banner { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 14px; padding: 9px 11px; border-radius: 9px; border: 1px solid rgba(248,113,113,.28); background: var(--tips-danger-soft); color: #ffd0d0; font-size: 12px; line-height: 1.55; }
.dsh-tips-root .tips-banner .tips-ic { width: 15px; height: 15px; margin-top: 1px; color: #ffb4b4; }
.dsh-tips-root .tips-banner span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.dsh-tips-root .tips-banner button { border: 0; background: transparent; color: #ffb4b4; padding: 0 2px; display: grid; place-items: center; }
.dsh-tips-root .tips-banner button .tips-ic { width: 13px; height: 13px; }

/* modal */
.dsh-tips-root .tips-modal-backdrop { position: fixed; inset: 0; background: rgba(5,5,8,.68); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 1000; padding: 20px; }
.dsh-tips-root .tips-modal { width: 410px; max-width: calc(100vw - 40px); border: 1px solid #34353e; border-radius: 16px; background: #1b1c22; box-shadow: 0 28px 80px rgba(0,0,0,.55); padding: 24px 24px 20px; }
.dsh-tips-root .tips-modal-icon { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--tips-danger-soft); color: #ffb0b0; border: 1px solid rgba(248,113,113,.25); margin-bottom: 13px; }
.dsh-tips-root .tips-modal h2 { margin: 0 0 6px; font-size: 16.5px; font-weight: 650; letter-spacing: -.1px; }
.dsh-tips-root .tips-modal p { margin: 0; color: var(--tips-muted); font-size: 12.5px; line-height: 1.65; }
.dsh-tips-root .tips-modal p b { color: #f0f1f4; font-weight: 600; }
.dsh-tips-root .tips-modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px; }
.dsh-tips-root .tips-modal-actions .tips-btn { min-width: 78px; justify-content: center; }
.dsh-tips-root .tips-btn-danger-solid { background: #e05252; border-color: #ef6a6a; color: white; font-weight: 600; }
.dsh-tips-root .tips-btn-danger-solid:hover { background: #ef6060; }

@container (max-width: 820px) {
  .dsh-tips-root .tips-page { padding: 20px 18px 24px; }
  .dsh-tips-root.variant-tab .tips-page { padding: 12px 13px 16px; }
  .dsh-tips-root .tips-head { margin-bottom: 16px; }
  .dsh-tips-root .tips-head-icon { width: 36px; height: 36px; border-radius: 10px; }
  .dsh-tips-root .tips-head-icon .tips-ic { width: 18px; height: 18px; }
  .dsh-tips-root .tips-kicker { display: none; }
  .dsh-tips-root h1 { font-size: 20px; }
  .dsh-tips-root .tips-lede { font-size: 11.5px; margin-top: 4px; }
  .dsh-tips-root .tips-wall { grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
  .dsh-tips-root .tips-card, .dsh-tips-root.variant-tab .tips-card { min-height: 82px; padding: 9px 10px 8px; border-radius: 10px; }
  .dsh-tips-root .tips-card-top { margin-bottom: 5px; font-size: 9.5px; }
  .dsh-tips-root .tips-card h3 { font-size: 12.5px; }
  .dsh-tips-root .tips-card-foot { padding-top: 6px; font-size: 9.5px; }
  .dsh-tips-root .tips-paper { padding: 20px 18px 24px; border-radius: 13px; }
  .dsh-tips-root .tips-paper h1 { font-size: 22px; margin-bottom: 13px; }
  .dsh-tips-root .tips-md { font-size: 12.5px; }
  .dsh-tips-root .tips-editor-card { padding: 16px 14px 14px; border-radius: 12px; }
  .dsh-tips-root .tips-detail-top { align-items: flex-start; }
  .dsh-tips-root .tips-actions { gap: 6px; }
}

/* ── Desktop-pin affordance ─────────────────────────────────────────────── */
.dsh-tips-root .tips-card-wrap { position: relative; min-width: 0; }
.dsh-tips-root .tips-card-wrap .tips-card { width: 100%; height: 100%; }
.dsh-tips-root .tips-card-wrap .tips-card-top { padding-right: 25px; }
.dsh-tips-root .tips-pin-btn {
  position: absolute; top: 7px; right: 7px; z-index: 2; width: 25px; height: 25px;
  display: grid; place-items: center; padding: 0; border-radius: 7px;
  border: 1px solid transparent; background: transparent; color: color-mix(in srgb, var(--nc-ink) 48%, transparent);
  opacity: .56; transition: opacity .15s ease, background .15s ease, color .15s ease, border-color .15s ease;
}
.dsh-tips-root .tips-pin-btn .tips-ic { width: 13px; height: 13px; }
.dsh-tips-root .tips-card-wrap:hover .tips-pin-btn, .dsh-tips-root .tips-pin-btn:focus-visible { opacity: 1; }
.dsh-tips-root .tips-pin-btn:hover { background: var(--nc-soft); border-color: var(--nc-border); color: var(--nc-ink); }
.dsh-tips-root .tips-pin-btn.is-on { opacity: 1; color: var(--nc-accent); background: var(--nc-soft); border-color: var(--nc-border); }
.dsh-tips-root .tips-pin-btn:disabled { opacity: .35; cursor: default; }
.dsh-tips-root .tips-btn.is-pinned { color: var(--nc-accent, #a78bfa); border-color: var(--nc-border, rgba(167,139,250,.4)); background: var(--nc-soft, rgba(167,139,250,.12)); }
.dsh-tips-root .tips-btn.is-pinned .tips-ic { color: inherit; }
`

  function ensureStyle() {
    if (typeof document === 'undefined' || document.head === null || document.head === undefined) return
    // HMR / a plugin reload can leave the previous build's <style> in place.
    // Always refresh its text so new CSS (e.g. table borders) is not lost while
    // the old rules keep matching the new DOM.
    const existing = document.getElementById('dsh-tips-style')
    if (existing !== null) {
      if (existing.textContent !== CSS) existing.textContent = CSS
      return
    }
    const style = document.createElement('style')
    style.id = 'dsh-tips-style'
    style.textContent = CSS
    document.head.appendChild(style)
  }

  // Refresh/install the stylesheet at module evaluation, not only when an app
  // mounts: a hot-reloaded client module must replace a stale style tag even if
  // the already-mounted view is not remounted.
  ensureStyle()

  // ── Markdown ─────────────────────────────────────────────────────────────
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
  }

  /** Escape first, then re-introduce only our own safe tags. */
  function renderInline(raw) {
    const codes = []
    let text = escapeHtml(raw).replace(/`([^`]+)`/g, (_, code) => {
      codes.push(code)
      return `\u0000${codes.length - 1}\u0000`
    })
    text = text
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    return text.replace(/\u0000(\d+)\u0000/g, (_, index) => `<code>${codes[Number(index)]}</code>`)
  }

  /** Split one GFM-style table row; outer pipes are optional, `\|` and pipes inside code spans stay literal. */
  function splitTableRow(line) {
    let source = String(line ?? '').trim()
    if (source.startsWith('|')) source = source.slice(1)
    if (source.endsWith('|') && !source.endsWith('\\|')) source = source.slice(0, -1)
    const cells = []
    let current = ''
    let inCode = false
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i]
      if (ch === '\\' && source[i + 1] === '|') {
        current += '|'
        i += 1
        continue
      }
      if (ch === '`') {
        inCode = !inCode
        current += ch
        continue
      }
      if (ch === '|' && !inCode) {
        cells.push(current.trim())
        current = ''
        continue
      }
      current += ch
    }
    cells.push(current.trim())
    return cells
  }

  /** A GFM delimiter row: `:?-+:?` per cell, with at least one pipe on the line. */
  function isTableDelimiterRow(line) {
    if (!line.includes('|')) return false
    const cells = splitTableRow(line)
    return cells.length > 0 && cells.every(cell => /^:?-+:?$/.test(cell))
  }

  function isTableBodyRow(line) {
    if (line.trim() === '' || !line.includes('|')) return false
    if (/^\s*(?:#{1,6}\s|>|`{3,}|~{3,}|[-*+]\s|\d+\.\s)/.test(line)) return false
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return false
    return true
  }

  /**
   * Detect a table start. Outer pipes are optional (the shape this app's own
   * notes use, e.g. `1|2|3` + `-|-|-`); the header and delimiter must have the
   * same number of cells, and the header must not be another block marker.
   */
  function tableStartsAt(lines, index) {
    if (index + 1 >= lines.length) return false
    const header = lines[index]
    const delimiter = lines[index + 1]
    if (!header.includes('|')) return false
    if (/^\s*(?:[-*+]\s|\d+\.\s|>|#{1,6}\s|`{3,}|~{3,})/.test(header)) return false
    if (!isTableDelimiterRow(delimiter)) return false
    return splitTableRow(header).length === splitTableRow(delimiter).length
  }

  function renderTable(headerLine, delimiterLine, rowLines) {
    const headers = splitTableRow(headerLine)
    const alignments = splitTableRow(delimiterLine).map(cell => {
      const left = cell.startsWith(':')
      const right = cell.endsWith(':')
      return left && right ? 'center' : right ? 'right' : left ? 'left' : ''
    })
    const alignAttr = alignment => alignment === '' ? '' : ` style="text-align:${alignment}"`
    const cellHtml = (tag, text, index) => `<${tag}${alignAttr(alignments[index] ?? '')}>${text === '' ? '&nbsp;' : renderInline(text)}</${tag}>`
    const head = `<tr>${headers.map((cell, index) => cellHtml('th', cell, index)).join('')}</tr>`
    const body = rowLines.map(line => {
      const cells = splitTableRow(line)
      return `<tr>${headers.map((_, index) => cellHtml('td', cells[index] ?? '', index)).join('')}</tr>`
    }).join('')
    return `<div class="tips-table-wrap"><table class="tips-table"><thead>${head}</thead>${body === '' ? '' : `<tbody>${body}</tbody>`}</table></div>`
  }

  /**
   * A deliberately small GitHub-flavoured Markdown subset: headings, lists /
   * task lists, tables (outer pipes optional, alignment supported),
   * blockquotes, horizontal rules, fenced code, inline code, bold/italic/
   * strikethrough and http(s) links. Raw HTML is never interpreted (everything
   * is escaped first), and a table is only recognised when both the header and
   * delimiter rows have the same cell count.
   */
  function renderMarkdown(source) {
    const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
    const out = []
    let paragraph = []
    let index = 0
    const flush = () => {
      if (paragraph.length > 0) {
        out.push(`<p>${renderInline(paragraph.join(' '))}</p>`)
        paragraph = []
      }
    }
    while (index < lines.length) {
      const line = lines[index]
      const fence = line.match(/^(`{3,}|~{3,})\s*(.*)$/)
      if (fence !== null) {
        flush()
        const mark = fence[1][0]
        const length = fence[1].length
        const lang = fence[2].trim()
        const closer = new RegExp(`^${mark}{${length},}\\s*$`)
        index += 1
        const code = []
        while (index < lines.length && !closer.test(lines[index])) {
          code.push(lines[index])
          index += 1
        }
        if (index < lines.length) index += 1
        out.push(`<pre>${lang ? `<div class="code-cap">${escapeHtml(lang)}</div>` : ''}<code>${escapeHtml(code.join('\n'))}</code></pre>`)
        continue
      }
      const heading = line.match(/^(#{1,6})\s+(.*)$/)
      if (heading !== null) {
        flush()
        const level = Math.min(6, Math.max(2, heading[1].length))
        out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`)
        index += 1
        continue
      }
      if (tableStartsAt(lines, index)) {
        flush()
        const header = lines[index]
        const delimiter = lines[index + 1]
        index += 2
        const rows = []
        while (index < lines.length && isTableBodyRow(lines[index])) {
          rows.push(lines[index])
          index += 1
        }
        out.push(renderTable(header, delimiter, rows))
        continue
      }
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        flush()
        out.push('<hr>')
        index += 1
        continue
      }
      if (/^>\s?/.test(line)) {
        flush()
        const quoted = []
        while (index < lines.length && /^>\s?/.test(lines[index])) {
          quoted.push(lines[index].replace(/^>\s?/, ''))
          index += 1
        }
        out.push(`<blockquote><p>${renderInline(quoted.join(' '))}</p></blockquote>`)
        continue
      }
      if (/^\s*[-*]\s+/.test(line)) {
        flush()
        const items = []
        while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) {
          const body = lines[index].replace(/^\s*[-*]\s+/, '')
          index += 1
          const task = body.match(/^\[([ xX])\]\s+(.*)$/)
          if (task) {
            items.push(`<li class="task"><input type="checkbox" disabled${task[1].toLowerCase() === 'x' ? ' checked' : ''}>${renderInline(task[2])}</li>`)
          } else {
            items.push(`<li>${renderInline(body)}</li>`)
          }
        }
        out.push(`<ul>${items.join('')}</ul>`)
        continue
      }
      if (/^\s*\d+\.\s+/.test(line)) {
        flush()
        const items = []
        while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
          items.push(`<li>${renderInline(lines[index].replace(/^\s*\d+\.\s+/, ''))}</li>`)
          index += 1
        }
        out.push(`<ol>${items.join('')}</ol>`)
        continue
      }
      if (line.trim() === '') { flush(); index += 1; continue }
      paragraph.push(line.trim())
      index += 1
    }
    flush()
    return out.join('\n')
  }

  // ── time ─────────────────────────────────────────────────────────────────
  function formatTime(value, now = Date.now()) {
    const stamp = Number(value)
    if (!Number.isFinite(stamp)) return ''
    const diff = Math.max(0, now - stamp)
    if (diff < 60_000) return '刚刚'
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
    const date = new Date(stamp)
    const current = new Date(now)
    const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const days = Math.round((dayStart(current) - dayStart(date)) / 86_400_000)
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    if (days <= 0) return `今天 ${hh}:${mm}`
    if (days === 1) return '昨天'
    if (date.getFullYear() === current.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日`
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  }

  // ── HTTP API + preview API ───────────────────────────────────────────────
  function createHttpApi() {
    // The trailing slash matters: `new URL('notes', base)` resolves relative
    // to the prefix only when the base ends with `/`.
    const base = () => new URL('api/dsh-tips/', document.baseURI)
    async function request(method, path, body) {
      const url = new URL(path, base())
      let response
      try {
        response = await fetch(url.href, {
          method,
          credentials: 'same-origin',
          cache: 'no-store',
          headers: body === undefined ? {} : { 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        })
      } catch (error) {
        throw new Error(`无法连接便笺服务：${error?.message ?? error}`)
      }
      let payload = null
      try { payload = await response.json() } catch { /* non-JSON error page */ }
      if (!response.ok || payload === null || payload.ok !== true) {
        const message = payload?.error?.message ?? `便笺请求失败（HTTP ${response.status}）`
        const error = new Error(message)
        error.code = payload?.error?.code ?? 'http-error'
        throw error
      }
      return payload.value
    }
    return {
      async list() { return (await request('GET', 'notes'))?.notes ?? [] },
      async create(input) { return (await request('POST', 'notes', input))?.note },
      async update(id, patch) { return (await request('PATCH', `notes/${encodeURIComponent(id)}`, patch))?.note },
      async remove(id) { await request('DELETE', `notes/${encodeURIComponent(id)}`); return id },
      async desktopStatus() { return await request('GET', 'desktop') },
      async openDesktop(id) { return await request('POST', 'desktop/open', { id }) },
      async closeDesktop(id) { return await request('POST', 'desktop/close', { id }) },
    }
  }

  const SAMPLE_NOTES = [
    ['DSH-Tips 交互草稿', 'indigo', 0, `## 这次想做什么

把「便笺」做成一块**随手能记、打开就能看**的便签墙，而不是又一个复杂的笔记系统。

- 平时**只显示标题**，扫一眼就知道有什么
- 点开卡片，查看完整 **Markdown** 内容
- 背景色用来区分主题，而不是靠文件夹
- 旧便笺随时可以编辑、换色或删除

> 先做轻，再做全。

### 交互约定

1. 左上角「便笺」或底栏「便笺」进入
2. 点击卡片进入详情；\`Esc\` 或「全部便笺」返回
3. 右上角切换背景色、编辑、删除；删除前二次确认`],
    ['周五发布检查清单', 'amber', 3_600_000, `## 发布前

- [x] 回归测试跑通
- [x] README 与更新记录补齐
- [ ] 检查安装包里的默认开启项
- [ ] 给用户发一条更新说明

> 记得把长图截成两张，方便手机看。`],
    ['读书笔记 · 《置身事内》', 'mint', 86_400_000, `## 摘记

**地方政府**不只是“守夜人”，也是经济发展的深度参与者。

- 土地财政与城市化
- 产业政策的边界
- 债务与风险

> 理解现实，比评价现实更难。`],
    ['周末想做的事', 'pink', 2 * 86_400_000, `## 慢一点

1. 去河边走一圈，不看手机
2. 把阳台那盆薄荷换盆
3. 看一部一直没看的电影
4. 给家里打个电话`],
    ['SSH 端口转发备忘', 'sky', 4 * 86_400_000, `## 常用命令

\`\`\`bash
ssh -N -L 8080:127.0.0.1:8080 user@host
ssh -J jump user@inner
\`\`\`

- 本地 8080 -> 远端 8080
- 排查时先看 \`ss -ltnp\``],
    ['随想：把复杂留给自己', 'graphite', 6 * 86_400_000, `## 留给自己的话

好的工具不是把更多功能堆到眼前，而是把**下一步**变得足够清楚。

> 如果一个按钮需要解释，它可能属于设置页，而不是主界面。`],
    ['灵感：把入口做成一句话', 'amber', 7 * 86_400_000, `## 入口

左上角一个「便笺」，右侧栏、底栏的 + 里也能找到它。

> 入口不需要教程，看见就会点。`],
    ['待读：Markdown 写法速查', 'mint', 8 * 86_400_000, `## 速查

- 标题、列表、引用
- **粗体**、*斜体*、行内代码
- 代码块与任务清单`],
    ['年底前想完成的小事', 'sky', 10 * 86_400_000, `## 清单

- [ ] 把桌面收拾干净
- [ ] 整理今年的照片
- [ ] 给 2027 写一页计划`],
    ['语音速记：试试 SenseVoice', 'pink', 11 * 86_400_000, `## 想法

把随口说的几句话转成便笺。`],
    ['11 月家庭账单', 'amber', 12 * 86_400_000, `## 待核对

- 水电网
- 物业
- 交通`],
    ['12 月书单', 'mint', 13 * 86_400_000, `## 慢慢读

1. 《置身事内》
2. 《原则》
3. 一本轻松的小说`],
  ]

  /** Preview/test API over localStorage, seeded with the design's sample wall. */
  function createLocalApi(options = {}) {
    const storageKey = options.storageKey ?? 'dsh-tips-preview-v1'
    const now = options.now ?? Date.now()
    let notes = null
    const read = () => {
      if (notes !== null) return notes
      try {
        if (!location.search.includes('reset')) {
          const raw = window.localStorage.getItem(storageKey)
          if (raw !== null) {
            const parsed = JSON.parse(raw)
            if (Array.isArray(parsed)) { notes = parsed; return notes }
          }
        }
      } catch { /* storage unavailable */ }
      notes = options.seed === false ? [] : SAMPLE_NOTES.map(([title, color, ago, body], index) => ({
        id: `sample-${index + 1}`,
        title,
        body,
        color,
        createdAt: now - ago - 60_000,
        updatedAt: now - ago,
      }))
      return notes
    }
    const write = () => {
      try { window.localStorage.setItem(storageKey, JSON.stringify(notes)) } catch { /* preview only */ }
    }
    const sort = () => [...read()].sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt)
    return {
      async list() { return sort().map(note => ({ ...note })) },
      async create(input) {
        const list = read()
        const stamp = Date.now()
        const note = {
          id: `preview-${stamp}-${Math.random().toString(36).slice(2, 7)}`,
          title: String(input.title ?? '').trim() || '无标题便笺',
          body: String(input.body ?? ''),
          color: COLORS[input.color] ? input.color : DEFAULT_COLOR,
          createdAt: stamp,
          updatedAt: stamp,
        }
        list.unshift(note)
        write()
        return { ...note }
      },
      async update(id, patch) {
        if (Date.now() < 0) throw new Error('unreachable')
        const list = read()
        const note = list.find(item => item.id === id)
        if (note === undefined) throw new Error('便笺不存在或已被删除')
        if (patch.title !== undefined) note.title = String(patch.title).trim() || '无标题便笺'
        if (patch.body !== undefined) note.body = String(patch.body)
        if (patch.color !== undefined && COLORS[patch.color]) note.color = patch.color
        note.updatedAt = Date.now()
        write()
        return { ...note }
      },
      async remove(id) {
        const list = read()
        const index = list.findIndex(item => item.id === id)
        if (index === -1) throw new Error('便笺不存在或已被删除')
        list.splice(index, 1)
        write()
        return id
      },
      // Local preview has no Electron desktop helper; hide the pin affordance.
      async desktopStatus() { return { open: [], available: false } },
    }
  }

  // ── shared store ─────────────────────────────────────────────────────────
  function sortNotes(list) {
    return [...list].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || (b.createdAt ?? 0) - (a.createdAt ?? 0))
  }

  function errorText(error) {
    if (error === null || error === undefined) return '操作失败，请稍后重试'
    if (typeof error === 'string') return error
    return String(error.message ?? error)
  }

  function createTipsStore(options = {}) {
    const api = options.api
    let state = {
      status: options.initial === undefined ? 'idle' : 'ready',
      notes: options.initial === undefined ? [] : sortNotes(options.initial.map(note => ({ ...note }))),
      error: null,
      desktopOpen: [],
      desktopAvailable: false,
      desktopError: null,
    }
    let loading = null
    let desktopWatch = null
    const listeners = new Set()
    const emit = (patch) => {
      state = { ...state, ...patch }
      for (const listener of [...listeners]) {
        try { listener() } catch (error) { console.error('[dsh-tips] store listener failed', error) }
      }
    }
    const getSnapshot = () => state
    const subscribe = (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
    const refreshDesktop = async () => {
      if (api === undefined || typeof api.desktopStatus !== 'function') return
      try {
        const value = await api.desktopStatus()
        const nextOpen = Array.isArray(value?.open) ? [...new Set(value.open.filter(id => typeof id === 'string'))] : []
        const nextAvailable = value?.available === true
        const nextError = typeof value?.error === 'string' && value.error !== '' ? value.error : null
        const unchanged = nextAvailable === state.desktopAvailable
          && nextError === state.desktopError
          && nextOpen.length === state.desktopOpen.length
          && nextOpen.every((id, index) => id === state.desktopOpen[index])
        // Polling must NOT emit on an unchanged answer: every emit re-renders the
        // app, which would rebuild the editor DOM and steal focus / drop drafts.
        if (unchanged) return
        emit({ desktopOpen: nextOpen, desktopAvailable: nextAvailable, desktopError: nextError })
      } catch (error) {
        const nextError = errorText(error)
        if (state.desktopAvailable === false && state.desktopOpen.length === 0 && state.desktopError === nextError) return
        emit({ desktopOpen: [], desktopAvailable: false, desktopError: nextError })
      }
    }
    const startDesktopWatch = () => {
      if (desktopWatch !== null || api === undefined || typeof api.desktopStatus !== 'function' || typeof setInterval !== 'function') return
      desktopWatch = setInterval(() => {
        if (state.status === 'ready') void refreshDesktop()
      }, 2500)
      desktopWatch.unref?.()
    }
    const load = async (force = false) => {
      if (api === undefined) return
      if (!force && state.status === 'ready') return
      if (loading !== null) return loading
      emit({ status: 'loading', error: null })
      loading = (async () => {
        try {
          const notes = await api.list()
          emit({ notes: sortNotes(notes.map(note => ({ ...note }))), status: 'ready', error: null })
          await refreshDesktop()
          startDesktopWatch()
        } catch (error) {
          emit({ status: 'error', error: errorText(error) })
        } finally {
          loading = null
        }
      })()
      return loading
    }
    const create = async (input) => {
      const note = await api.create(input)
      emit({ notes: sortNotes([note, ...state.notes]), status: 'ready', error: null })
      return note
    }
    const update = async (id, patch) => {
      const note = await api.update(id, patch)
      emit({ notes: sortNotes(state.notes.map(item => item.id === id ? note : item)), status: 'ready', error: null })
      return note
    }
    const remove = async (id) => {
      await api.remove(id)
      emit({ notes: state.notes.filter(item => item.id !== id), status: 'ready', error: null })
    }
    const openDesktop = async (id) => {
      const result = await api.openDesktop(id)
      emit({
        desktopOpen: [...new Set([...state.desktopOpen, id])],
        desktopAvailable: true,
        desktopError: null,
      })
      return result
    }
    const closeDesktop = async (id) => {
      const result = await api.closeDesktop(id)
      emit({ desktopOpen: state.desktopOpen.filter(item => item !== id), desktopError: null })
      return result
    }
    return { getSnapshot, subscribe, load, create, update, remove, refreshDesktop, openDesktop, closeDesktop }
  }

  // ── UI ───────────────────────────────────────────────────────────────────
  function colorOf(note) {
    return note !== null && note !== undefined && COLORS[note.color] ? note.color : DEFAULT_COLOR
  }

  function swatchHtml(selected, action, big = false) {
    return COLOR_ORDER.map(key => {
      const color = COLORS[key]
      const active = key === selected
      return `<button type="button" class="tips-swatch-btn${active ? ' selected' : ''}" data-action="${action}" data-color="${key}" title="${color.label}" aria-label="背景色：${color.label}" aria-pressed="${active}"><span class="tips-swatch" style="--tips-swatch:${color.accent}"></span></button>`
    }).join('')
  }

  const TOOLBAR = [
    ['bold', '粗体', ICON.bold],
    ['italic', '斜体', ICON.italic],
    ['sep', '', ''],
    ['heading', '标题', 'H<sub style="font-size:8px">2</sub>'],
    ['list', '无序列表', ICON.list],
    ['code', '代码', ICON.code],
    ['quote', '引用', ICON.quote],
  ].map(([kind, label, glyph]) => {
    if (kind === 'sep') return '<span class="tb-sep"></span>'
    return `<button type="button" data-md="${kind}" title="${label}" aria-label="${label}">${glyph}</button>`
  }).join('')

  function applyMarkdownFormat(textarea, kind) {
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const value = textarea.value
    const selected = value.slice(start, end)
    let next = value
    let cursor = end
    if (kind === 'bold') { const text = selected || '粗体文字'; next = value.slice(0, start) + `**${text}**` + value.slice(end); cursor = start + 2 + text.length }
    else if (kind === 'italic') { const text = selected || '斜体文字'; next = value.slice(0, start) + `*${text}*` + value.slice(end); cursor = start + 1 + text.length }
    else if (kind === 'code') { const text = selected || '代码'; next = value.slice(0, start) + '`' + text + '`' + value.slice(end); cursor = start + 1 + text.length }
    else if (kind === 'heading') { const text = selected || '标题'; next = value.slice(0, start) + '## ' + text + value.slice(end); cursor = start + 3 + text.length }
    else if (kind === 'list') { const text = selected || '列表项'; next = value.slice(0, start) + '- ' + text + value.slice(end); cursor = start + 2 + text.length }
    else if (kind === 'quote') { const text = selected || '引用内容'; next = value.slice(0, start) + '> ' + text + value.slice(end); cursor = start + 2 + text.length }
    textarea.value = next
    textarea.focus()
    textarea.setSelectionRange(cursor, cursor)
  }

  /**
   * Mount the note wall into a DOM element.
   * @param {{ variant?: 'main'|'tab', store: ReturnType<typeof createTipsStore> }} options
   */
  function createApp(options) {
    ensureStyle()
    const variant = options.variant === 'tab' ? 'tab' : 'main'
    const store = options.store
    const root = document.createElement('div')
    root.className = `dsh-tips-root variant-${variant}`
    root.dataset.tipsVariant = variant
    root.tabIndex = -1
    root.setAttribute('role', 'region')
    root.setAttribute('aria-label', '便笺')

    const state = {
      view: 'list',
      selectedId: null,
      editor: null,
      modalId: null,
      actionError: '',
      focusTitle: false,
      desktopBusyId: null,
    }
    let saving = false
    let destroying = false
    let unsubscribe = null

    const snapshot = () => store.getSnapshot()
    const noteById = (id) => snapshot().notes.find(note => note.id === id)
    const esc = escapeHtml

    function setBusy(busy) {
      root.querySelectorAll('[data-action="save"], [data-action="delete"], [data-action="confirm-delete"], [data-action="edit"], [data-action="new"]').forEach(button => {
        if (busy) button.setAttribute('disabled', '')
        else button.removeAttribute('disabled')
      })
    }

    function headerMain(notes) {
      return `<div class="tips-head">
        <div class="tips-head-main">
          <div class="tips-head-icon">${ICON.note}</div>
          <div>
            <div class="tips-kicker">STICKY NOTES</div>
            <h1>便笺 <span class="tips-count">${notes.length}</span></h1>
            <p class="tips-lede">随手记下，稍后再看。平时只显示标题，点开查看 Markdown 详情。</p>
          </div>
        </div>
        <button type="button" class="tips-btn tips-btn-primary" data-action="new">${ICON.plus}新建便笺</button>
      </div>`
    }

    function headerTab(notes) {
      return `<div class="tips-tab-head">
        <div class="tips-tab-title">${ICON.note}便笺 <span class="tips-count">${notes.length}</span></div>
        <button type="button" class="tips-btn tips-btn-primary tips-btn-sm" data-action="new">${ICON.plus}新建</button>
      </div>`
    }

    function cardHtml(note) {
      const color = colorOf(note)
      const snap = snapshot()
      const onDesktop = snap.desktopOpen.includes(note.id)
      const pin = snap.desktopAvailable === true
        ? `<button type="button" class="tips-pin-btn${onDesktop ? ' is-on' : ''}" data-action="toggle-desktop" data-id="${esc(note.id)}" aria-label="${onDesktop ? '从桌面移除' : '钉到桌面'}" aria-pressed="${onDesktop}" title="${onDesktop ? '从桌面移除（便笺本身保留）' : '钉到桌面：置顶、磨砂玻璃、可拖动'}" ${state.desktopBusyId === note.id ? 'disabled' : ''}>${ICON.pin}</button>`
        : ''
      return `<div class="tips-card-wrap" data-color="${color}">
        ${pin}
        <button type="button" class="tips-card" data-color="${color}" data-action="open" data-id="${esc(note.id)}" data-tips-note="${esc(note.id)}" title="打开「${esc(note.title)}」">
        <span class="tips-card-top"><span class="tips-dot"></span><span>${COLORS[color].label}</span><span class="tips-card-date">${esc(formatTime(note.updatedAt))}</span></span>
        <h3>${esc(note.title)}</h3>
        <span class="tips-card-foot"><span>Markdown 便笺</span><span class="tips-card-arrow">${ICON.arrow}</span></span>
      </button></div>`
    }

    function listHtml(notes) {
      const header = variant === 'main' ? headerMain(notes) : headerTab(notes)
      const body = notes.length === 0
        ? `<div class="tips-empty"><span class="tips-empty-icon">${ICON.note}</span><h3>还没有便笺</h3><p>记下第一句话，稍后再回来展开。</p><button type="button" class="tips-btn tips-btn-primary" data-action="new">${ICON.plus}新建第一张便笺</button></div>`
        : `<div class="tips-wall">${notes.map(cardHtml).join('')}</div>`
      return `<div class="tips-page">${header}${body}</div>`
    }

    function detailHtml(note) {
      const color = colorOf(note)
      const snap = snapshot()
      const onDesktop = snap.desktopOpen.includes(note.id)
      const desktopButton = snap.desktopAvailable === true
        ? `<button type="button" class="tips-btn tips-btn-sm${onDesktop ? ' is-pinned' : ''}" data-action="toggle-desktop" data-id="${esc(note.id)}" aria-pressed="${onDesktop}" ${state.desktopBusyId === note.id ? 'disabled' : ''}>${ICON.pin}${state.desktopBusyId === note.id ? '处理中…' : onDesktop ? '已在桌面' : '钉到桌面'}</button><span class="tips-vsep"></span>`
        : ''
      return `<div class="tips-page">
        ${variant === 'main' ? '' : headerTab(snapshot().notes)}
        <div class="tips-detail">
          <div class="tips-detail-top">
            <button type="button" class="tips-back" data-action="back">${ICON.back}全部便笺</button>
            <div class="tips-actions">
              <span class="tips-swatch-label">背景色</span>
              <div class="tips-swatches" role="group" aria-label="切换背景色">${swatchHtml(color, 'color')}</div>
              <span class="tips-vsep"></span>
              ${desktopButton}
              <button type="button" class="tips-btn tips-btn-sm" data-action="edit">${ICON.edit}编辑</button>
              <button type="button" class="tips-btn tips-btn-sm tips-btn-danger" data-action="delete">${ICON.trash}删除</button>
            </div>
          </div>
          <article class="tips-paper" data-color="${color}">
            <div class="tips-paper-inner">
              <div class="tips-paper-meta"><span class="tips-dot"></span><span>${COLORS[color].label}便笺</span><span class="sep">·</span><span>最后编辑 ${esc(formatTime(note.updatedAt))}</span><span class="sep">·</span><span>Markdown</span></div>
              <h1>${esc(note.title)}</h1>
              <div class="tips-md" data-tips-markdown>${renderMarkdown(note.body)}</div>
            </div>
          </article>
        </div>
      </div>`
    }

    function editHtml(editor) {
      const isNew = editor.id === null
      const color = colorOf(editor)
      const toolbar = TOOLBAR.replace('H<sub style="font-size:8px">2</sub>', '<span style="font-size:11px;font-weight:700">H<sub style="font-size:8px">2</sub></span>')
      return `<div class="tips-page">
        ${variant === 'main' ? '' : headerTab(snapshot().notes)}
        <div class="tips-editor">
          <div class="tips-detail-top">
            <button type="button" class="tips-back" data-action="cancel">${ICON.back}${isNew ? '返回便笺' : '取消编辑'}</button>
            ${isNew ? '' : `<div class="tips-actions"><button type="button" class="tips-btn tips-btn-sm tips-btn-danger" data-action="delete">${ICON.trash}删除便笺</button></div>`}
          </div>
          <div class="tips-editor-card">
            <div class="tips-field-label">标题<span style="color:#7f8190;font-weight:400;letter-spacing:0">必填</span></div>
            <input class="tips-title-input" data-tips-title type="text" maxlength="${MAX_TITLE}" placeholder="给这张便笺起个标题…" value="${esc(editor.title)}">
            <div class="tips-editor-body-head">
              <div class="tips-field-label" style="margin:0">内容</div>
              <div class="tips-md-hint">${ICON.code}支持 Markdown · 保存后在详情页渲染</div>
            </div>
            <div class="tips-toolbar" role="toolbar" aria-label="Markdown 工具栏">${toolbar}<span class="tb-note">Markdown</span></div>
            <textarea class="tips-body-input" data-tips-body spellcheck="false" placeholder="写点什么…支持 # 标题、**粗体**、- 列表、行内代码等 Markdown 语法">${esc(editor.body)}</textarea>
            <div class="tips-color-sect">
              <span class="label">背景色</span>
              <div class="tips-color-options" role="group" aria-label="背景色">${COLOR_ORDER.map(key => `<button type="button" class="tips-color-opt${key === color ? ' selected' : ''}" data-action="edit-color" data-color="${key}" aria-pressed="${key === color}"><span class="tips-swatch" style="--tips-swatch:${COLORS[key].accent}"></span>${COLORS[key].label}</button>`).join('')}</div>
            </div>
            <div class="tips-editor-foot">
              <div class="tips-editor-status">${isNew ? '新便笺 · 保存后会出现在便笺墙' : '修改只影响这张便笺'}</div>
              <div class="tips-editor-actions">
                <button type="button" class="tips-btn tips-btn-ghost" data-action="cancel">取消</button>
                <button type="button" class="tips-btn tips-btn-primary" data-action="save">${ICON.check}${isNew ? '创建便笺' : '保存修改'}</button>
              </div>
            </div>
          </div>
        </div>
      </div>`
    }

    function stateHtml(status, message) {
      const header = variant === 'main' ? headerMain([]) : headerTab([])
      if (status === 'loading') {
        return `<div class="tips-page">${header}<div class="tips-state"><div class="tips-spinner" aria-label="加载中"></div><h3>正在读取便笺…</h3><p>便笺保存在 DSH Host 的本地数据文件里，稍等片刻。</p></div></div>`
      }
      return `<div class="tips-page">${header}<div class="tips-state"><div class="tips-state-icon">${ICON.warn}</div><h3>便笺加载失败</h3><p>${esc(message || '无法读取便笺数据')}</p><button type="button" class="tips-btn tips-btn-primary" data-action="retry">重新加载</button></div></div>`
    }

    function modalHtml(note) {
      return `<div class="tips-modal-backdrop" data-tips-backdrop>
        <div class="tips-modal" role="dialog" aria-modal="true" aria-labelledby="dsh-tips-modal-title">
          <div class="tips-modal-icon">${ICON.warn}</div>
          <h2 id="dsh-tips-modal-title">删除这条便笺？</h2>
          <p>「<b>${esc(note.title)}</b>」将被永久移除，此操作无法撤销。</p>
          <div class="tips-modal-actions">
            <button type="button" class="tips-btn tips-btn-ghost" data-action="cancel-delete">取消</button>
            <button type="button" class="tips-btn tips-btn-danger-solid" data-action="confirm-delete">删除</button>
          </div>
        </div>
      </div>`
    }

    function bannerHtml() {
      if (state.actionError === '') return ''
      return `<div class="tips-banner" role="alert">${ICON.warn}<span>${esc(state.actionError)}</span><button type="button" data-action="dismiss-error" aria-label="关闭错误提示">${ICON.close}</button></div>`
    }

    function render() {
      if (destroying) return
      const snap = snapshot()
      let content = ''
      if (snap.status === 'loading' && snap.notes.length === 0) {
        content = stateHtml('loading')
      } else if (snap.status === 'error' && snap.notes.length === 0) {
        content = stateHtml('error', snap.error)
      } else {
        if (state.view === 'detail') {
          const note = noteById(state.selectedId)
          if (note === undefined) { state.view = 'list'; state.selectedId = null }
        }
        if (state.view === 'edit' && state.editor?.id !== null && state.editor?.id !== undefined && noteById(state.editor.id) === undefined) {
          state.view = 'list'
          state.editor = null
        }
        if (state.view === 'detail') content = detailHtml(noteById(state.selectedId))
        else if (state.view === 'edit' && state.editor !== null) content = editHtml(state.editor)
        else content = listHtml(snap.notes)
      }
      const modal = state.modalId !== null ? noteById(state.modalId) : undefined
      root.innerHTML = `${bannerHtml()}${content}${modal === undefined ? '' : modalHtml(modal)}`
      if (state.focusTitle) {
        state.focusTitle = false
        const input = root.querySelector('[data-tips-title]')
        if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length) }
      }
    }

    function openList() {
      state.view = 'list'
      state.selectedId = null
      state.editor = null
      state.modalId = null
      state.actionError = ''
      render()
    }

    function openDetail(id) {
      if (noteById(id) === undefined) return
      state.view = 'detail'
      state.selectedId = id
      state.editor = null
      state.modalId = null
      state.actionError = ''
      render()
      root.scrollTop = 0
    }

    function openEditor(id) {
      const note = id === undefined || id === null ? undefined : noteById(id)
      if (id !== undefined && id !== null && note === undefined) return
      state.view = 'edit'
      state.selectedId = note?.id ?? null
      state.editor = {
        id: note?.id ?? null,
        title: note?.title ?? '',
        body: note?.body ?? '',
        color: colorOf(note),
      }
      state.modalId = null
      state.actionError = ''
      state.focusTitle = true
      render()
      root.scrollTop = 0
    }

    async function saveEditor() {
      if (saving || state.editor === null) return
      const titleInput = root.querySelector('[data-tips-title]')
      const bodyInput = root.querySelector('[data-tips-body]')
      const title = titleInput ? titleInput.value : state.editor.title
      const body = bodyInput ? bodyInput.value : state.editor.body
      const color = state.editor.color
      saving = true
      setBusy(true)
      try {
        let note
        if (state.editor.id === null) note = await store.create({ title, body, color })
        else note = await store.update(state.editor.id, { title, body, color })
        state.selectedId = note.id
        state.view = 'detail'
        state.editor = null
        state.actionError = ''
      } catch (error) {
        state.actionError = errorText(error)
      } finally {
        saving = false
        setBusy(false)
        render()
      }
    }

    async function confirmDelete() {
      if (saving || state.modalId === null) return
      const id = state.modalId
      saving = true
      setBusy(true)
      try {
        await store.remove(id)
        state.modalId = null
        if (state.selectedId === id) { state.view = 'list'; state.selectedId = null; state.editor = null }
        state.actionError = ''
      } catch (error) {
        state.actionError = errorText(error)
        state.modalId = null
      } finally {
        saving = false
        setBusy(false)
        render()
      }
    }

    async function changeDetailColor(color) {
      if (state.selectedId === null || COLORS[color] === undefined || saving) return
      saving = true
      try {
        await store.update(state.selectedId, { color })
        state.actionError = ''
      } catch (error) {
        state.actionError = errorText(error)
      } finally {
        saving = false
        render()
      }
    }

    function onClick(event) {
      const backdrop = event.target.closest?.('[data-tips-backdrop]')
      if (backdrop !== null && backdrop !== undefined && event.target === backdrop) {
        state.modalId = null
        render()
        return
      }
      const target = event.target.closest?.('[data-action]')
      if (target === null || target === undefined) return
      const action = target.dataset.action
      switch (action) {
        case 'new': openEditor(null); break
        case 'open': openDetail(target.dataset.id); break
        case 'back': openList(); break
        case 'edit': openEditor(state.selectedId); break
        case 'delete':
          if (state.view === 'edit' && state.editor?.id !== null && state.editor?.id !== undefined) {
            state.modalId = state.editor.id
          } else if (state.selectedId !== null) {
            state.modalId = state.selectedId
          }
          if (state.modalId !== null) render()
          break
        case 'cancel':
          if (state.view === 'edit') {
            if (state.editor?.id !== null && state.editor?.id !== undefined) openDetail(state.editor.id)
            else openList()
          }
          break
        case 'save': void saveEditor(); break
        case 'retry': state.actionError = ''; void store.load(true); break
        case 'dismiss-error': state.actionError = ''; render(); break
        case 'color': void changeDetailColor(target.dataset.color); break
        case 'toggle-desktop': void toggleDesktop(target.dataset.id); break
        case 'edit-color': {
          if (state.editor === null || COLORS[target.dataset.color] === undefined) return
          state.editor.color = target.dataset.color
          root.querySelectorAll('.tips-color-opt').forEach(option => {
            const active = option.dataset.color === state.editor.color
            option.classList.toggle('selected', active)
            option.setAttribute('aria-pressed', String(active))
          })
          break
        }
        case 'cancel-delete': state.modalId = null; render(); break
        case 'confirm-delete': void confirmDelete(); break
        default: break
      }
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        if (state.modalId !== null) { event.preventDefault(); state.modalId = null; render(); return }
        if (state.view === 'edit') {
          event.preventDefault()
          if (state.editor?.id !== null && state.editor?.id !== undefined) openDetail(state.editor.id)
          else openList()
          return
        }
        if (state.view === 'detail') { event.preventDefault(); openList() }
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && state.view === 'edit') {
        event.preventDefault()
        void saveEditor()
      }
    }

    function onToolbarClick(event) {
      const button = event.target.closest?.('[data-md]')
      if (button === null || button === undefined) return
      applyMarkdownFormat(root.querySelector('[data-tips-body]'), button.dataset.md)
    }

    async function toggleDesktop(id) {
      if (typeof id !== 'string' || id === '' || state.desktopBusyId !== null) return
      if (noteById(id) === undefined) return
      state.actionError = ''
      const onDesktop = snapshot().desktopOpen.includes(id)
      state.desktopBusyId = id
      render()
      try {
        if (onDesktop) await store.closeDesktop(id)
        else await store.openDesktop(id)
      } catch (error) {
        state.actionError = errorText(error)
      } finally {
        state.desktopBusyId = null
        render()
      }
    }

    root.addEventListener('click', onClick)
    root.addEventListener('keydown', onKeyDown)
    root.addEventListener('click', onToolbarClick)

    unsubscribe = store.subscribe(() => {
      // Never rebuild the editor while the user is typing. Desktop polling and
      // other background store updates must not replace the focused inputs or
      // reset them to the editor snapshot (which only holds the opening text).
      // Only a deleted source note still forces the editor back to the list.
      if (state.view === 'edit') {
        if (state.editor?.id !== null && state.editor?.id !== undefined && noteById(state.editor.id) === undefined) {
          state.view = 'list'
          state.selectedId = null
          state.editor = null
          render()
        }
        return
      }
      if (state.view === 'detail' && state.selectedId !== null && noteById(state.selectedId) === undefined) {
        state.view = 'list'
        state.selectedId = null
      }
      render()
    })
    render()
    void store.load()

    return {
      el: root,
      /** Re-read the shared store. */
      refresh: () => render(),
      destroy: () => {
        destroying = true
        root.removeEventListener('click', onClick)
        root.removeEventListener('keydown', onKeyDown)
        root.removeEventListener('click', onToolbarClick)
        if (typeof unsubscribe === 'function') unsubscribe()
        unsubscribe = null
      },
    }
  }

  // Preview/test seam: the development preview mounts the same app without DSH.
  const preview = {
    PANEL_ID,
    TAB_ID,
    COLORS,
    COLOR_ORDER,
    DEFAULT_COLOR,
    SAMPLE_NOTES,
    createHttpApi,
    createLocalApi,
    createTipsStore,
    createApp,
    renderMarkdown,
    formatTime,
  }
  if (typeof window !== 'undefined') window.__DSH_TIPS_PREVIEW__ = preview

  // ── DSH Client module ────────────────────────────────────────────────────
  const loader = typeof window !== 'undefined' ? window.__ModuleLoader__ : undefined
  if (loader !== undefined && typeof loader.load === 'function') {
    loader.load({
      id: 'dsh-tips',
      factory(require) {
        const React = require('react')

        function TipsIcon({ size = 16, active = false }) {
          return React.createElement(
            'svg',
            {
              width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
              strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
              style: active ? { color: 'var(--dsw-alias-brand-primary, currentColor)' } : undefined,
            },
            React.createElement('path', { d: 'M6 3.5h8.5L19 8v12.5H6V3.5Z' }),
            React.createElement('path', { d: 'M14 3.5V8h4.5M9 12h7M9 15.5h5' }),
          )
        }

        function createMount(variant, store) {
          return function TipsMount() {
            const hostRef = React.useRef(null)
            React.useEffect(() => {
              const host = hostRef.current
              if (host === null) return undefined
              const app = createApp({ variant, store })
              host.appendChild(app.el)
              return () => {
                app.destroy()
                if (app.el.parentNode === host) host.removeChild(app.el)
              }
            }, [])
            return React.createElement('div', { className: 'dsh-tips-mount', ref: hostRef })
          }
        }

        const store = createTipsStore({ api: createHttpApi() })
        const MainView = createMount('main', store)
        const TabView = createMount('tab', store)

        /**
         * Wire the note wall into DSH:
         * - `sidebar.panellist` (left-nav icon) + `main` (full panel): the nav
         *   entry id must equal the main panel key, which is how the shell
         *   connects a click on the icon to the central panel. The icon receives
         *   the sidebar's `{ size, active }` owner share.
         * - `betterSidebar` (optional): the same UI becomes a tab type for the
         *   right sidebar and the bottom workbench. `ctx.inject` waits for the
         *   service, so load order between the plugins does not matter, and a
         *   standalone install simply never runs this block. The tab omits
         *   `bottomOnly` on purpose: only then is the type offered in BOTH the
         *   right sidebar and the bottom `+` menu.
         *
         * Cleanup: `ctx.slots.inject` and `ctx.slots.register` already register
         * their effects on this plugin fiber (the slots service wraps both in
         * `ctx.effect`), so plugin unload / HMR removes the contributions with
         * no extra `ctx.effect` wrapper here. `registerTab` only returns a
         * disposer, so it is installed through `sidebarCtx.effect`.
         */
        function apply(ctx) {
          // The sidebar entry id must equal the main panel key.
          ctx.slots.inject('sidebar.panellist', () =>
            ctx.slots.register(
              { name: 'sidebar.panellist', id: PANEL_ID, order: 87, label: () => '便笺' },
              TipsIcon,
            ),
          )

          ctx.slots.inject('main', () =>
            ctx.slots.register({ name: 'main', key: PANEL_ID }, MainView),
          )

          ctx.inject(['betterSidebar'], sidebarCtx => {
            const sidebar = sidebarCtx.betterSidebar
            if (sidebar === null || sidebar === undefined || typeof sidebar.registerTab !== 'function') return
            sidebarCtx.effect(
              () =>
                sidebar.registerTab({
                  id: TAB_ID,
                  title: '便笺',
                  description: '便笺墙：随手记下，点开看 Markdown 详情',
                  icon: size => React.createElement(TipsIcon, { size }),
                  order: 41,
                  single: true,
                  component: TabView,
                }),
              'dsh-tips: better-sidebar tab',
            )
          })
        }

        return {
          inject: ['slots'],
          apply,
          __tips: { store, MainView, TabView, TipsIcon, PANEL_ID, TAB_ID },
        }
      },
    })
  }
})()
