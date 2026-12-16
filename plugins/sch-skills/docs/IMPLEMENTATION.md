# sch-skills · implementation contract

Subplugin for DSH-Scher (and standalone package) that manages the user's DSH skills.
Target DSH: 0.3.0-rc.3 (engines.dsh `>=0.3.0-rc.1 <0.4.0`).

## Facts (DSH 0.3.0-rc.3)

- User skills root: `$DSH_HOME/skills` (DSH source `user-dsh`, precedence rank 400).
  DSH also discovers project `.dsh/skills` (rank 100), `.agents/skills` (200), runtime skills (250,
  e.g. CUA `computer-use`), custom skill dirs (300, e.g. `dsh-doc`, `dsh-upgrade-plugin`),
  user-agents `~/.agents/skills` (500), bundled skills (600). Lower rank wins; project/user layers can win.
- Skill layout: `<root>/<name>/SKILL.md` (or `<root>/<name>.md`). `SKILL.md` frontmatter requires
  kebab-case `name` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`) and `description`; optional `whenToUse`,
  `metadata`, `disable-model-invocation`, `user-invocable`. Invalid frontmatter is silently skipped by DSH.
- DSH already has skill plumbing active: `include:skill`, `include:ui-skill`, `include:cua-windows`,
  `include:skill-office`, `include:upstream-skills`; `skill-filesystem` + `tool-skill` live in the
  session presets (`standard` default, `cordis`, `ptc`). `chat`/`minimal` have no skill rows.
  Do not toggle/bundle those rows; just check `ctx.get('skills')` and show guidance.
- Writing `$DSH_HOME/skills/<name>/SKILL.md` is picked up by skill-filesystem's watcher without a
  restart; the `/` menu cache may need a new session / refresh.
- Priority caveat: a user-installed skill is rank 400. Same-name project skills (100/200), runtime
  `computer-use` (250), custom `dsh-doc`/`dsh-upgrade-plugin` (300) win. Warn for reserved names and
  explain in UI; never silently overwrite unmanaged existing skills.

## Repository layout (`E:\DSH\插件开发\sch-skills`)

```
package.json          name sch-skills, 0.1.0, deps: tar, yaml, dsh manifest
cordis.patch.yml      standalone Loader row id sch-skills
lib/index.js          Host entry (name/VERSION/apply)
lib/manager.js        skill catalog + install/update/delete manager
lib/routes.js         /api/sch-skills HTTP routes + same-origin/loopback guard
lib/github.js         GitHub URL parsing + safe tarball download/extract (optional split)
client.js             Client: main panel "技能", React mount wrapper, DSH registration
catalog.json          curated built-in catalog read from this repo (format below)
README.md / CHANGELOG.md / LICENSE
tests/*.test.mjs      Node built-in tests (manager + routes + github fixtures)
docs/IMPLEMENTATION.md
```

## Catalog format (`catalog.json` in this repo; served via raw GitHub)

```json
{
  "version": 1,
  "skills": [
    {
      "id": "my-skill",
      "name": "显示名",
      "description": "一句话简介",
      "github": "https://github.com/owner/repo/tree/main/path/to/skill",
      "homepage": "https://github.com/owner/repo",
      "large": false,
      "tags": ["optional"]
    }
  ]
}
```

- `github` supports repo root, `/tree/<ref>/<path>`, `/blob/<ref>/<path>/SKILL.md`, and raw GitHub links.
- If a repo has exactly one `SKILL.md`, a repo link is enough; multiple skills require a subpath.
- `homepage` (optional) is the original project URL shown next to the install source.
- `large` (optional, trusted built-in entries only) enables extended archive limits:
  20,000 files / 8 MB per file / 96 MB total / 96 MB download / 160 MB tar stream.
  Defaults remain 200 files / 2 MB per file / 8 MB total / 32 MB download / 64 MB tar stream.
  `POST /install` accepts `{ large: true }` and install/update preserve the flag in state.
- Plugin fetches `https://raw.githubusercontent.com/abuluoshuai/sch-skills/main/catalog.json`
  (config `catalogUrl` overrides), caches it under `$DSH_HOME/sch-skills/catalog-cache.json`, and
  falls back to the cached/empty catalog with a non-fatal `catalog.error` when offline.
- Built-in entries: `sch-skills-guide` (`examples/`), `ela-widget-tools` and `liquidglass`
  (wrapper skills in `skills/` because upstream repos are Qt/C++ libraries, with `homepage` pointing
  at the original repos), and `ppt-master` (direct upstream `skills/ppt-master`, `large: true`).
  Further curated links are added to `catalog.json`. README documents the format.

## Managed state (`$DSH_HOME/sch-skills/`)

- `state.json`: `{ version: 1, installed: { [name]: { name, source: "github"|"skillmd", github?, ref?, path?, digest, installedAt, updatedAt } }, customCatalog: [ { id, name, description, github, tags?, createdAt } ] }`
- `catalog-cache.json`: last fetched built-in catalog + `fetchedAt`.
- `backups/<name>-<timestamp>/`: copy of an existing skill before overwrite/update/delete.
- `tmp/`: download/staging (clean up).

Never write managed state or backups into `$DSH_HOME/skills`.

## Host manager API (`lib/manager.js`)

`createSchSkills({ home?, skillsDir?, stateDir?, catalogUrl?, fetchImpl?, clock? })` returns async:

- `overview({ refresh }?)` → `{ skillsDir, catalog: { builtin, custom, error?, fetchedAt? }, installed, repoUrl, warnings, skillService? }`
  - `installed`: every skill found under user root (dirs + top-level `.md`), each:
    `{ name, description?, github?, source: "github"|"skillmd"|"local", managed, digest, installedAt?, updatedAt?, title?, warnings? }`.
  - `catalog.builtin/custom`: `[{ id, name, description, github, tags?, installed: boolean, warnings? }]`.
  - `warnings` + per-entry warnings for reserved names (`computer-use`, `dsh-doc`, `dsh-upgrade-plugin`)
    and project-priority note; UI displays them.
- `addCatalog({ github })` → inspect GitHub; validates SKILL.md frontmatter and extracts name/description;
  appends/updates custom catalog entry; returns entry. Errors 400/409/502 with stable codes.
- `removeCatalog(id)` → only custom entries; returns `{id}`.
- `install({ kind: "github"|"skillmd", github?, content?, overwrite? })` → returns installed entry.
  - Existing target (managed or unmanaged) → throw 409 `exists` with `{ name, managed }` unless `overwrite:true`.
  - Backup existing target before overwrite. Atomic staging + rename. Digest files.
  - GitHub: safe tar.gz download from codeload (no shell, no git), extract only regular files under
    the skill directory; reject traversal/absolute/duplicate/symlink/hardlink, cap files ≤ 200,
    each ≤ 2MB, total ≤ 8MB. Copy resources alongside SKILL.md. Record source/github/ref/path/digest.
  - skillmd: body `{ content }` full SKILL.md; validate frontmatter; write `<name>/SKILL.md`.
- `update({ name, force? })` → only managed GitHub source; download again; if current installed digest
  differs from state.digest and !force → 409 `local-modified`; backup + replace + state update;
  returns `{ name, changed: boolean, entry }`.
- `remove({ name })` → backup existing dir/md into backups, remove from skills root, delete state entry;
  works for unmanaged too (with backup); returns `{ name, backup }`.
- All names validated; never follow paths outside the skill root. Errors use
  `SchSkillsError(code, message, status)`.

## HTTP API (`lib/routes.js`, prefix `/api/sch-skills`)

Same-origin / direct-loopback guard copied from dsh-tips (`ctx.webServer.register`, `kind:'prefix'`,
optional Connection fence, 403 otherwise; JSON body limit 2MB). Envelope `{ ok: true, value }` /
`{ ok: false, error: { code, message } }`.

- `GET  /overview?refresh=1`
- `POST /catalog` `{ github }`
- `DELETE /catalog/:id`
- `POST /install` `{ kind, github?, content?, overwrite? }`
- `POST /update` `{ name, force? }`
- `POST /delete` `{ name }` (POST so bodies are uniform)

## Host entry (`lib/index.js`)

- `export const name = 'sch-skills'`, `VERSION = '0.1.0'`, `apply(ctx, config)`; create manager
  (config: `{ home?, skillsDir?, stateDir?, catalogUrl? }`), inject `webServer` like dsh-tips.
- Optional read-only check of `ctx.get('skills')` for overview? Keep manager independent; routes can
  pass `skillService: Boolean(...)` to overview or include in UI static note. Simpler: overview route
  merges `skillService` from `ctx.get('skills')` (if available). Client shows note if missing.

## Client (`client.js`)

Single file; plain DOM UI + React mount wrapper (mirror `plugins/dsh-tips/client.js`). No build.

- Register:
  - `sidebar.panellist`: `{ name:'sidebar.panellist', id:'sch-skills', order:89, label:()=>'技能' }`, icon.
  - `main`: `{ name:'main', key:'sch-skills' }`.
  - Return `inject: ['slots']`. No better-sidebar tab required.
- Page header: "技能" + counts + buttons: 刷新, ＋ 添加 skill.md, ＋ 添加 GitHub 链接.
- Priority/behavior notice: installed to `$DSH_HOME/skills`; project `.dsh/skills` and built-ins
  `computer-use` / `dsh-doc` / `dsh-upgrade-plugin` outrank same-name user skills; skills work with
  standard/creator/PTC presets (chat/minimal don't load skills); new session/refresh `/` menu.
- Sections:
  - 已安装: cards with name, description, GitHub link (if any), badges (GitHub / skill.md / 本地),
    ［更新］(only managed GitHub) and ［删除］(confirm modal). Unmanaged local cards show "本地".
  - 可安装: built-in + custom catalog cards not installed; name, description, GitHub link, badges
    (内置 / 我的), ［安装］. Reserved-name warning on card. Empty state explains how to add entries to
    `catalog.json` in sch-skills repo, and that custom links/skill.md can be added right here.
- Add GitHub modal: URL input, examples; POST /catalog; on success refresh (entry appears in 可安装).
- Add skill.md modal: textarea + file input (.md); POST /install `{kind:'skillmd', content}`;
  on 409 `exists` show overwrite confirm and retry with `overwrite:true`.
- Delete / overwrite / local-modified confirm via custom modal; never native `confirm()`.
- Errors via inline banner; busy states; refresh button; built-in link to repo.
- Mount/unmount cleanly; fetch relative `api/sch-skills/...` with credentials same-origin.
- Keep CSS scoped under `.sch-skills-root`; dark DSH look, cards/badges/buttons/modals; responsive.

## Tests

- Manager: parse frontmatter/name validation; skillmd install/list/delete; conflict + overwrite backup;
  GitHub install/update from a local tar.gz fixture via injected fetch; local-modified protection;
  delete backup; catalog fetch/cache/fallback; custom catalog add/remove; reserved-name warning;
  path traversal/symlink/oversize rejection.
- Routes: CRUD envelopes/statuses + cross-site refusal (mock webServer/request/response like
  dsh-tips tests).
- Run `node --test "tests/*.test.mjs"` after `pnpm install`.

## Out of scope (v0.1)

- No project-directory install target (user root only; warning + docs).
- No auth tokens for private GitHub repos; public GitHub only; no git CLI.
- No visual design mockup folder required; default DSH dark theme.
