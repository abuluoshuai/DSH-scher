/**
 * sch-skills — Client half.
 *
 * One self-contained Client module: the overview/HTTP client, the imperative
 * skills-management UI (installed / available cards, add-GitHub / add-skill.md
 * modals, update / overwrite / delete confirmations), the preview mock API and
 * the DSH main-panel + sidebar wiring.
 *
 * The UI is plain DOM so the same code runs in the DSH main panel and in
 * `preview.html` without a build step. React is only used as the thin host
 * adapter the DSH slots expect.
 */
(function () {
  'use strict'

  const PANEL_ID = 'sch-skills'
  const API_PREFIX = 'api/sch-skills/'
  const DEFAULT_REPO_URL = 'https://github.com/abuluoshuai/sch-skills'
  const RESERVED_NAMES = ['computer-use', 'dsh-doc', 'dsh-upgrade-plugin']
  const MAX_SKILLMD_BYTES = 2 * 1024 * 1024
  const STYLE_ID = 'sch-skills-style'

  const SKILLMD_PLACEHOLDER = [
    '---',
    'name: my-skill',
    'description: 一句话说明这个技能能做什么',
    '---',
    '',
    '# My Skill',
    '',
    '在这里写清何时使用、步骤与注意事项。',
  ].join('\n')

  // Stroke icons shared by the panel. Every icon is decorative; the buttons
  // and cards carry their own text labels.
  const ICON = {
    skill: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 13.9 8.6 19 10.5l-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5Z"/><path d="M18.5 15.5v4M16.5 17.5h4M5.5 16.5v3M4 18h3"/></svg>',
    refresh: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5"/><path d="M4 4.5v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.3L20 15.5"/><path d="M20 19.5v-4h-4"/></svg>',
    box: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5v-7Z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/></svg>',
    link: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.3-2.3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.3 2.3a4 4 0 0 0 5.7 5.7l1.2-1.2"/></svg>',
    file: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h8L18.5 8v12.5H6V3.5Z"/><path d="M14 3.5V8h4.5M9 12h6M9 15.5h4"/></svg>',
    upload: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5m-4 4 4-4 4 4"/><path d="M5 19.5h14"/></svg>',
    trash: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l.8 13h9.4l.8-13M10 11v5.5M14 11v5.5"/></svg>',
    warn: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 3.5 19h17L12 4Z"/><path d="M12 9.5v4.2M12 16.5v.2"/></svg>',
    info: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.8v.2"/></svg>',
    close: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    check: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
    arrow: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>',
    clock: '<svg class="ss-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/></svg>',
  }

  const CSS = `
.sch-skills-root {
  --ss-bg: #0d0e11;
  --ss-panel: #171a20;
  --ss-panel-2: #1b1e25;
  --ss-line: #2a2e37;
  --ss-line-soft: #20242c;
  --ss-text: #f1f3f6;
  --ss-muted: #9aa1ad;
  --ss-dim: #6f7682;
  --ss-accent: #5fd4b4;
  --ss-accent-strong: #86ecd2;
  --ss-accent-soft: rgba(95, 212, 180, .12);
  --ss-accent-border: rgba(95, 212, 180, .42);
  --ss-blue: #9db8ff;
  --ss-blue-soft: rgba(138, 168, 255, .1);
  --ss-amber: #f3c969;
  --ss-amber-soft: rgba(243, 201, 105, .08);
  --ss-danger: #f87171;
  --ss-danger-soft: rgba(248, 113, 113, .09);
  --ss-font: "Segoe UI", "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif;
  --ss-mono: "Cascadia Code", "JetBrains Mono", Consolas, "SFMono-Regular", monospace;
  position: relative;
  height: 100%;
  min-height: 0;
  overflow: auto;
  box-sizing: border-box;
  background:
    radial-gradient(1000px 420px at 100% -200px, rgba(95, 212, 180, .11), transparent 68%),
    radial-gradient(760px 340px at -8% -60px, rgba(125, 150, 255, .08), transparent 70%),
    var(--ss-bg);
  color: var(--ss-text);
  font-family: var(--ss-font);
  font-size: 13px;
  line-height: 1.55;
  container-type: inline-size;
  -webkit-font-smoothing: antialiased;
  scrollbar-color: #2c313a transparent;
  scrollbar-width: thin;
}
.sch-skills-root *, .sch-skills-root *::before, .sch-skills-root *::after { box-sizing: border-box; }
.sch-skills-root button, .sch-skills-root input, .sch-skills-root textarea { font: inherit; color: inherit; }
.sch-skills-root button { cursor: pointer; }
.sch-skills-root a { color: inherit; }
.sch-skills-root ::selection { background: rgba(95, 212, 180, .28); }
.sch-skills-root::-webkit-scrollbar { width: 10px; height: 10px; }
.sch-skills-root::-webkit-scrollbar-track { background: transparent; }
.sch-skills-root::-webkit-scrollbar-thumb { background: #2b3039; border-radius: 999px; border: 2px solid var(--ss-bg); }
.sch-skills-root::-webkit-scrollbar-thumb:hover { background: #3b414c; }
.sch-skills-root .ss-ic { width: 16px; height: 16px; flex: none; stroke: currentColor; fill: none; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.sch-skills-root button:focus-visible, .sch-skills-root a:focus-visible { outline: 2px solid var(--ss-accent-border); outline-offset: 2px; }

/* page frame */
.sch-skills-root .ss-page { width: 100%; max-width: 1180px; min-height: 100%; margin: 0 auto; padding: 34px 40px 40px; display: flex; flex-direction: column; gap: 22px; }
.sch-skills-root .ss-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px 24px; flex-wrap: wrap; }
.sch-skills-root .ss-head-main { display: flex; align-items: flex-start; gap: 14px; min-width: 0; flex: 1 1 420px; }
.sch-skills-root .ss-head-icon { width: 46px; height: 46px; flex: none; border-radius: 13px; display: grid; place-items: center; background: linear-gradient(155deg, #244c43, #172e2b); border: 1px solid #356c60; color: #a9f4e0; box-shadow: 0 10px 26px rgba(36, 120, 100, .22), inset 0 1px 0 rgba(255, 255, 255, .06); }
.sch-skills-root .ss-head-icon .ss-ic { width: 23px; height: 23px; }
.sch-skills-root .ss-head-copy { min-width: 0; }
.sch-skills-root .ss-kicker { margin: 1px 0 4px; font-size: 10px; font-weight: 700; letter-spacing: 1.9px; color: #7da99f; text-transform: uppercase; }
.sch-skills-root h1 { margin: 0; display: flex; align-items: center; gap: 8px 10px; flex-wrap: wrap; font-size: 27px; line-height: 1.2; font-weight: 700; letter-spacing: -.4px; }
.sch-skills-root .ss-counts { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sch-skills-root .ss-count { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 999px; border: 1px solid var(--ss-line); background: #15181d; color: var(--ss-muted); font-size: 11px; font-weight: 600; line-height: 17px; white-space: nowrap; }
.sch-skills-root .ss-count b { color: #eef1f4; font-weight: 700; font-variant-numeric: tabular-nums; }
.sch-skills-root .ss-count-installed { color: #b8f5e6; background: var(--ss-accent-soft); border-color: rgba(95, 212, 180, .28); }
.sch-skills-root .ss-count-installed b { color: #dcfff6; }
.sch-skills-root .ss-count-available { color: #c3d3f5; background: rgba(138, 168, 255, .08); border-color: rgba(138, 168, 255, .22); }
.sch-skills-root .ss-count-available b { color: #e3ecff; }
.sch-skills-root .ss-lede { margin: 8px 0 0; max-width: 640px; color: var(--ss-muted); font-size: 12.5px; line-height: 1.65; }
.sch-skills-root .ss-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sch-skills-root .ss-code { font-family: var(--ss-mono); font-size: 11px; padding: 1px 5px; border-radius: 5px; background: rgba(0, 0, 0, .3); border: 1px solid rgba(255, 255, 255, .07); color: #cfeae3; overflow-wrap: anywhere; }

/* buttons */
.sch-skills-root .ss-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid var(--ss-line); background: #181b21; color: #e6e9ee; font-size: 12.5px; font-weight: 500; line-height: 1; text-decoration: none; white-space: nowrap; transition: background .14s ease, border-color .14s ease, color .14s ease, transform .14s ease; }
.sch-skills-root .ss-btn:hover { background: #1e2229; border-color: #3d434f; }
.sch-skills-root .ss-btn:active { transform: translateY(1px); }
.sch-skills-root .ss-btn:disabled { opacity: .48; cursor: default; transform: none; }
.sch-skills-root .ss-btn .ss-ic { width: 14px; height: 14px; }
.sch-skills-root .ss-btn-sm { height: 30px; padding: 0 10px; font-size: 12px; border-radius: 8px; gap: 5px; }
.sch-skills-root .ss-btn-sm .ss-ic { width: 13px; height: 13px; }
.sch-skills-root .ss-btn-primary { background: linear-gradient(180deg, #6fe3c4, #45c7a5); border-color: #7debd0; color: #08251e; font-weight: 650; box-shadow: 0 8px 18px rgba(60, 180, 150, .2); }
.sch-skills-root .ss-btn-primary:hover { background: linear-gradient(180deg, #83ecd1, #55d3b2); border-color: #96f2dc; }
.sch-skills-root .ss-btn-accent-soft { color: #b9f5e7; border-color: rgba(95, 212, 180, .28); background: var(--ss-accent-soft); }
.sch-skills-root .ss-btn-accent-soft:hover { background: rgba(95, 212, 180, .2); border-color: var(--ss-accent-border); color: #d7fff6; }
.sch-skills-root .ss-btn-danger { color: #ffb0b0; border-color: rgba(248, 113, 113, .28); background: rgba(248, 113, 113, .06); }
.sch-skills-root .ss-btn-danger:hover { background: rgba(248, 113, 113, .13); border-color: rgba(248, 113, 113, .42); color: #ffd0d0; }
.sch-skills-root .ss-btn-danger-solid { background: #d94b4b; border-color: #ef6a6a; color: #fff; font-weight: 650; }
.sch-skills-root .ss-btn-danger-solid:hover { background: #e85a5a; border-color: #f98484; }
.sch-skills-root .ss-btn-ghost { background: transparent; border-color: transparent; color: var(--ss-muted); }
.sch-skills-root .ss-btn-ghost:hover { background: #181b21; border-color: var(--ss-line); color: var(--ss-text); }
.sch-skills-root .ss-btn-ghost-danger { background: transparent; border-color: transparent; color: #aab1bc; }
.sch-skills-root .ss-btn-ghost-danger:hover { color: #ffb4b4; background: rgba(248, 113, 113, .09); border-color: rgba(248, 113, 113, .22); }
.sch-skills-root .ss-repo-link .ss-ic:last-child { width: 11px; height: 11px; opacity: .7; }
.sch-skills-root .ss-inline-link { border: 0; padding: 0 1px; background: transparent; color: #ffd0d0; text-decoration: underline; text-underline-offset: 2px; font: inherit; }

/* banners */
.sch-skills-root .ss-banners { display: flex; flex-direction: column; gap: 9px; }
.sch-skills-root .ss-banner { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border-radius: 10px; border: 1px solid var(--ss-line); background: #15181d; font-size: 12px; line-height: 1.62; }
.sch-skills-root .ss-banner > .ss-ic { width: 15px; height: 15px; margin-top: 2px; }
.sch-skills-root .ss-banner-body { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.sch-skills-root .ss-banner-title { margin-right: 6px; font-weight: 650; color: #f5f7f9; }
.sch-skills-root .ss-banner-x { flex: none; width: 22px; height: 22px; margin: -1px -3px 0 0; border: 0; border-radius: 6px; background: transparent; color: inherit; opacity: .7; display: grid; place-items: center; }
.sch-skills-root .ss-banner-x:hover { opacity: 1; background: rgba(255, 255, 255, .07); }
.sch-skills-root .ss-banner-x .ss-ic { width: 13px; height: 13px; }
.sch-skills-root .ss-banner-warn { border-color: rgba(243, 201, 105, .26); background: rgba(243, 201, 105, .07); color: #f0e1b8; }
.sch-skills-root .ss-banner-warn > .ss-ic { color: #f3c969; }
.sch-skills-root .ss-banner-danger { border-color: rgba(248, 113, 113, .3); background: var(--ss-danger-soft); color: #ffd0d0; }
.sch-skills-root .ss-banner-danger > .ss-ic { color: #ffb4b4; }
.sch-skills-root .ss-banner-success { border-color: rgba(95, 212, 180, .28); background: rgba(95, 212, 180, .07); color: #c7f8ec; }
.sch-skills-root .ss-banner-success > .ss-ic { color: #7fe6cb; }
.sch-skills-root .ss-banner-info { border-color: var(--ss-line); background: #15181d; color: var(--ss-muted); }

/* behaviour notice */
.sch-skills-root .ss-notice { padding: 15px 17px 14px; border: 1px solid var(--ss-line); border-radius: 15px; background: linear-gradient(180deg, rgba(255, 255, 255, .026), rgba(255, 255, 255, .008)); }
.sch-skills-root .ss-notice-head { display: flex; align-items: center; gap: 7px; margin-bottom: 10px; font-size: 12px; font-weight: 650; color: #d8dee6; letter-spacing: .1px; }
.sch-skills-root .ss-notice-head .ss-ic { width: 15px; height: 15px; color: var(--ss-accent); }
.sch-skills-root .ss-notice-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 20px; }
.sch-skills-root .ss-note { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.sch-skills-root .ss-note-dot { width: 5px; height: 5px; flex: none; margin-top: 7px; border-radius: 50%; background: var(--ss-accent); box-shadow: 0 0 0 3px var(--ss-accent-soft); }
.sch-skills-root .ss-note-text { min-width: 0; color: var(--ss-muted); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
.sch-skills-root .ss-note-text strong { color: #dfe4ea; font-weight: 600; }

/* sections */
.sch-skills-root .ss-section { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.sch-skills-root .ss-section-head { display: flex; align-items: baseline; gap: 6px 10px; flex-wrap: wrap; }
.sch-skills-root .ss-section-head h2 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 650; letter-spacing: -.1px; color: #eef1f4; }
.sch-skills-root .ss-section-count { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--ss-line); background: #181b21; color: var(--ss-muted); font-size: 11px; font-weight: 600; line-height: 17px; font-variant-numeric: tabular-nums; }
.sch-skills-root .ss-section-note { margin-left: auto; color: var(--ss-dim); font-size: 11.5px; }

.sch-skills-root .ss-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 13px; align-items: stretch; }
.sch-skills-root .ss-card { position: relative; display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 15px 16px 13px; border-radius: 14px; border: 1px solid var(--ss-line); background: linear-gradient(180deg, #181b21, #14161b); box-shadow: 0 12px 30px rgba(0, 0, 0, .18), inset 0 1px 0 rgba(255, 255, 255, .028); overflow: hidden; transition: border-color .16s ease, box-shadow .16s ease; }
.sch-skills-root .ss-card::before { content: ""; position: absolute; inset: 0 0 auto 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(95, 212, 180, .4), transparent); opacity: 0; transition: opacity .16s ease; pointer-events: none; }
.sch-skills-root .ss-card:hover { border-color: #3a404b; box-shadow: 0 16px 36px rgba(0, 0, 0, .28), inset 0 1px 0 rgba(255, 255, 255, .04); }
.sch-skills-root .ss-card:hover::before { opacity: 1; }
.sch-skills-root .ss-card-top { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.sch-skills-root .ss-glyph { width: 32px; height: 32px; flex: none; display: grid; place-items: center; border-radius: 9px; border: 1px solid #2c323b; background: #1d2128; color: #9fe6d5; }
.sch-skills-root .ss-glyph .ss-ic { width: 16px; height: 16px; }
.sch-skills-root .ss-glyph-catalog { color: #b6c4ef; background: #1c2029; border-color: #2d3442; }
.sch-skills-root .ss-card-heading { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.sch-skills-root .ss-card-title-row { display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; min-width: 0; }
.sch-skills-root .ss-card-name { margin: 0; font-size: 14.5px; line-height: 1.4; font-weight: 650; letter-spacing: -.1px; color: #f3f5f7; overflow-wrap: anywhere; }
.sch-skills-root .ss-card-id { font-family: var(--ss-mono); font-size: 10.5px; color: var(--ss-dim); overflow-wrap: anywhere; }
.sch-skills-root .ss-badges { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.sch-skills-root .ss-badge { display: inline-flex; align-items: center; height: 19px; padding: 0 7px; border-radius: 999px; border: 1px solid var(--ss-line); background: #1a1d23; color: #b9c0ca; font-size: 10px; font-weight: 650; letter-spacing: .2px; line-height: 1; white-space: nowrap; }
.sch-skills-root .ss-badge-github { color: #bdd3ff; background: rgba(138, 168, 255, .09); border-color: rgba(138, 168, 255, .26); }
.sch-skills-root .ss-badge-skillmd { color: #f3d795; background: rgba(243, 201, 105, .08); border-color: rgba(243, 201, 105, .25); }
.sch-skills-root .ss-badge-local { color: #c3c8d1; background: rgba(255, 255, 255, .05); border-color: #2f343d; }
.sch-skills-root .ss-badge-builtin { color: #c3cdf0; background: rgba(150, 165, 220, .1); border-color: rgba(150, 165, 220, .25); }
.sch-skills-root .ss-badge-custom { color: #bdf6e8; background: var(--ss-accent-soft); border-color: rgba(95, 212, 180, .28); }
.sch-skills-root .ss-desc { margin: 2px 0 0; color: #a8aeb9; font-size: 12.5px; line-height: 1.65; overflow-wrap: anywhere; }
.sch-skills-root .ss-dim { color: var(--ss-dim); }
.sch-skills-root .ss-meta { display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; min-width: 0; font-size: 11px; color: var(--ss-dim); }
.sch-skills-root .ss-meta-quiet { color: var(--ss-dim); }
.sch-skills-root .ss-meta-sep { width: 3px; height: 3px; border-radius: 50%; background: #4b515c; }
.sch-skills-root .ss-tags { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.sch-skills-root .ss-tag { display: inline-flex; align-items: center; height: 19px; padding: 0 6px; border-radius: 6px; border: 1px solid #262c34; background: #171b20; color: #9fb2c4; font-size: 10px; line-height: 1; }
.sch-skills-root .ss-link { display: inline-flex; align-items: center; gap: 3px; color: #9ed8ff; font-size: 11.5px; text-decoration: none; overflow-wrap: anywhere; }
.sch-skills-root .ss-link:hover { color: #c9ebff; text-decoration: underline; text-underline-offset: 3px; }
.sch-skills-root .ss-link .ss-ic { width: 11px; height: 11px; }
.sch-skills-root .ss-card-warn { display: flex; align-items: flex-start; gap: 6px; padding: 7px 9px; border-radius: 8px; border: 1px solid rgba(243, 201, 105, .2); background: rgba(243, 201, 105, .065); color: #f1dba8; font-size: 11px; line-height: 1.58; }
.sch-skills-root .ss-card-warn > .ss-ic { width: 13px; height: 13px; margin-top: 2px; color: #f3c969; }
.sch-skills-root .ss-card-warn-text { min-width: 0; overflow-wrap: anywhere; }
.sch-skills-root .ss-card-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: auto; padding-top: 9px; border-top: 1px solid var(--ss-line-soft); }
.sch-skills-root .ss-action-grow { flex: 1; }

/* empty states + loading */
.sch-skills-root .ss-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 24px 22px; border: 1px dashed #353b46; border-radius: 14px; background: rgba(255, 255, 255, .012); text-align: center; }
.sch-skills-root .ss-empty-icon { width: 42px; height: 42px; margin-bottom: 2px; display: grid; place-items: center; border-radius: 12px; border: 1px solid #30353f; background: #171a20; color: #8fe3d0; }
.sch-skills-root .ss-empty-icon .ss-ic { width: 20px; height: 20px; }
.sch-skills-root .ss-empty h3 { margin: 0; font-size: 14px; font-weight: 650; color: #eef1f4; }
.sch-skills-root .ss-empty p { margin: 0; max-width: 600px; color: var(--ss-muted); font-size: 12px; line-height: 1.72; }
.sch-skills-root .ss-empty-actions { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.sch-skills-root .ss-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px; min-height: 300px; padding: 30px 18px; border: 1px solid var(--ss-line-soft); border-radius: 16px; background: rgba(255, 255, 255, .012); text-align: center; }
.sch-skills-root .ss-state-icon { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 12px; border: 1px solid rgba(248, 113, 113, .26); background: var(--ss-danger-soft); color: #ffb4b4; }
.sch-skills-root .ss-state-icon .ss-ic { width: 21px; height: 21px; }
.sch-skills-root .ss-state h3 { margin: 0; font-size: 15px; font-weight: 650; color: #eef1f4; }
.sch-skills-root .ss-state p { margin: 0; max-width: 480px; color: var(--ss-muted); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
.sch-skills-root .ss-state .ss-btn { margin-top: 6px; }
.sch-skills-root .ss-loading { display: flex; align-items: center; gap: 8px; color: var(--ss-muted); font-size: 12px; }
.sch-skills-root .ss-spinner { width: 14px; height: 14px; flex: none; display: inline-block; border-radius: 50%; border: 2px solid #2d323c; border-top-color: var(--ss-accent); animation: sch-skills-spin .8s linear infinite; }
.sch-skills-root .ss-skel-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 13px; }
.sch-skills-root .ss-skel { height: 146px; border-radius: 14px; border: 1px solid var(--ss-line-soft); background: linear-gradient(100deg, #13151a 20%, #1b1f26 38%, #13151a 56%); background-size: 220% 100%; animation: sch-skills-shimmer 1.5s linear infinite; }

/* footer */
.sch-skills-root .ss-foot { display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; padding-top: 2px; color: var(--ss-dim); font-size: 11px; }
.sch-skills-root .ss-foot-sep { opacity: .55; }
.sch-skills-root .ss-foot-grow { flex: 1; }

/* modal */
.sch-skills-root .ss-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 20px; overflow: auto; background: rgba(4, 6, 8, .7); backdrop-filter: blur(5px); }
.sch-skills-root .ss-modal { position: relative; width: 470px; max-width: 100%; max-height: calc(100vh - 40px); overflow: auto; padding: 22px 22px 18px; border: 1px solid #343a44; border-radius: 16px; background: #191c22; box-shadow: 0 30px 90px rgba(0, 0, 0, .6), inset 0 1px 0 rgba(255, 255, 255, .04); animation: sch-skills-rise .18s ease-out; }
.sch-skills-root .ss-modal-add { width: 580px; }
.sch-skills-root .ss-modal-close { position: absolute; top: 12px; right: 12px; width: 30px; height: 30px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 8px; background: transparent; color: var(--ss-muted); }
.sch-skills-root .ss-modal-close:hover { background: #252a33; color: var(--ss-text); }
.sch-skills-root .ss-modal-close .ss-ic { width: 15px; height: 15px; }
.sch-skills-root .ss-modal-icon { width: 38px; height: 38px; margin-bottom: 12px; display: grid; place-items: center; border-radius: 11px; border: 1px solid; }
.sch-skills-root .ss-modal-icon .ss-ic { width: 19px; height: 19px; }
.sch-skills-root .ss-modal-icon.ss-tone-accent { color: var(--ss-accent-strong); background: var(--ss-accent-soft); border-color: rgba(95, 212, 180, .3); }
.sch-skills-root .ss-modal-icon.ss-tone-warn { color: #f3c969; background: var(--ss-amber-soft); border-color: rgba(243, 201, 105, .28); }
.sch-skills-root .ss-modal-icon.ss-tone-danger { color: #ffb4b4; background: var(--ss-danger-soft); border-color: rgba(248, 113, 113, .28); }
.sch-skills-root .ss-modal h2 { margin: 0 32px 6px 0; font-size: 17px; line-height: 1.4; font-weight: 650; letter-spacing: -.15px; color: #f2f4f7; overflow-wrap: anywhere; }
.sch-skills-root .ss-modal-desc { margin: 0; color: var(--ss-muted); font-size: 12.5px; line-height: 1.72; overflow-wrap: anywhere; }
.sch-skills-root .ss-modal-desc strong { color: #e8ebef; font-weight: 600; }
.sch-skills-root .ss-field { margin-top: 15px; }
.sch-skills-root .ss-field-label { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; color: var(--ss-muted); font-size: 11px; letter-spacing: .3px; }
.sch-skills-root .ss-input, .sch-skills-root .ss-textarea { display: block; width: 100%; border: 1px solid var(--ss-line); border-radius: 10px; background: #121419; color: var(--ss-text); font-family: var(--ss-mono); font-size: 12px; outline: none; transition: border-color .14s ease, box-shadow .14s ease; }
.sch-skills-root .ss-input { height: 40px; padding: 0 12px; }
.sch-skills-root .ss-textarea { min-height: 236px; padding: 11px 12px; line-height: 1.7; resize: vertical; }
.sch-skills-root .ss-input::placeholder, .sch-skills-root .ss-textarea::placeholder { color: #5c626e; }
.sch-skills-root .ss-input:focus, .sch-skills-root .ss-textarea:focus { border-color: var(--ss-accent-border); box-shadow: 0 0 0 3px rgba(95, 212, 180, .1); }
.sch-skills-root .ss-input:disabled, .sch-skills-root .ss-textarea:disabled { opacity: .6; }
.sch-skills-root .ss-examples { display: flex; flex-direction: column; gap: 5px; margin-top: 11px; }
.sch-skills-root .ss-example { display: flex; align-items: baseline; gap: 8px; min-width: 0; color: var(--ss-dim); font-size: 11px; }
.sch-skills-root .ss-example-label { flex: none; width: 50px; color: #8e96a3; }
.sch-skills-root .ss-example code { font-family: var(--ss-mono); font-size: 10.5px; color: #a9d6cd; overflow-wrap: anywhere; }
.sch-skills-root .ss-hint { display: flex; align-items: flex-start; gap: 6px; margin: 11px 0 0; color: var(--ss-dim); font-size: 11px; line-height: 1.65; }
.sch-skills-root .ss-hint > .ss-ic { width: 13px; height: 13px; margin-top: 2px; }
.sch-skills-root .ss-file-row { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; margin-top: 10px; }
.sch-skills-root .ss-file-btn { position: relative; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 11px; border: 1px solid var(--ss-line); border-radius: 8px; background: #181b21; color: #dfe3e9; font-size: 12px; cursor: pointer; overflow: hidden; }
.sch-skills-root .ss-file-btn:hover { background: #1e2229; border-color: #3d434f; }
.sch-skills-root .ss-file-btn:focus-within { outline: 2px solid var(--ss-accent-border); outline-offset: 2px; }
.sch-skills-root .ss-file-btn .ss-ic { width: 14px; height: 14px; }
.sch-skills-root .ss-file-input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; font-size: 0; }
.sch-skills-root .ss-file-name { color: var(--ss-dim); font-size: 11px; overflow-wrap: anywhere; }
.sch-skills-root .ss-callout { display: flex; align-items: flex-start; gap: 8px; margin-top: 12px; padding: 9px 11px; border: 1px solid rgba(243, 201, 105, .22); border-radius: 9px; background: rgba(243, 201, 105, .06); color: #ecdcb4; font-size: 11.5px; line-height: 1.68; }
.sch-skills-root .ss-callout > .ss-ic { width: 14px; height: 14px; margin-top: 2px; color: #f3c969; }
.sch-skills-root .ss-callout > div { min-width: 0; overflow-wrap: anywhere; }
.sch-skills-root .ss-modal-error { display: flex; align-items: flex-start; gap: 7px; margin-top: 12px; padding: 8px 10px; border: 1px solid rgba(248, 113, 113, .28); border-radius: 8px; background: rgba(248, 113, 113, .08); color: #ffc9c9; font-size: 12px; line-height: 1.62; overflow-wrap: anywhere; }
.sch-skills-root .ss-modal-error > .ss-ic { width: 14px; height: 14px; margin-top: 2px; color: #ffb4b4; }
.sch-skills-root .ss-modal-error > span { flex: 1; min-width: 0; }
.sch-skills-root .ss-modal-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 18px; }
.sch-skills-root .ss-modal-actions .ss-btn { min-width: 78px; }

@keyframes sch-skills-spin { to { transform: rotate(360deg); } }
@keyframes sch-skills-shimmer { to { background-position: -220% 0; } }
@keyframes sch-skills-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

@container (max-width: 900px) {
  .sch-skills-root .ss-page { padding: 24px 20px 30px; gap: 18px; }
  .sch-skills-root .ss-notice-grid { grid-template-columns: 1fr; gap: 7px; }
  .sch-skills-root .ss-section-note { margin-left: 0; width: 100%; }
  .sch-skills-root .ss-head-actions { width: 100%; }
}
@container (max-width: 600px) {
  .sch-skills-root .ss-page { padding: 17px 13px 24px; gap: 16px; }
  .sch-skills-root .ss-head-icon { width: 38px; height: 38px; border-radius: 11px; }
  .sch-skills-root .ss-head-icon .ss-ic { width: 19px; height: 19px; }
  .sch-skills-root .ss-kicker { display: none; }
  .sch-skills-root h1 { font-size: 21px; gap: 6px 8px; }
  .sch-skills-root .ss-lede { margin-top: 5px; font-size: 11.5px; }
  .sch-skills-root .ss-head-actions .ss-btn { flex: 1 1 auto; }
  .sch-skills-root .ss-grid, .sch-skills-root .ss-skel-grid { grid-template-columns: 1fr; }
  .sch-skills-root .ss-card { padding: 13px 13px 11px; }
  .sch-skills-root .ss-textarea { min-height: 190px; }
  .sch-skills-root .ss-backdrop { padding: 10px; }
  .sch-skills-root .ss-modal { padding: 18px 15px 15px; max-height: calc(100vh - 20px); }
  .sch-skills-root .ss-notice { padding: 12px 13px; }
  .sch-skills-root .ss-example { flex-direction: column; gap: 1px; }
  .sch-skills-root .ss-example-label { width: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .sch-skills-root .ss-card, .sch-skills-root .ss-btn, .sch-skills-root .ss-modal, .sch-skills-root .ss-spinner, .sch-skills-root .ss-skel { transition: none; animation: none; }
}
`

  // ── stylesheet (HMR safe) ────────────────────────────────────────────────
  function ensureStyle() {
    if (typeof document === 'undefined' || document.head === null || document.head === undefined) return
    // A hot reload can leave the previous build's <style> in place; always
    // refresh its text so new rules are not lost while old rules keep matching.
    const existing = document.getElementById(STYLE_ID)
    if (existing !== null && existing !== undefined) {
      if (existing.textContent !== CSS) existing.textContent = CSS
      return
    }
    const style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = CSS
    document.head.appendChild(style)
  }

  ensureStyle()

  // ── small utilities ──────────────────────────────────────────────────────
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
  }

  function asText(value) {
    if (typeof value === 'string') return value
    if (value === null || value === undefined) return ''
    return String(value)
  }

  function asArray(value) {
    return Array.isArray(value) ? value : []
  }

  function stampOf(value) {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null
    if (typeof value === 'string') {
      const text = value.trim()
      if (text === '') return null
      const numeric = Number(text)
      if (Number.isFinite(numeric) && numeric > 0) return numeric
      // The Host writes ISO-8601 strings for installedAt / updatedAt /
      // fetchedAt; normalise them to epoch milliseconds for formatting.
      const parsed = Date.parse(text)
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null
    }
    return null
  }

  function isHttpUrl(value) {
    if (typeof value !== 'string') return false
    try {
      const parsed = new URL(value.trim())
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch {
      return false
    }
  }

  function warningText(item) {
    if (typeof item === 'string') return item.trim()
    if (item !== null && typeof item === 'object') {
      const text = item.message ?? item.text ?? item.warning
      return typeof text === 'string' ? text.trim() : ''
    }
    return ''
  }

  function normalizeWarnings(value) {
    const out = []
    for (const item of asArray(value)) {
      const text = warningText(item)
      if (text !== '') out.push(text)
    }
    return out
  }

  function normalizeTags(value) {
    const out = []
    for (const item of asArray(value)) {
      const text = asText(item).trim()
      if (text !== '' && !out.includes(text)) out.push(text)
    }
    return out
  }

  function normalizeInstalledEntry(raw) {
    if (raw === null || typeof raw !== 'object') return null
    const name = asText(raw.name).trim()
    if (name === '') return null
    const github = asText(raw.github).trim()
    const source = raw.source === 'github' || raw.source === 'skillmd' || raw.source === 'local'
      ? raw.source
      : (github !== '' ? 'github' : 'local')
    // Contract always sends `managed`; when an older host omits it, a github
    // source is the only thing that can be updated, so treat it as managed.
    const managed = typeof raw.managed === 'boolean' ? raw.managed : (source === 'github' && github !== '')
    const title = asText(raw.title).trim()
    return {
      name,
      title,
      displayName: title !== '' ? title : name,
      description: asText(raw.description).trim(),
      github,
      source,
      managed,
      digest: asText(raw.digest),
      installedAt: stampOf(raw.installedAt),
      updatedAt: stampOf(raw.updatedAt),
      warnings: normalizeWarnings(raw.warnings),
    }
  }

  function normalizeCatalogEntry(raw, origin) {
    if (raw === null || typeof raw !== 'object') return null
    const idText = asText(raw.id).trim()
    const nameText = asText(raw.name).trim()
    const id = idText !== '' ? idText : nameText
    if (id === '') return null
    return {
      key: `${origin}:${id}`,
      id,
      name: nameText !== '' ? nameText : id,
      description: asText(raw.description).trim(),
      github: asText(raw.github).trim(),
      homepage: asText(raw.homepage).trim(),
      tags: normalizeTags(raw.tags),
      origin,
      installed: raw.installed === true,
      large: raw.large === true,
      warnings: normalizeWarnings(raw.warnings),
    }
  }

  /**
   * Coerce an overview response to the shape the UI expects. Tolerant on
   * purpose: a missing `catalog`, `installed` or `warnings` must never take the
   * whole panel down.
   */
  function normalizeOverview(raw) {
    const source = raw !== null && typeof raw === 'object' ? raw : {}
    const catalogRaw = source.catalog !== null && typeof source.catalog === 'object' ? source.catalog : {}
    const installed = []
    for (const item of asArray(source.installed)) {
      const entry = normalizeInstalledEntry(item)
      if (entry !== null) installed.push(entry)
    }
    const builtin = []
    for (const item of asArray(catalogRaw.builtin)) {
      const entry = normalizeCatalogEntry(item, 'builtin')
      if (entry !== null) builtin.push(entry)
    }
    const custom = []
    for (const item of asArray(catalogRaw.custom)) {
      const entry = normalizeCatalogEntry(item, 'custom')
      if (entry !== null) custom.push(entry)
    }
    let skillService
    if (Object.prototype.hasOwnProperty.call(source, 'skillService') && source.skillService !== undefined) {
      skillService = source.skillService === true
    }
    const repoUrl = isHttpUrl(asText(source.repoUrl)) ? asText(source.repoUrl).trim() : DEFAULT_REPO_URL
    return {
      skillsDir: asText(source.skillsDir).trim(),
      catalog: {
        builtin,
        custom,
        error: asText(catalogRaw.error).trim(),
        fetchedAt: stampOf(catalogRaw.fetchedAt),
      },
      installed,
      repoUrl,
      warnings: normalizeWarnings(source.warnings),
      skillService,
    }
  }

  /**
   * Installed entries and the catalog entries that are not installed yet.
   * Custom links stay visible even when a same-name skill is already installed
   * (for example a local skill that shadows the link): the card gets an
   * "已安装" badge and its 覆盖安装 button goes through the normal 409 confirm
   * flow, so the user can also remove the link instead of losing it in the UI.
   */
  function deriveView(overview) {
    if (overview === null || typeof overview !== 'object') {
      return { installed: [], available: [], installedCount: 0, availableCount: 0 }
    }
    const installed = asArray(overview.installed)
    const installedNames = new Set(installed.map(entry => entry.name))
    const seen = new Set()
    const available = []
    const catalog = overview.catalog !== null && typeof overview.catalog === 'object' ? overview.catalog : {}
    for (const entry of asArray(catalog.builtin)) {
      if (entry === null || typeof entry !== 'object') continue
      if (entry.installed === true || installedNames.has(entry.id)) continue
      const key = entry.key ?? `${entry.origin ?? 'catalog'}:${entry.id}`
      if (seen.has(key)) continue
      seen.add(key)
      available.push(entry)
    }
    for (const entry of asArray(catalog.custom)) {
      if (entry === null || typeof entry !== 'object') continue
      const key = entry.key ?? `${entry.origin ?? 'catalog'}:${entry.id}`
      if (seen.has(key)) continue
      seen.add(key)
      const alreadyInstalled = entry.installed === true || installedNames.has(entry.id) || installedNames.has(entry.name)
      available.push(alreadyInstalled ? { ...entry, installed: true } : entry)
    }
    return { installed, available, installedCount: installed.length, availableCount: available.filter(entry => entry.installed !== true).length }
  }

  /**
   * Host warnings plus a client-side fallback when a reserved name arrives
   * without one. Reserved names are never hidden by the UI.
   */
  function warningsFor(entry, kind = 'installed') {
    const list = [...normalizeWarnings(entry?.warnings)]
    const name = kind === 'catalog' ? asText(entry?.id || entry?.name).trim() : asText(entry?.name).trim()
    if (RESERVED_NAMES.includes(name)) {
      const covered = list.some(text => /同名|优先|遮蔽|覆盖|保留|内置/.test(text))
      if (!covered) {
        list.unshift(kind === 'catalog'
          ? `「${name}」是内置保留名：安装后会被项目 .dsh/skills 或内置版本优先覆盖，用户安装的副本可能不会生效。`
          : `「${name}」与内置保留名同名：项目 .dsh/skills 与内置版本优先，用户安装的副本通常不会生效。`)
      }
    }
    return list
  }

  function formatTime(value, now = Date.now()) {
    const stamp = Number(value)
    if (!Number.isFinite(stamp) || stamp <= 0) return ''
    const diff = Math.max(0, now - stamp)
    if (diff < 60_000) return '刚刚'
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
    const date = new Date(stamp)
    const current = new Date(now)
    const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const days = Math.round((dayStart(current) - dayStart(date)) / 86_400_000)
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    if (days <= 0) return `今天 ${hh}:${mm}`
    if (days === 1) return '昨天'
    if (date.getFullYear() === current.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日`
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  }

  function formatBytes(bytes) {
    const value = Number(bytes)
    if (!Number.isFinite(value) || value < 0) return ''
    if (value < 1024) return `${value} B`
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
    return `${(value / (1024 * 1024)).toFixed(1)} MB`
  }

  function errorText(error) {
    if (error === null || error === undefined) return '操作失败，请稍后重试'
    if (typeof error === 'string') return error
    if (typeof error.message === 'string' && error.message.trim() !== '') return error.message.trim()
    try { return String(error) } catch { return '操作失败，请稍后重试' }
  }

  /** Pull the optional `{ name, managed }` details out of a 409 exists error. */
  function errorMeta(error, fallbackName = '') {
    const details = error !== null && typeof error === 'object' && error.details !== null && typeof error.details === 'object' ? error.details : null
    // `Error.prototype.name` is always "Error"; only an explicitly attached
    // own `name` (or the details payload) carries the skill name.
    const ownName = error !== null && typeof error === 'object' && Object.prototype.hasOwnProperty.call(error, 'name') && error.name !== 'Error'
      ? error.name
      : undefined
    const nameCandidates = [details?.name, ownName, fallbackName]
    let name = ''
    for (const candidate of nameCandidates) {
      if (typeof candidate === 'string' && candidate.trim() !== '') { name = candidate.trim(); break }
    }
    const managedCandidates = [error?.managed, details?.managed]
    let managed
    for (const candidate of managedCandidates) {
      if (typeof candidate === 'boolean') { managed = candidate; break }
    }
    return { name, managed }
  }

  /**
   * Host routes return the object itself (`installed entry`, catalog entry) but
   * a future/alternate route may wrap it as `{ entry }`. Accept both.
   */
  function unwrapEntry(result) {
    if (result !== null && typeof result === 'object' && result.entry !== null && result.entry !== undefined && typeof result.entry === 'object') {
      return result.entry
    }
    return result
  }

  /** Best-effort skill name from SKILL.md frontmatter (display fallback only). */
  function parseSkillName(content) {
    const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(String(content ?? ''))
    if (match === null) return ''
    const line = /^name:[ \t]*(.+?)[ \t]*$/m.exec(match[1])
    if (line === null) return ''
    return line[1].trim().replace(/^["']|["']$/g, '').trim()
  }

  function utf8Bytes(text) {
    try {
      if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(text)).length
    } catch { /* fall through */ }
    return String(text).length
  }

  function catalogLinkFor(repoUrl) {
    const url = isHttpUrl(repoUrl) ? repoUrl.replace(/\/+$/, '') : DEFAULT_REPO_URL
    if (/^https?:\/\/github\.com\/[^/]+\/[^/]+$/i.test(url)) return `${url}/blob/main/catalog.json`
    return url
  }

  function isExistsError(error) {
    return error !== null && typeof error === 'object' && error.code === 'exists'
  }

  function isLocalModifiedError(error) {
    return error !== null && typeof error === 'object'
      && (error.code === 'local-modified' || error.code === 'local_modified' || error.code === 'localModified')
  }

  // ── HTTP API ─────────────────────────────────────────────────────────────
  function createHttpApi(options = {}) {
    const resolveBase = () => {
      if (typeof options.baseUrl === 'string' && options.baseUrl !== '') return new URL(options.baseUrl)
      // The trailing slash matters: relative paths resolve under the prefix
      // only when the base ends with `/`.
      const baseURI = typeof document !== 'undefined' && document.baseURI ? document.baseURI : 'http://localhost/'
      return new URL('api/sch-skills/', baseURI)
    }

    async function request(method, path, body) {
      const url = new URL(path, resolveBase())
      let response
      try {
        response = await fetch(url.href, {
          method,
          credentials: 'same-origin',
          cache: 'no-store',
          headers: body === undefined ? {} : { 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        })
      } catch (cause) {
        const error = new Error(`无法连接 sch-skills 服务：${errorText(cause)}`)
        error.code = 'network-error'
        error.cause = cause
        throw error
      }
      let payload = null
      try { payload = await response.json() } catch { /* non-JSON error page */ }
      if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) {
        const apiError = payload !== null && typeof payload === 'object' && payload.error !== null && typeof payload.error === 'object'
          ? payload.error
          : null
        const detailMessage = apiError !== null && apiError.details !== null && typeof apiError.details === 'object'
          && typeof apiError.details.message === 'string' && apiError.details.message.trim() !== ''
          ? apiError.details.message.trim()
          : ''
        const payloadMessage = payload !== null && typeof payload === 'object' && typeof payload.message === 'string'
          ? payload.message.trim()
          : ''
        const apiMessage = apiError !== null && typeof apiError.message === 'string' ? apiError.message.trim() : ''
        const message = apiMessage !== ''
          ? apiMessage
          : detailMessage !== ''
            ? detailMessage
            : payloadMessage !== ''
              ? payloadMessage
              : `sch-skills 请求失败（HTTP ${response.status}）`
        const error = new Error(message)
        error.code = (apiError !== null && apiError.code !== undefined) ? apiError.code : 'http-error'
        error.status = response.status
        if (apiError !== null) {
          error.details = apiError.details ?? apiError
          for (const key of ['name', 'managed', 'backup', 'changed', 'entry', 'path']) {
            if (apiError[key] !== undefined) error[key] = apiError[key]
          }
        }
        throw error
      }
      return payload.value
    }

    return {
      async overview(opts = {}) {
        return request('GET', opts.refresh === true ? 'overview?refresh=1' : 'overview')
      },
      async addCatalog(input = {}) {
        return request('POST', 'catalog', { github: input.github })
      },
      async removeCatalog(id) {
        return request('DELETE', `catalog/${encodeURIComponent(String(id))}`)
      },
      async install(input = {}) {
        return request('POST', 'install', input)
      },
      async update(input = {}) {
        const body = { name: input.name }
        if (input.force === true) body.force = true
        return request('POST', 'update', body)
      },
      async remove(input = {}) {
        return request('POST', 'delete', { name: input.name })
      },
    }
  }

  // ── preview / test mock API ──────────────────────────────────────────────
  /**
   * In-memory API used by preview.html and the Playwright harness. It mirrors
   * the shapes and error codes of the real Host API, including `exists` and
   * `local-modified`, so every confirmation path can be exercised offline.
   */
  function createMockApi(options = {}) {
    const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now()
    const empty = options.empty === true
    const localModified = options.localModified !== false
    const state = {
      builtin: empty ? [] : [
        { id: 'code-review', name: '代码审查', description: '按清单审查 diff：接口契约、错误路径、测试缺口与回滚风险。', github: 'https://github.com/example/sch-skills-catalog/tree/main/skills/code-review', tags: ['开发', '审查'], installed: true },
        { id: 'release-notes', name: '发布说明', description: '从提交记录与 PR 标题整理面向用户的 CHANGELOG 草稿。', github: 'https://github.com/example/sch-skills-catalog/tree/main/skills/release-notes', tags: ['写作', '发布'], installed: true },
        { id: 'commit-polish', name: '提交信息润色', description: '把「改了点东西」整理成清晰的提交信息，并拆出还需要补的检查。', github: 'https://github.com/example/sch-skills-catalog/tree/main/skills/commit-polish', tags: ['开发'], installed: false },
        { id: 'dsh-doc', name: 'DSH 文档速查', description: '示例：与内置 dsh-doc 同名的 catalog 条目，用来演示保留名警告。', github: 'https://github.com/example/sch-skills-catalog/tree/main/skills/dsh-doc', tags: ['示例'], installed: false },
      ],
      custom: empty ? [] : [
        { id: 'weekly-report', name: '周报整理', description: '把本周的工作记录整理成周报草稿：进展、阻塞、下周计划。', github: 'https://github.com/example/my-skills/tree/main/weekly-report', tags: ['写作'], installed: false, createdAt: now - 2 * 86_400_000 },
        { id: 'meeting-notes', name: '会议纪要', description: '把会议速记整理成决议、待办与负责人清单。', github: 'https://github.com/example/my-skills/tree/main/meeting-notes', tags: ['写作'], installed: false, createdAt: now - 86_400_000 },
      ],
      installed: empty ? [] : [
        { name: 'code-review', title: '代码审查', description: '按清单审查 diff：接口契约、错误路径、测试缺口与回滚风险。', github: 'https://github.com/example/sch-skills-catalog/tree/main/skills/code-review', source: 'github', managed: true, digest: 'sha256:9c1f4a7e', installedAt: now - 6 * 86_400_000, updatedAt: now - 2 * 86_400_000 },
        { name: 'release-notes', description: '从提交记录与 PR 标题整理面向用户的 CHANGELOG 草稿。', github: 'https://github.com/example/sch-skills-catalog/tree/main/skills/release-notes', source: 'github', managed: true, digest: 'sha256:51d0b2c8', installedAt: now - 4 * 86_400_000, updatedAt: now - 86_400_000 },
        { name: 'my-notes', description: '把零散想法整理成可检索的笔记（由 skill.md 安装）。', source: 'skillmd', managed: true, digest: 'sha256:2ef9a310', installedAt: now - 86_400_000, updatedAt: now - 86_400_000 },
        { name: 'local-helper', description: '手动放进 $DSH_HOME/skills 的本地技能，不由 sch-skills 托管。', source: 'local', managed: false, digest: 'sha256:7b62c4d1' },
        { name: 'computer-use', description: '与内置 runtime 技能同名（示例警告）。', source: 'local', managed: false, digest: 'sha256:c4a1e0f7', warnings: ['与内置技能 computer-use 同名：项目 .dsh/skills 与内置版本优先，用户安装的副本不会生效。'] },
      ],
      warnings: empty ? [] : ['同名技能按优先级生效：项目 .dsh/skills 与内置 computer-use / dsh-doc / dsh-upgrade-plugin 优先于用户安装的副本。'],
      updatedOnce: new Set(),
      localModifiedAcknowledged: false,
    }

    const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))

    function fail(code, message, status = 400, extra = {}) {
      const error = new Error(message)
      error.code = code
      error.status = status
      Object.assign(error, extra)
      return error
    }

    function hash(text) {
      const source = String(text)
      let h = 5381
      for (let i = 0; i < source.length; i += 1) h = ((h * 33) ^ source.charCodeAt(i)) >>> 0
      return `sha256:${h.toString(16).padStart(8, '0')}${source.length.toString(16)}`
    }

    function syncCatalogFlags() {
      for (const entry of [...state.builtin, ...state.custom]) {
        entry.installed = state.installed.some(skill => skill.name === entry.id)
      }
    }

    function replaceInstalled(existing, next) {
      if (existing === undefined) state.installed.push(next)
      else state.installed[state.installed.indexOf(existing)] = next
    }

    function parseGithub(url) {
      let parsed
      try { parsed = new URL(url) } catch { throw fail('invalid-github-url', '不是有效的链接，请粘贴完整的 GitHub URL。', 400) }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw fail('invalid-github-url', '仅支持 https:// 的 GitHub 链接。', 400)
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
      if (host !== 'github.com' && host !== 'raw.githubusercontent.com') {
        throw fail('invalid-github-url', '仅支持 github.com 与 raw.githubusercontent.com 的公开链接。', 400)
      }
      const parts = parsed.pathname.split('/').filter(Boolean).map(part => {
        try { return decodeURIComponent(part) } catch { return part }
      })
      let repo = ''
      let candidate = ''
      if (host === 'raw.githubusercontent.com') {
        repo = (parts[1] ?? '').replace(/\.git$/, '')
        const rest = parts.slice(3)
        if (rest.length > 0 && /^skill\.md$/i.test(rest[rest.length - 1])) rest.pop()
        candidate = rest.length > 0 ? rest[rest.length - 1] : repo
      } else {
        repo = (parts[1] ?? '').replace(/\.git$/, '')
        const kind = parts[2]
        if (kind === 'tree' || kind === 'blob') {
          const rest = parts.slice(4)
          if (kind === 'blob' && rest.length > 0) rest.pop()
          candidate = rest.length > 0 ? rest[rest.length - 1] : repo
        } else {
          candidate = repo
        }
      }
      if (parts.length < 2 || repo === '') throw fail('invalid-github-url', '链接缺少仓库名，应为 github.com/<owner>/<repo>。', 400)
      let id = String(candidate || repo).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      if (id === '') id = 'custom-skill'
      if (id.length > 60) id = id.slice(0, 60).replace(/-+$/, '')
      return { id, name: candidate || repo, github: url }
    }

    function parseSkillmd(content) {
      const text = String(content ?? '')
      const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
      if (match === null) throw fail('invalid-frontmatter', 'skill.md 必须以 --- 包裹的 frontmatter 开头。', 400)
      const block = match[1]
      const nameLine = /^name:[ \t]*(.+?)[ \t]*$/m.exec(block)
      const descLine = /^description:[ \t]*(.+?)[ \t]*$/m.exec(block)
      const name = (nameLine?.[1] ?? '').trim().replace(/^["']|["']$/g, '').trim()
      const description = (descLine?.[1] ?? '').trim().replace(/^["']|["']$/g, '').trim()
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
        throw fail('invalid-frontmatter', 'frontmatter 的 name 必须是 kebab-case（小写字母、数字与 -），例如 my-skill。', 400)
      }
      if (description === '') throw fail('invalid-frontmatter', 'frontmatter 缺少 description。', 400)
      return { name, description }
    }

    function backupPathFor(name) {
      const date = new Date()
      const pad = value => String(value).padStart(2, '0')
      const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
      return `C:\\Users\\demo\\.dsh\\sch-skills\\backups\\${name}-${stamp}`
    }

    return {
      async overview() {
        if (typeof options.overviewError === 'string' && options.overviewError !== '') {
          throw fail('overview-failed', options.overviewError, 503)
        }
        syncCatalogFlags()
        return {
          skillsDir: 'C:\\Users\\demo\\.dsh\\skills',
          catalog: {
            builtin: clone(state.builtin),
            custom: clone(state.custom),
            ...(typeof options.catalogError === 'string' && options.catalogError !== '' ? { error: options.catalogError } : {}),
            fetchedAt: Math.max(0, now - 120_000),
          },
          installed: clone(state.installed),
          repoUrl: DEFAULT_REPO_URL,
          warnings: clone(state.warnings),
          skillService: options.skillService === undefined ? true : options.skillService,
        }
      },

      async addCatalog(input = {}) {
        const github = asText(input.github).trim()
        if (github === '') throw fail('invalid-github-url', '请填写 GitHub 链接。', 400)
        const parsed = parseGithub(github)
        const existing = state.custom.find(entry => entry.github === github)
        if (existing !== undefined) { syncCatalogFlags(); return clone(existing) }
        const inBuiltin = state.builtin.find(entry => entry.github === github)
        if (inBuiltin !== undefined) { syncCatalogFlags(); return clone(inBuiltin) }
        let id = parsed.id
        let suffix = 2
        while ([...state.builtin, ...state.custom].some(entry => entry.id === id)) {
          id = `${parsed.id}-${suffix}`
          suffix += 1
        }
        const entry = {
          id,
          name: parsed.name,
          description: '从 GitHub 链接添加的示例技能（本地预览数据）。',
          github,
          tags: [],
          installed: false,
          createdAt: Date.now(),
        }
        state.custom.push(entry)
        syncCatalogFlags()
        return clone(entry)
      },

      async removeCatalog(id) {
        const index = state.custom.findIndex(entry => entry.id === id)
        if (index === -1) throw fail('not-found', `「${id}」不在「我的」目录中。`, 404)
        state.custom.splice(index, 1)
        return { id }
      },

      async install(input = {}) {
        const overwrite = input.overwrite === true
        const stamp = Date.now()
        if (input.kind === 'github') {
          const github = asText(input.github).trim()
          if (github === '') throw fail('invalid-request', '缺少 github 参数。', 400)
          let source = [...state.builtin, ...state.custom].find(entry => entry.github === github)
          if (source === undefined) {
            const parsed = parseGithub(github)
            source = { id: parsed.id, name: parsed.name, description: '直接从 GitHub 链接安装的示例技能（本地预览数据）。', github, tags: [], installed: false }
          }
          const existing = state.installed.find(skill => skill.name === source.id)
          if (existing !== undefined && !overwrite) {
            throw fail('exists', `已存在同名技能「${source.id}」。`, 409, { name: source.id, managed: existing.managed === true })
          }
          const next = {
            name: source.id,
            title: source.name !== source.id ? source.name : undefined,
            description: source.description ?? '',
            github: source.github,
            source: 'github',
            managed: true,
            digest: hash(`${source.github}:${stamp}`),
            installedAt: existing?.installedAt ?? stamp,
            updatedAt: stamp,
          }
          replaceInstalled(existing, next)
          state.updatedOnce.delete(source.id)
          syncCatalogFlags()
          return clone(next)
        }
        if (input.kind === 'skillmd') {
          const content = asText(input.content)
          if (content.trim() === '') throw fail('invalid-request', '缺少 skill.md 内容。', 400)
          const meta = parseSkillmd(content)
          const existing = state.installed.find(skill => skill.name === meta.name)
          if (existing !== undefined && !overwrite) {
            throw fail('exists', `已存在同名技能「${meta.name}」。`, 409, { name: meta.name, managed: existing.managed === true })
          }
          const next = {
            name: meta.name,
            description: meta.description,
            source: 'skillmd',
            managed: true,
            digest: hash(content),
            installedAt: existing?.installedAt ?? stamp,
            updatedAt: stamp,
          }
          replaceInstalled(existing, next)
          state.updatedOnce.delete(meta.name)
          syncCatalogFlags()
          return clone(next)
        }
        throw fail('invalid-request', 'kind 只能是 github 或 skillmd。', 400)
      },

      async update(input = {}) {
        const name = asText(input.name).trim()
        const target = state.installed.find(skill => skill.name === name)
        if (target === undefined) throw fail('not-found', `未找到已安装技能「${name}」。`, 404)
        if (!(target.source === 'github' && target.managed === true)) {
          throw fail('not-updatable', '只有由 sch-skills 托管的 GitHub 技能可以更新。', 400)
        }
        if (localModified && name === 'code-review' && !state.localModifiedAcknowledged) {
          if (input.force !== true) {
            throw fail('local-modified', '本地文件与上次安装时的摘要不一致，可能被手动修改过。', 409, { name })
          }
          state.localModifiedAcknowledged = true
        }
        const changed = !state.updatedOnce.has(name) || input.force === true
        state.updatedOnce.add(name)
        if (changed) {
          target.updatedAt = Date.now()
          target.digest = hash(`${target.digest}:updated:${target.updatedAt}`)
        }
        syncCatalogFlags()
        return { name, changed, entry: clone(target) }
      },

      async remove(input = {}) {
        const name = asText(input.name).trim()
        const index = state.installed.findIndex(skill => skill.name === name)
        if (index === -1) throw fail('not-found', `未找到技能「${name}」。`, 404)
        const [removed] = state.installed.splice(index, 1)
        syncCatalogFlags()
        return { name: removed.name, backup: backupPathFor(removed.name) }
      },
    }
  }

  // ── UI ───────────────────────────────────────────────────────────────────
  function createApp(options = {}) {
    ensureStyle()
    const api = options.api ?? createHttpApi()
    const root = document.createElement('div')
    root.className = 'sch-skills-root'
    root.tabIndex = -1
    root.setAttribute('role', 'region')
    root.setAttribute('aria-label', '技能管理')
    root.dataset.ssRoot = '1'

    const state = {
      status: 'idle',
      data: null,
      loadError: '',
      refreshing: false,
      busy: null,
      notice: null,
      modal: null,
      returnFocus: null,
      lastTrigger: null,
    }
    let inflight = null
    let destroyed = false

    const isLocked = () => state.busy !== null || state.refreshing || state.data === null

    function headerHtml(view) {
      const locked = isLocked()
      const counts = view === null
        ? ''
        : `<span class="ss-counts"><span class="ss-count ss-count-installed">已安装 <b>${view.installedCount}</b></span><span class="ss-count ss-count-available">可安装 <b>${view.availableCount}</b></span></span>`
      const repoUrl = state.data !== null ? state.data.repoUrl : DEFAULT_REPO_URL
      return `<header class="ss-head">
        <div class="ss-head-main">
          <div class="ss-head-icon" aria-hidden="true">${ICON.skill}</div>
          <div class="ss-head-copy">
            <div class="ss-kicker">SKILL LIBRARY</div>
            <h1>技能 ${counts}</h1>
            <p class="ss-lede">管理 <code class="ss-code">$DSH_HOME/skills</code> 里的技能：浏览内置目录、从 GitHub 或 skill.md 安装，随时更新与删除。</p>
          </div>
        </div>
        <div class="ss-head-actions">
          <a class="ss-btn ss-btn-sm ss-btn-ghost ss-repo-link" href="${escapeHtml(repoUrl)}" target="_blank" rel="noopener noreferrer" title="打开 sch-skills 仓库">${ICON.box}sch-skills 仓库${ICON.arrow}</a>
          <button type="button" class="ss-btn ss-btn-sm" data-ss-action="refresh" ${locked ? 'disabled' : ''}>${ICON.refresh}${state.refreshing ? '刷新中…' : '刷新'}</button>
          <button type="button" class="ss-btn ss-btn-sm" data-ss-action="open-add-skillmd" ${locked ? 'disabled' : ''}>＋ 添加 skill.md</button>
          <button type="button" class="ss-btn ss-btn-sm ss-btn-primary" data-ss-action="open-add-github" ${locked ? 'disabled' : ''}>＋ 添加 GitHub 链接</button>
        </div>
      </header>`
    }

    function bannerHtml(kind, title, textHtml, opts = {}) {
      const icon = kind === 'success' ? ICON.check : kind === 'warn' ? ICON.warn : kind === 'danger' ? ICON.warn : ICON.info
      const role = opts.role ?? (kind === 'danger' || kind === 'warn' ? 'alert' : 'status')
      const dismiss = opts.dismiss
        ? `<button type="button" class="ss-banner-x" data-ss-action="${escapeHtml(opts.dismiss)}" aria-label="关闭提示">${ICON.close}</button>`
        : ''
      return `<div class="ss-banner ss-banner-${kind}" role="${role}">${icon}<div class="ss-banner-body">${title ? `<span class="ss-banner-title">${escapeHtml(title)}</span>` : ''}${textHtml}</div>${dismiss}</div>`
    }

    function bannersHtml(overview) {
      const out = []
      if (overview.skillService === false) {
        out.push(bannerHtml('danger', '技能服务未启用', 'overview.skillService 为 false：DSH 没有检测到 skills 服务，安装后的技能可能不会在会话中加载。请检查 DSH 版本、<code class="ss-code">skill-filesystem</code> 与 <code class="ss-code">include:skill</code> 配置。'))
      } else if (overview.skillService === undefined) {
        out.push(bannerHtml('warn', '无法确认技能服务状态', 'overview 未返回 <code class="ss-code">skillService</code>；如果安装后技能没有出现在 <code class="ss-code">/</code> 菜单，请检查 DSH 的 skill 服务是否启用。'))
      }
      if (overview.catalog.error !== '') {
        out.push(bannerHtml('warn', '内置目录获取失败', `${escapeHtml(overview.catalog.error)}（当前显示缓存或空目录，不影响安装与删除。）`))
      }
      for (const warning of overview.warnings) {
        out.push(bannerHtml('warn', '提示', escapeHtml(warning)))
      }
      if (state.loadError !== '') {
        out.push(bannerHtml('danger', '刷新失败', `${escapeHtml(state.loadError)} <button type="button" class="ss-inline-link" data-ss-action="refresh" ${isLocked() ? 'disabled' : ''}>重试</button>`, { dismiss: 'dismiss-load-error' }))
      }
      if (state.notice !== null) {
        if (state.notice.kind === 'error') {
          out.push(bannerHtml('danger', '操作未完成', escapeHtml(state.notice.text), { dismiss: 'dismiss-notice' }))
        } else {
          out.push(bannerHtml('success', '', escapeHtml(state.notice.text), { dismiss: 'dismiss-notice' }))
        }
      }
      return out.length > 0 ? `<div class="ss-banners">${out.join('')}</div>` : ''
    }

    function noticeHtml(overview) {
      const where = overview.skillsDir !== ''
        ? `当前用户技能目录：<code class="ss-code">${escapeHtml(overview.skillsDir)}</code>。`
        : '当前用户技能目录由 DSH 的 `$DSH_HOME` 决定。'
      return `<section class="ss-notice" aria-label="生效范围与优先级">
        <div class="ss-notice-head">${ICON.info}生效范围与优先级</div>
        <div class="ss-notice-grid">
          <div class="ss-note"><span class="ss-note-dot"></span><div class="ss-note-text"><strong>安装位置</strong>：技能安装到 <code class="ss-code">$DSH_HOME/skills</code>，不会写入项目目录。${where}</div></div>
          <div class="ss-note"><span class="ss-note-dot"></span><div class="ss-note-text"><strong>同名优先级</strong>：项目 <code class="ss-code">.dsh/skills</code> 与内置 <code class="ss-code">computer-use</code>、<code class="ss-code">dsh-doc</code>、<code class="ss-code">dsh-upgrade-plugin</code> 同名时优先；用户安装的同名副本可能不会生效。</div></div>
          <div class="ss-note"><span class="ss-note-dot"></span><div class="ss-note-text"><strong>生效范围</strong>：技能在 standard / 创造 / PTC 会话生效；chat / minimal 不加载 skill。</div></div>
          <div class="ss-note"><span class="ss-note-dot"></span><div class="ss-note-text"><strong>生效时机</strong>：文件写入后无需重启；新会话或刷新 <code class="ss-code">/</code> 菜单后可见。</div></div>
        </div>
      </section>`
    }

    function sourceBadge(source) {
      if (source === 'github') return '<span class="ss-badge ss-badge-github">GitHub</span>'
      if (source === 'skillmd') return '<span class="ss-badge ss-badge-skillmd">skill.md</span>'
      return '<span class="ss-badge ss-badge-local">本地</span>'
    }

    function originBadge(origin) {
      if (origin === 'custom') return '<span class="ss-badge ss-badge-custom">我的</span>'
      return '<span class="ss-badge ss-badge-builtin">内置</span>'
    }

    function linkHtml(url, label) {
      if (!isHttpUrl(url)) return ''
      return `<a class="ss-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(url)}">${escapeHtml(label)}${ICON.arrow}</a>`
    }

    function cardWarnHtml(list) {
      if (list.length === 0) return ''
      return `<div class="ss-card-warn">${ICON.warn}<div class="ss-card-warn-text">${list.map(item => `<div>${escapeHtml(item)}</div>`).join('')}</div></div>`
    }

    function installedCardHtml(entry) {
      const warnings = warningsFor(entry, 'installed')
      const canUpdate = entry.source === 'github' && entry.managed === true
      const locked = isLocked()
      const busyUpdate = state.busy === `update:${entry.name}`
      const busyDelete = state.busy === `delete:${entry.name}`
      const when = entry.updatedAt ?? entry.installedAt
      const heading = entry.displayName !== entry.name ? entry.displayName : entry.name
      const idLine = entry.displayName !== entry.name ? `<span class="ss-card-id">${escapeHtml(entry.name)}</span>` : ''
      return `<article class="ss-card ss-card-installed" data-ss-skill="${escapeHtml(entry.name)}">
        <div class="ss-card-top">
          <div class="ss-glyph" aria-hidden="true">${ICON.skill}</div>
          <div class="ss-card-heading">
            <div class="ss-card-title-row">
              <h3 class="ss-card-name">${escapeHtml(heading)}</h3>
              <span class="ss-badges">${sourceBadge(entry.source)}</span>
            </div>
            ${idLine}
            <p class="ss-desc">${entry.description !== '' ? escapeHtml(entry.description) : '<span class="ss-dim">暂无简介</span>'}</p>
          </div>
        </div>
        ${cardWarnHtml(warnings)}
        <div class="ss-meta">
          ${entry.github !== '' ? linkHtml(entry.github, '查看 GitHub 来源') : '<span class="ss-meta-quiet">未记录 GitHub 来源</span>'}
          ${when !== null ? `<span class="ss-meta-sep"></span><span>${entry.updatedAt !== null ? '更新于' : '安装于'} ${escapeHtml(formatTime(when))}</span>` : ''}
        </div>
        <div class="ss-card-actions">
          ${canUpdate ? `<button type="button" class="ss-btn ss-btn-sm ss-btn-accent-soft" data-ss-action="update" data-ss-name="${escapeHtml(entry.name)}" ${locked ? 'disabled' : ''}>${ICON.refresh}${busyUpdate ? '更新中…' : '更新'}</button>` : ''}
          <span class="ss-action-grow"></span>
          <button type="button" class="ss-btn ss-btn-sm ss-btn-ghost-danger" data-ss-action="delete" data-ss-name="${escapeHtml(entry.name)}" ${locked ? 'disabled' : ''}>${ICON.trash}${busyDelete ? '删除中…' : '删除'}</button>
        </div>
      </article>`
    }

    function availableCardHtml(entry) {
      const warnings = warningsFor(entry, 'catalog')
      const locked = isLocked()
      const busyInstall = state.busy === `install:${entry.key}`
      const hasGithub = entry.github !== ''
      const alreadyInstalled = entry.installed === true
      const tags = entry.tags.slice(0, 4).map(tag => `<span class="ss-tag">${escapeHtml(tag)}</span>`).join('')
      return `<article class="ss-card ss-card-available" data-ss-catalog="${escapeHtml(entry.key)}">
        <div class="ss-card-top">
          <div class="ss-glyph ss-glyph-catalog" aria-hidden="true">${ICON.box}</div>
          <div class="ss-card-heading">
            <div class="ss-card-title-row">
              <h3 class="ss-card-name">${escapeHtml(entry.name)}</h3>
              <span class="ss-badges">${originBadge(entry.origin)}${entry.large === true ? '<span class="ss-badge" title="下载内容较多，安装/更新可能较慢">大型技能</span>' : ''}${alreadyInstalled ? '<span class="ss-badge ss-badge-local">已安装</span>' : ''}</span>
            </div>
            ${entry.id !== entry.name ? `<span class="ss-card-id">${escapeHtml(entry.id)}</span>` : ''}
            <p class="ss-desc">${entry.description !== '' ? escapeHtml(entry.description) : '<span class="ss-dim">暂无简介</span>'}</p>
          </div>
        </div>
        ${cardWarnHtml(warnings)}
        <div class="ss-meta">
          ${hasGithub ? linkHtml(entry.github, '查看 GitHub 来源') : '<span class="ss-meta-quiet">缺少 GitHub 链接，无法安装</span>'}
          ${entry.homepage !== '' ? linkHtml(entry.homepage, '原项目 GitHub') : ''}
          ${tags !== '' ? `<span class="ss-tags">${tags}</span>` : ''}
        </div>
        <div class="ss-card-actions">
          <button type="button" class="ss-btn ss-btn-sm ss-btn-primary" data-ss-action="install" data-ss-name="${escapeHtml(entry.key)}" ${locked || !hasGithub ? 'disabled' : ''} ${!hasGithub ? 'title="缺少 GitHub 链接，无法安装"' : ''}>${ICON.box}${busyInstall ? '安装中…' : alreadyInstalled ? '覆盖安装' : '安装'}</button>
          <span class="ss-action-grow"></span>
          ${entry.origin === 'custom' ? `<button type="button" class="ss-btn ss-btn-sm ss-btn-ghost-danger" data-ss-action="remove-catalog" data-ss-name="${escapeHtml(entry.key)}" ${locked ? 'disabled' : ''}>${ICON.trash}移出目录</button>` : ''}
        </div>
      </article>`
    }

    function installedSectionHtml(overview, view) {
      const locked = isLocked()
      const body = view.installed.length === 0
        ? `<div class="ss-empty">
            <div class="ss-empty-icon" aria-hidden="true">${ICON.skill}</div>
            <h3>还没有已安装的技能</h3>
            <p>从下方「可安装」里挑一个，或者直接添加 GitHub 链接 / skill.md。安装后会写入 <code class="ss-code">$DSH_HOME/skills</code>。</p>
            <div class="ss-empty-actions">
              <button type="button" class="ss-btn ss-btn-sm ss-btn-primary" data-ss-action="open-add-github" ${locked ? 'disabled' : ''}>＋ 添加 GitHub 链接</button>
              <button type="button" class="ss-btn ss-btn-sm" data-ss-action="open-add-skillmd" ${locked ? 'disabled' : ''}>＋ 添加 skill.md</button>
            </div>
          </div>`
        : `<div class="ss-grid">${view.installed.map(installedCardHtml).join('')}</div>`
      return `<section class="ss-section" aria-label="已安装">
        <div class="ss-section-head">
          <h2>已安装 <span class="ss-section-count">${view.installedCount}</span></h2>
          <span class="ss-section-note">托管 GitHub 技能可更新 · 所有删除都会先备份</span>
        </div>
        ${body}
      </section>`
    }

    function availableSectionHtml(overview, view) {
      const locked = isLocked()
      const repoUrl = overview.repoUrl
      const catalogUrl = catalogLinkFor(repoUrl)
      const body = view.available.length === 0
        ? `<div class="ss-empty">
            <div class="ss-empty-icon" aria-hidden="true">${ICON.box}</div>
            <h3>暂无可安装的技能</h3>
            <p>可以在 <a class="ss-link" href="${escapeHtml(repoUrl)}" target="_blank" rel="noopener noreferrer">sch-skills 仓库</a> 的 <a class="ss-link" href="${escapeHtml(catalogUrl)}" target="_blank" rel="noopener noreferrer">catalog.json</a> 里添加内置链接；也可以直接在本页添加 GitHub 链接或 skill.md。</p>
            <div class="ss-empty-actions">
              <button type="button" class="ss-btn ss-btn-sm ss-btn-primary" data-ss-action="open-add-github" ${locked ? 'disabled' : ''}>＋ 添加 GitHub 链接</button>
              <button type="button" class="ss-btn ss-btn-sm" data-ss-action="open-add-skillmd" ${locked ? 'disabled' : ''}>＋ 添加 skill.md</button>
            </div>
          </div>`
        : `<div class="ss-grid">${view.available.map(availableCardHtml).join('')}</div>`
      return `<section class="ss-section" aria-label="可安装">
        <div class="ss-section-head">
          <h2>可安装 <span class="ss-section-count">${view.availableCount}</span></h2>
          <span class="ss-section-note">内置目录来自 catalog.json · 我的链接只保存在本机</span>
        </div>
        ${body}
      </section>`
    }

    function footerHtml(overview) {
      return `<footer class="ss-foot">
        <span>sch-skills · 技能管理</span>
        <span class="ss-foot-sep">·</span>
        <span>备份保存在 <code class="ss-code">$DSH_HOME/sch-skills/backups</code></span>
        <span class="ss-foot-grow"></span>
        <a class="ss-link" href="${escapeHtml(overview.repoUrl)}" target="_blank" rel="noopener noreferrer">catalog.json / 仓库${ICON.arrow}</a>
      </footer>`
    }

    function pageHtml(overview) {
      const view = deriveView(overview)
      return `<div class="ss-page">
        ${headerHtml(view)}
        ${bannersHtml(overview)}
        ${noticeHtml(overview)}
        ${installedSectionHtml(overview, view)}
        ${availableSectionHtml(overview, view)}
        ${footerHtml(overview)}
      </div>`
    }

    function shellHtml() {
      const failed = state.status === 'error' && !state.refreshing
      if (failed) {
        return `<div class="ss-page">
          ${headerHtml(null)}
          <div class="ss-state" role="alert">
            <div class="ss-state-icon" aria-hidden="true">${ICON.warn}</div>
            <h3>读取技能目录失败</h3>
            <p>${escapeHtml(state.loadError !== '' ? state.loadError : '无法读取 /api/sch-skills/overview，请确认 Host 插件已启用。')}</p>
            <button type="button" class="ss-btn ss-btn-primary" data-ss-action="retry" ${state.refreshing ? 'disabled' : ''}>${ICON.refresh}重试</button>
          </div>
        </div>`
      }
      const skeletons = Array.from({ length: 6 }, () => '<div class="ss-skel"></div>').join('')
      return `<div class="ss-page">
        ${headerHtml(null)}
        <div class="ss-loading"><span class="ss-spinner" aria-hidden="true"></span><span>正在读取技能目录…</span></div>
        <div class="ss-skel-grid" aria-hidden="true">${skeletons}</div>
      </div>`
    }

    function modalErrorHtml(message) {
      return `<div class="ss-modal-error" role="alert">${ICON.warn}<span>${escapeHtml(message)}</span></div>`
    }

    function modalCloseHtml(busy) {
      return `<button type="button" class="ss-modal-close" data-ss-action="close-modal" aria-label="关闭" ${busy ? 'disabled' : ''}>${ICON.close}</button>`
    }

    function addGithubModalHtml(modal, busy) {
      return `<div class="ss-backdrop" data-ss-backdrop>
        <div class="ss-modal ss-modal-add" role="dialog" aria-modal="true" aria-labelledby="ss-modal-title" data-ss-modal>
          ${modalCloseHtml(busy)}
          <div class="ss-modal-icon ss-tone-accent" aria-hidden="true">${ICON.link}</div>
          <h2 id="ss-modal-title">添加 GitHub 链接</h2>
          <p class="ss-modal-desc">粘贴公开 GitHub 仓库、子目录或 SKILL.md 链接。sch-skills 会读取 frontmatter，把该技能加入「可安装」，确认后再安装到本机。</p>
          <form data-ss-form="github" novalidate>
            <div class="ss-field">
              <label class="ss-field-label" for="ss-github-input">GitHub 链接</label>
              <input class="ss-input" id="ss-github-input" name="github" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://github.com/owner/repo/tree/main/skills/my-skill" value="${escapeHtml(modal.github)}" data-ss-field="github" data-ss-autofocus ${busy ? 'disabled' : ''}>
            </div>
            <div class="ss-examples" aria-label="支持的链接示例">
              <div class="ss-example"><span class="ss-example-label">仓库</span><code>https://github.com/owner/repo</code></div>
              <div class="ss-example"><span class="ss-example-label">子目录</span><code>https://github.com/owner/repo/tree/main/skills/my-skill</code></div>
              <div class="ss-example"><span class="ss-example-label">SKILL.md</span><code>https://github.com/owner/repo/blob/main/skills/my-skill/SKILL.md</code></div>
            </div>
            <p class="ss-hint">${ICON.info}<span>仓库只有一个 SKILL.md 时可直接用仓库链接；包含多个 skill 时需带上子目录（或指向具体的 SKILL.md）。仅支持公开 GitHub 仓库。</span></p>
            ${modal.error !== '' ? modalErrorHtml(modal.error) : ''}
            <div class="ss-modal-actions">
              <button type="button" class="ss-btn" data-ss-action="close-modal" ${busy ? 'disabled' : ''}>取消</button>
              <button type="submit" class="ss-btn ss-btn-primary" ${busy ? 'disabled' : ''}>${busy ? '添加中…' : '添加到「可安装」'}</button>
            </div>
          </form>
        </div>
      </div>`
    }

    function addSkillmdModalHtml(modal, busy) {
      const fileName = modal.fileName !== '' ? modal.fileName : '或直接粘贴到上方文本框'
      return `<div class="ss-backdrop" data-ss-backdrop>
        <div class="ss-modal ss-modal-add" role="dialog" aria-modal="true" aria-labelledby="ss-modal-title" data-ss-modal>
          ${modalCloseHtml(busy)}
          <div class="ss-modal-icon ss-tone-accent" aria-hidden="true">${ICON.file}</div>
          <h2 id="ss-modal-title">添加 skill.md</h2>
          <p class="ss-modal-desc">粘贴完整的 SKILL.md，或选择一个 .md 文件读入。提交后会校验 frontmatter（kebab-case 的 <code class="ss-code">name</code> 与 <code class="ss-code">description</code>），再安装到 <code class="ss-code">$DSH_HOME/skills/&lt;name&gt;/SKILL.md</code>。</p>
          <form data-ss-form="skillmd" novalidate>
            <div class="ss-field">
              <div class="ss-field-label"><label for="ss-skillmd-input">SKILL.md 内容</label><span>支持 frontmatter + Markdown 正文</span></div>
              <textarea class="ss-textarea" id="ss-skillmd-input" name="content" spellcheck="false" placeholder="${escapeHtml(SKILLMD_PLACEHOLDER)}" data-ss-field="content" data-ss-autofocus ${busy ? 'disabled' : ''}>${escapeHtml(modal.content)}</textarea>
            </div>
            <div class="ss-file-row">
              <label class="ss-file-btn">${ICON.upload}选择 .md 文件<input class="ss-file-input" type="file" accept=".md,.markdown,text/markdown,text/plain" data-ss-field="file" aria-label="选择 .md 文件" ${busy ? 'disabled' : ''}></label>
              <span class="ss-file-name">${escapeHtml(fileName)}</span>
            </div>
            <p class="ss-hint">${ICON.info}<span>必须包含 <code class="ss-code">---</code> 包裹的 frontmatter：<code class="ss-code">name</code> 只能是小写字母、数字与 <code class="ss-code">-</code>，<code class="ss-code">description</code> 必填。格式不合法的 skill 会被 DSH 静默跳过。内容上限 2 MB。</span></p>
            ${modal.error !== '' ? modalErrorHtml(modal.error) : ''}
            <div class="ss-modal-actions">
              <button type="button" class="ss-btn" data-ss-action="close-modal" ${busy ? 'disabled' : ''}>取消</button>
              <button type="submit" class="ss-btn ss-btn-primary" ${busy ? 'disabled' : ''}>${busy ? '安装中…' : '安装 skill.md'}</button>
            </div>
          </form>
        </div>
      </div>`
    }

    function overwriteModalHtml(modal, busy) {
      const name = modal.name !== '' ? modal.name : ''
      const title = name !== '' ? `覆盖同名技能「${escapeHtml(name)}」？` : '覆盖同名技能？'
      const managed = modal.managed === true
      const desc = managed
        ? '已存在由 sch-skills 托管的同名技能。继续覆盖会先备份现有文件，再写入新内容并更新托管记录。'
        : '已存在同名技能（可能是本地技能或未托管的文件）。继续覆盖会先整体备份现有技能，再写入新内容；原文件可以在 backups 里找回。'
      const cancelAction = modal.source === 'skillmd' ? 'back-to-skillmd' : 'close-modal'
      const cancelLabel = modal.source === 'skillmd' ? '返回修改' : '取消'
      return `<div class="ss-backdrop" data-ss-backdrop>
        <div class="ss-modal" role="dialog" aria-modal="true" aria-labelledby="ss-modal-title" data-ss-modal>
          ${modalCloseHtml(busy)}
          <div class="ss-modal-icon ss-tone-warn" aria-hidden="true">${ICON.warn}</div>
          <h2 id="ss-modal-title">${title}</h2>
          <p class="ss-modal-desc">${desc}</p>
          <div class="ss-callout">${ICON.info}<div>覆盖前会自动把现有技能备份到 <code class="ss-code">$DSH_HOME/sch-skills/backups/</code>，之后可从备份手动恢复。</div></div>
          ${modal.error !== '' ? modalErrorHtml(modal.error) : ''}
          <div class="ss-modal-actions">
            <button type="button" class="ss-btn" data-ss-action="${cancelAction}" data-ss-autofocus ${busy ? 'disabled' : ''}>${cancelLabel}</button>
            <button type="button" class="ss-btn ss-btn-danger-solid" data-ss-action="confirm-overwrite" ${busy ? 'disabled' : ''}>${busy ? '覆盖中…' : '备份并覆盖'}</button>
          </div>
        </div>
      </div>`
    }

    function forceModalHtml(modal, busy) {
      return `<div class="ss-backdrop" data-ss-backdrop>
        <div class="ss-modal" role="dialog" aria-modal="true" aria-labelledby="ss-modal-title" data-ss-modal>
          ${modalCloseHtml(busy)}
          <div class="ss-modal-icon ss-tone-warn" aria-hidden="true">${ICON.warn}</div>
          <h2 id="ss-modal-title">强制更新「${escapeHtml(modal.name)}」？</h2>
          <p class="ss-modal-desc">本地文件与上次安装时记录的摘要不一致，技能可能被手动修改过。继续更新会用 GitHub 上的版本覆盖当前文件，覆盖前会先备份现有内容。</p>
          <div class="ss-callout">${ICON.info}<div>如果本地改动需要保留，请先取消并自行备份。强制更新成功后，本地修改将被 GitHub 版本替换。</div></div>
          ${modal.error !== '' ? modalErrorHtml(modal.error) : ''}
          <div class="ss-modal-actions">
            <button type="button" class="ss-btn" data-ss-action="close-modal" data-ss-autofocus ${busy ? 'disabled' : ''}>取消</button>
            <button type="button" class="ss-btn ss-btn-danger-solid" data-ss-action="confirm-force-update" ${busy ? 'disabled' : ''}>${busy ? '更新中…' : '备份并强制更新'}</button>
          </div>
        </div>
      </div>`
    }

    function deleteModalHtml(modal, busy) {
      const unmanaged = modal.managed === false || modal.source === 'local'
      const local = modal.source === 'local'
      let desc
      if (local) {
        desc = `「${escapeHtml(modal.name)}」是未托管的本地技能，不是由 sch-skills 安装的，也不在托管记录里。删除前会先整体备份到 <code class="ss-code">$DSH_HOME/sch-skills/backups/</code>，然后从 <code class="ss-code">$DSH_HOME/skills</code> 移除；删除后不会出现在「已安装」，也不会自动重装。请确认这是你不再需要的本地技能。`
      } else if (unmanaged) {
        desc = `「${escapeHtml(modal.name)}」未在 sch-skills 的托管记录中。删除前会先整体备份到 <code class="ss-code">$DSH_HOME/sch-skills/backups/</code>，然后从 <code class="ss-code">$DSH_HOME/skills</code> 移除；之后无法通过「更新」恢复。`
      } else {
        desc = `将从 <code class="ss-code">$DSH_HOME/skills</code> 中移除「${escapeHtml(modal.name)}」。删除前会先把现有技能整体备份到 <code class="ss-code">$DSH_HOME/sch-skills/backups/</code>；需要时可以从备份恢复。`
      }
      return `<div class="ss-backdrop" data-ss-backdrop>
        <div class="ss-modal" role="dialog" aria-modal="true" aria-labelledby="ss-modal-title" data-ss-modal>
          ${modalCloseHtml(busy)}
          <div class="ss-modal-icon ss-tone-danger" aria-hidden="true">${ICON.trash}</div>
          <h2 id="ss-modal-title">删除技能「${escapeHtml(modal.name)}」？</h2>
          <p class="ss-modal-desc">${desc}</p>
          ${unmanaged ? `<div class="ss-callout">${ICON.warn}<div>${local ? '这是本地技能：sch-skills 不会重新安装它，请确认要删除的是你不再需要的文件。' : '该技能未托管：删除后 sch-skills 不会再管理它，请确认要删除的是正确的那一个。'}</div></div>` : ''}
          ${modal.error !== '' ? modalErrorHtml(modal.error) : ''}
          <div class="ss-modal-actions">
            <button type="button" class="ss-btn" data-ss-action="close-modal" data-ss-autofocus ${busy ? 'disabled' : ''}>取消</button>
            <button type="button" class="ss-btn ss-btn-danger-solid" data-ss-action="confirm-delete" ${busy ? 'disabled' : ''}>${busy ? '删除中…' : '确认删除'}</button>
          </div>
        </div>
      </div>`
    }

    function removeCatalogModalHtml(modal, busy) {
      return `<div class="ss-backdrop" data-ss-backdrop>
        <div class="ss-modal" role="dialog" aria-modal="true" aria-labelledby="ss-modal-title" data-ss-modal>
          ${modalCloseHtml(busy)}
          <div class="ss-modal-icon ss-tone-warn" aria-hidden="true">${ICON.box}</div>
          <h2 id="ss-modal-title">把「${escapeHtml(modal.name)}」移出「我的」目录？</h2>
          <p class="ss-modal-desc">只会移除这条保存在本机的 GitHub 链接，不会删除已经安装的 skill，也不会影响内置目录。之后仍可以重新添加。</p>
          ${modal.error !== '' ? modalErrorHtml(modal.error) : ''}
          <div class="ss-modal-actions">
            <button type="button" class="ss-btn" data-ss-action="close-modal" data-ss-autofocus ${busy ? 'disabled' : ''}>取消</button>
            <button type="button" class="ss-btn ss-btn-danger-solid" data-ss-action="confirm-catalog-remove" ${busy ? 'disabled' : ''}>${busy ? '移除中…' : '移出目录'}</button>
          </div>
        </div>
      </div>`
    }

    function modalHtml() {
      const modal = state.modal
      if (modal === null) return ''
      const busy = state.busy !== null
      switch (modal.type) {
        case 'add-github': return addGithubModalHtml(modal, busy)
        case 'add-skillmd': return addSkillmdModalHtml(modal, busy)
        case 'confirm-overwrite': return overwriteModalHtml(modal, busy)
        case 'confirm-force': return forceModalHtml(modal, busy)
        case 'confirm-delete': return deleteModalHtml(modal, busy)
        case 'confirm-catalog-remove': return removeCatalogModalHtml(modal, busy)
        default: return ''
      }
    }

    function render() {
      if (destroyed) return
      const scrollTop = root.scrollTop
      const overview = state.data
      root.innerHTML = `${overview === null ? shellHtml() : pageHtml(overview)}${modalHtml()}`
      root.scrollTop = scrollTop
      if (state.modal !== null) {
        const target = root.querySelector('[data-ss-autofocus]')
          ?? root.querySelector('[data-ss-modal] input, [data-ss-modal] textarea, [data-ss-modal] button')
        if (target !== null && target !== undefined && typeof target.focus === 'function') {
          try { target.focus() } catch { /* focus is best effort */ }
        }
      }
    }

    function focusTrigger(trigger) {
      if (trigger === null || trigger === undefined) return
      const nodes = root.querySelectorAll('[data-ss-action]')
      for (const node of nodes) {
        if (node.dataset.ssAction === trigger.action && (node.dataset.ssName ?? '') === (trigger.name ?? '')) {
          try { node.focus() } catch { /* focus is best effort */ }
          return
        }
      }
    }

    function openModal(modal) {
      state.modal = modal
      render()
    }

    function openAddGithub() {
      state.notice = null
      state.returnFocus = state.lastTrigger !== null ? { ...state.lastTrigger } : null
      openModal({ type: 'add-github', github: '', error: '' })
    }

    function openAddSkillmd() {
      state.notice = null
      state.returnFocus = state.lastTrigger !== null ? { ...state.lastTrigger } : null
      openModal({ type: 'add-skillmd', content: '', fileName: '', error: '' })
    }

    function closeModal() {
      if (state.busy !== null) return
      const trigger = state.returnFocus
      state.returnFocus = null
      state.modal = null
      render()
      focusTrigger(trigger)
    }

    function backToSkillmd() {
      if (state.busy !== null) return
      const modal = state.modal
      if (modal === null || modal.type !== 'confirm-overwrite') return
      openModal({ type: 'add-skillmd', content: modal.content ?? '', fileName: modal.fileName ?? '', error: '' })
    }

    function trapFocus(event) {
      const modal = root.querySelector('[data-ss-modal]')
      if (modal === null || modal === undefined) return
      const focusables = Array.from(modal.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href]'))
        .filter(node => node.getClientRects().length > 0)
      if (focusables.length === 0) { event.preventDefault(); return }
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey) {
        if (document.activeElement === first || !modal.contains(document.activeElement)) { event.preventDefault(); last.focus() }
      } else if (document.activeElement === last || !modal.contains(document.activeElement)) {
        event.preventDefault(); first.focus()
      }
    }

    async function loadData(options = {}) {
      if (inflight !== null) return inflight
      const refresh = options.refresh === true
      const first = state.data === null
      state.refreshing = true
      state.loadError = ''
      if (first) state.status = 'loading'
      render()
      inflight = (async () => {
        try {
          const raw = await api.overview({ refresh })
          state.data = normalizeOverview(raw)
          state.status = 'ready'
          state.loadError = ''
        } catch (error) {
          if (state.data === null) {
            state.status = 'error'
            state.loadError = errorText(error)
          } else {
            state.loadError = errorText(error)
          }
        } finally {
          inflight = null
          state.refreshing = false
          render()
        }
      })()
      return inflight
    }

    async function submitAddGithub() {
      const modal = state.modal
      if (modal === null || modal.type !== 'add-github' || state.busy !== null) return
      const github = asText(modal.github).trim()
      if (github === '') {
        modal.error = '请填写 GitHub 链接。'
        render()
        return
      }
      if (!isHttpUrl(github)) {
        modal.error = '请输入以 https:// 开头的完整 GitHub 链接。'
        render()
        return
      }
      state.busy = 'catalog:add'
      modal.error = ''
      render()
      try {
        const entry = unwrapEntry(await api.addCatalog({ github }))
        state.busy = null
        state.modal = null
        state.returnFocus = null
        const label = asText(entry?.name || entry?.id).trim() || github
        state.notice = { kind: 'success', text: `已添加「${label}」到「可安装」。` }
        await loadData()
      } catch (error) {
        state.busy = null
        modal.error = errorText(error)
        render()
      }
    }

    async function submitSkillmd() {
      const modal = state.modal
      if (modal === null || modal.type !== 'add-skillmd' || state.busy !== null) return
      const content = asText(modal.content)
      if (content.trim() === '') {
        modal.error = '请粘贴 SKILL.md 内容，或选择一个 .md 文件。'
        render()
        return
      }
      if (utf8Bytes(content) > MAX_SKILLMD_BYTES) {
        modal.error = `内容超过 2 MB 上限（当前约 ${formatBytes(utf8Bytes(content))}），请精简后再试。`
        render()
        return
      }
      state.busy = 'install:skillmd'
      modal.error = ''
      render()
      try {
        const entry = unwrapEntry(await api.install({ kind: 'skillmd', content }))
        state.busy = null
        state.modal = null
        state.returnFocus = null
        const name = asText(entry?.name).trim() || parseSkillName(content) || '未命名'
        state.notice = { kind: 'success', text: `已安装 skill.md 技能「${name}」。` }
        await loadData()
      } catch (error) {
        state.busy = null
        if (isExistsError(error)) {
          const meta = errorMeta(error, parseSkillName(content))
          state.modal = {
            type: 'confirm-overwrite',
            source: 'skillmd',
            content,
            fileName: modal.fileName ?? '',
            name: meta.name,
            managed: meta.managed,
            error: '',
          }
          render()
          return
        }
        modal.error = errorText(error)
        render()
      }
    }

    async function confirmOverwrite() {
      const modal = state.modal
      if (modal === null || modal.type !== 'confirm-overwrite' || state.busy !== null) return
      if (modal.source === 'skillmd') {
        state.busy = 'install:skillmd'
        modal.error = ''
        render()
        try {
          const entry = unwrapEntry(await api.install({ kind: 'skillmd', content: modal.content, overwrite: true }))
          state.busy = null
          state.modal = null
          state.returnFocus = null
          const name = asText(entry?.name).trim() || modal.name || '未命名'
          state.notice = { kind: 'success', text: `已覆盖安装「${name}」，原文件已备份。` }
          await loadData()
        } catch (error) {
          state.busy = null
          modal.error = errorText(error)
          render()
        }
        return
      }
      const github = asText(modal.github).trim()
      state.busy = `install:${modal.entryKey}`
      modal.error = ''
      render()
      try {
        const entry = unwrapEntry(await api.install({ kind: 'github', github, overwrite: true, ...(modal.large === true ? { large: true } : {}) }))
        state.busy = null
        state.modal = null
        state.returnFocus = null
        const name = asText(entry?.name).trim() || modal.name || '未命名'
        state.notice = { kind: 'success', text: `已覆盖安装「${name}」，原文件已备份。` }
        await loadData()
      } catch (error) {
        state.busy = null
        modal.error = errorText(error)
        render()
      }
    }

    function findInstalled(name) {
      if (state.data === null) return null
      return state.data.installed.find(entry => entry.name === name) ?? null
    }

    function findAvailable(key) {
      if (state.data === null) return null
      return deriveView(state.data).available.find(entry => entry.key === key) ?? null
    }

    async function installCatalog(key) {
      if (state.busy !== null) return
      const entry = findAvailable(key)
      state.notice = null
      if (entry === null) {
        state.notice = { kind: 'error', text: '该条目已不在「可安装」列表中，请刷新后重试。' }
        render()
        return
      }
      if (entry.github === '') {
        state.notice = { kind: 'error', text: `「${entry.name}」缺少 GitHub 链接，无法安装。` }
        render()
        return
      }
      state.busy = `install:${entry.key}`
      render()
      try {
        const installed = unwrapEntry(await api.install({ kind: 'github', github: entry.github, ...(entry.large === true ? { large: true } : {}) }))
        state.busy = null
        state.notice = { kind: 'success', text: `已安装「${asText(installed?.name).trim() || entry.id}」。` }
        await loadData()
      } catch (error) {
        state.busy = null
        if (isExistsError(error)) {
          const meta = errorMeta(error, entry.id)
          state.modal = {
            type: 'confirm-overwrite',
            source: 'catalog',
            entryKey: entry.key,
            github: entry.github,
            ...(entry.large === true ? { large: true } : {}),
            label: entry.name,
            name: meta.name,
            managed: meta.managed,
            error: '',
          }
          state.returnFocus = { action: 'install', name: entry.key }
          render()
          return
        }
        state.notice = { kind: 'error', text: `安装「${entry.name}」失败：${errorText(error)}` }
        render()
      }
    }

    async function updateSkill(name) {
      if (state.busy !== null) return
      state.notice = null
      state.busy = `update:${name}`
      render()
      try {
        const result = await api.update({ name })
        const updated = result?.entry ?? null
        const changed = result?.changed === true
        state.busy = null
        state.notice = { kind: 'success', text: changed ? `已更新「${asText(updated?.name).trim() || name}」。` : `「${name}」已是最新版本，无需更新。` }
        await loadData()
      } catch (error) {
        state.busy = null
        if (isLocalModifiedError(error)) {
          state.modal = { type: 'confirm-force', name, error: '' }
          state.returnFocus = { action: 'update', name }
          render()
          return
        }
        state.notice = { kind: 'error', text: `更新「${name}」失败：${errorText(error)}` }
        render()
      }
    }

    async function confirmForceUpdate() {
      const modal = state.modal
      if (modal === null || modal.type !== 'confirm-force' || state.busy !== null) return
      const name = modal.name
      state.busy = `update:${name}`
      modal.error = ''
      render()
      try {
        const result = await api.update({ name, force: true })
        const updated = result?.entry ?? null
        state.busy = null
        state.modal = null
        state.returnFocus = null
        const changed = result?.changed === true
        state.notice = { kind: 'success', text: changed ? `已强制更新「${asText(updated?.name).trim() || name}」，原文件已备份。` : `「${name}」已是最新版本，无需更新。` }
        await loadData()
      } catch (error) {
        state.busy = null
        modal.error = errorText(error)
        render()
      }
    }

    function openDeleteConfirm(name) {
      const entry = findInstalled(name)
      if (entry === null) {
        state.notice = { kind: 'error', text: `未找到技能「${name}」，列表可能已过期，请刷新后重试。` }
        render()
        return
      }
      state.notice = null
      state.returnFocus = state.lastTrigger !== null ? { ...state.lastTrigger } : null
      openModal({ type: 'confirm-delete', name: entry.name, source: entry.source, managed: entry.managed, error: '' })
    }

    async function confirmDelete() {
      const modal = state.modal
      if (modal === null || modal.type !== 'confirm-delete' || state.busy !== null) return
      const name = modal.name
      state.busy = `delete:${name}`
      modal.error = ''
      render()
      try {
        const result = await api.remove({ name })
        state.busy = null
        state.modal = null
        state.returnFocus = null
        const backup = asText(result?.backup).trim()
        state.notice = {
          kind: 'success',
          text: backup !== '' ? `已删除「${name}」，备份位于 ${backup}` : `已删除「${name}」，删除前已自动备份。`,
        }
        await loadData()
      } catch (error) {
        state.busy = null
        modal.error = errorText(error)
        render()
      }
    }

    function openRemoveCatalog(key) {
      const entry = findAvailable(key)
      if (entry === null || entry.origin !== 'custom') {
        state.notice = { kind: 'error', text: '该条目已不在「我的」目录中，请刷新后重试。' }
        render()
        return
      }
      state.notice = null
      state.returnFocus = state.lastTrigger !== null ? { ...state.lastTrigger } : null
      openModal({ type: 'confirm-catalog-remove', key: entry.key, id: entry.id, name: entry.name, error: '' })
    }

    async function confirmRemoveCatalog() {
      const modal = state.modal
      if (modal === null || modal.type !== 'confirm-catalog-remove' || state.busy !== null) return
      const id = modal.id
      state.busy = 'catalog:remove'
      modal.error = ''
      render()
      try {
        await api.removeCatalog(id)
        state.busy = null
        state.modal = null
        state.returnFocus = null
        state.notice = { kind: 'success', text: `已把「${modal.name}」移出「我的」目录，已安装的技能不受影响。` }
        await loadData()
      } catch (error) {
        state.busy = null
        modal.error = errorText(error)
        render()
      }
    }

    async function readSkillFile(input) {
      const modal = state.modal
      if (modal === null || modal.type !== 'add-skillmd') return
      const file = input.files && input.files[0]
      if (file === undefined || file === null) return
      const name = typeof file.name === 'string' && file.name !== '' ? file.name : 'skill.md'
      if (!/\.(md|markdown)$/i.test(name)) {
        modal.error = `请选择 .md 文件（收到：${name}）。`
        render()
        return
      }
      if (typeof file.size === 'number' && file.size > MAX_SKILLMD_BYTES) {
        modal.error = `文件超过 2 MB 上限（${formatBytes(file.size)}），请精简后再试。`
        render()
        return
      }
      let text = ''
      try {
        text = await file.text()
      } catch (error) {
        modal.error = `读取文件失败：${errorText(error)}`
        render()
        return
      }
      if (state.modal !== modal) return
      modal.fileName = name
      if (!/\S/.test(text)) {
        modal.content = ''
        modal.error = '所选文件内容为空。'
        render()
        return
      }
      modal.content = text
      modal.error = ''
      render()
    }

    function onClick(event) {
      const target = event.target
      if (target !== null && target !== undefined && target.nodeType === 1 && typeof target.matches === 'function' && target.matches('[data-ss-backdrop]')) {
        if (state.busy === null) closeModal()
        return
      }
      const actionEl = target !== null && target !== undefined && typeof target.closest === 'function' ? target.closest('[data-ss-action]') : null
      if (actionEl === null || actionEl === undefined) return
      const action = actionEl.dataset.ssAction
      if (state.busy !== null && action !== 'dismiss-notice' && action !== 'dismiss-load-error') return
      state.lastTrigger = { action, name: actionEl.dataset.ssName ?? '' }
      switch (action) {
        case 'refresh': void loadData({ refresh: true }); break
        case 'retry': void loadData(); break
        case 'open-add-github': openAddGithub(); break
        case 'open-add-skillmd': openAddSkillmd(); break
        case 'close-modal': closeModal(); break
        case 'back-to-skillmd': backToSkillmd(); break
        case 'install': void installCatalog(actionEl.dataset.ssName ?? ''); break
        case 'update': void updateSkill(actionEl.dataset.ssName ?? ''); break
        case 'delete': openDeleteConfirm(actionEl.dataset.ssName ?? ''); break
        case 'remove-catalog': openRemoveCatalog(actionEl.dataset.ssName ?? ''); break
        case 'confirm-delete': void confirmDelete(); break
        case 'confirm-overwrite': void confirmOverwrite(); break
        case 'confirm-force-update': void confirmForceUpdate(); break
        case 'confirm-catalog-remove': void confirmRemoveCatalog(); break
        case 'dismiss-notice': state.notice = null; render(); break
        case 'dismiss-load-error': state.loadError = ''; render(); break
        default: break
      }
    }

    function onSubmit(event) {
      const form = event.target !== null && event.target !== undefined && typeof event.target.closest === 'function'
        ? event.target.closest('[data-ss-form]')
        : null
      if (form === null || form === undefined) return
      event.preventDefault()
      if (state.busy !== null) return
      if (form.dataset.ssForm === 'github') void submitAddGithub()
      else if (form.dataset.ssForm === 'skillmd') void submitSkillmd()
    }

    function onInput(event) {
      const target = event.target
      const field = target !== null && target !== undefined && target.dataset !== undefined ? target.dataset.ssField : undefined
      const modal = state.modal
      if (field === undefined || modal === null) return
      if (field === 'github' && modal.type === 'add-github') {
        modal.github = target.value
        clearModalError(modal)
      } else if (field === 'content' && modal.type === 'add-skillmd') {
        modal.content = target.value
        clearModalError(modal)
      }
    }

    /** Clear a stale inline error without re-rendering (which would move the caret). */
    function clearModalError(modal) {
      if (modal.error === '') return
      modal.error = ''
      const node = root.querySelector('.ss-modal-error')
      if (node !== null && node !== undefined && node.parentNode !== null && node.parentNode !== undefined) {
        node.parentNode.removeChild(node)
      }
    }

    function onChange(event) {
      const target = event.target
      if (target === null || target === undefined || target.dataset === undefined) return
      if (target.dataset.ssField === 'file') void readSkillFile(target)
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        if (state.modal !== null) {
          event.preventDefault()
          if (state.busy === null) closeModal()
        }
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && state.modal !== null && state.modal.type === 'add-skillmd' && state.busy === null) {
        event.preventDefault()
        void submitSkillmd()
        return
      }
      if (event.key === 'Tab' && state.modal !== null) trapFocus(event)
    }

    root.addEventListener('click', onClick)
    root.addEventListener('submit', onSubmit)
    root.addEventListener('input', onInput)
    root.addEventListener('change', onChange)
    root.addEventListener('keydown', onKeyDown)

    render()
    // Fetch a fresh built-in catalog when the page opens; if GitHub is offline
    // the Host falls back to the cached catalog with a non-fatal warning.
    void loadData({ refresh: true })

    return {
      el: root,
      /** Re-render from the current state (preview/test seam). */
      refresh: () => render(),
      destroy: () => {
        destroyed = true
        root.removeEventListener('click', onClick)
        root.removeEventListener('submit', onSubmit)
        root.removeEventListener('input', onInput)
        root.removeEventListener('change', onChange)
        root.removeEventListener('keydown', onKeyDown)
      },
    }
  }

  // Preview/test seam: preview.html mounts the same app without DSH.
  const preview = {
    PANEL_ID,
    API_PREFIX,
    RESERVED_NAMES,
    CSS,
    ensureStyle,
    createHttpApi,
    createMockApi,
    createApp,
    normalizeOverview,
    deriveView,
    warningsFor,
    formatTime,
    formatBytes,
    errorText,
    errorMeta,
    parseSkillName,
    unwrapEntry,
    isHttpUrl,
    catalogLinkFor,
    isExistsError,
    isLocalModifiedError,
  }
  if (typeof window !== 'undefined') window.__SCH_SKILLS_PREVIEW__ = preview

  // ── DSH Client module ────────────────────────────────────────────────────
  const loader = typeof window !== 'undefined' ? window.__ModuleLoader__ : undefined
  if (loader !== undefined && typeof loader.load === 'function') {
    loader.load({
      id: PANEL_ID,
      factory(require) {
        const React = require('react')

        function SkillsIcon({ size = 16, active = false }) {
          return React.createElement(
            'svg',
            {
              width: size,
              height: size,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 1.65,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              'aria-hidden': true,
              style: active ? { color: 'var(--dsw-alias-brand-primary, currentColor)' } : undefined,
            },
            React.createElement('path', { d: 'M12 3.5 13.9 8.6 19 10.5l-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5Z' }),
            React.createElement('path', { d: 'M18.5 15.5v4M16.5 17.5h4M5.5 16.5v3M4 18h3' }),
          )
        }

        function createMount() {
          return function SchSkillsMount() {
            const hostRef = React.useRef(null)
            React.useEffect(() => {
              const host = hostRef.current
              if (host === null) return undefined
              const app = createApp({ api: createHttpApi() })
              host.appendChild(app.el)
              return () => {
                app.destroy()
                if (app.el.parentNode === host) host.removeChild(app.el)
              }
            }, [])
            // Inline sizing keeps the stylesheet fully scoped under
            // `.sch-skills-root` while still filling the DSH main panel.
            return React.createElement('div', { className: 'sch-skills-mount', style: { height: '100%', minHeight: 0 }, ref: hostRef })
          }
        }

        const MainView = createMount()

        /**
         * Wire the skills page into DSH:
         * - `sidebar.panellist`: left-nav entry; its id must equal the main
         *   panel key, which is how the shell connects a click on the icon to
         *   the central panel. The icon receives the sidebar's `{ size, active }`.
         * - `main`: the full panel itself.
         *
         * `ctx.slots.inject` / `ctx.slots.register` register their effects on
         * this plugin fiber, so plugin unload / HMR removes both contributions
         * without extra `ctx.effect` wrappers. No better-sidebar tab is
         * registered: sch-skills owns its own sidebar entry and main panel.
         */
        function apply(ctx) {
          ctx.slots.inject('sidebar.panellist', () =>
            ctx.slots.register(
              { name: 'sidebar.panellist', id: PANEL_ID, order: 89, label: () => '技能' },
              SkillsIcon,
            ),
          )

          ctx.slots.inject('main', () =>
            ctx.slots.register({ name: 'main', key: PANEL_ID }, MainView),
          )
        }

        return {
          inject: ['slots'],
          apply,
          __schSkills: { PANEL_ID, MainView, SkillsIcon, createApp, createHttpApi },
        }
      },
    })
  }
})()
