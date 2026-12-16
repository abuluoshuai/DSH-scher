# sch-skills · 技能管理

管理 DSH 技能的独立子插件：一个页面看完自己的技能，选择安装 / 更新 / 删除；也可以添加自己的 skill.md 或 GitHub 链接。内置目录来自本仓库的 [`catalog.json`](catalog.json)。

- 独立仓库：https://github.com/abuluoshuai/sch-skills
- DSH-Scher 子插件：`plugins/sch-skills/`（默认开启）
- 支持 DSH：`0.3.0-rc.3`（`engines.dsh: >=0.3.0-rc.1 <0.4.0`）

## 功能

- **技能页面**（左上角「技能」）：卡片展示技能名称、简介、GitHub 链接；分「已安装 / 可安装」。
- **内置目录**：从本仓库 `main` 分支的 `catalog.json` 拉取（raw GitHub，带本地缓存与离线回退）。当前自带：`sch-skills-guide`、`ela-widget-tools`、`liquidglass`、`ppt-master`。
- 每次打开「技能」页面会尝试重新拉取目录（失败时使用缓存并提示），也可点「刷新」强制更新。
- **添加 GitHub 链接**：粘贴 GitHub 仓库 / `tree/<ref>/<path>` / `blob/.../SKILL.md` 链接，解析 SKILL.md 元数据后加入「我的」目录，再一键安装；带资源文件的 skill 会整目录安装。
- **大型技能**：内置目录条目可声明 `large: true`（如 `ppt-master`，约 39 MB / 1.3 万文件）；安装/更新自动使用扩展上限。普通链接与自定义条目仍使用严格默认限制。
- **直接添加 skill.md**：粘贴或选择本地 `SKILL.md` 文件，校验 frontmatter 后安装。
- **安装 / 更新 / 删除**：
  - 安装到 `$DSH_HOME/skills/<name>/`（DSH 用户技能目录，全工作区可用）；
  - GitHub 来源记录来源与内容摘要，可检测更新；
  - 本地改过的技能更新前会要求确认；覆盖 / 更新 / 删除前自动备份到 `$DSH_HOME/sch-skills/backups/`。
- **与 DSH 自带 skill 插件配合**：使用 DSH 的 `skill`、`skill-filesystem`、`tool-skill`、`ui-skill`；`standard`（默认）、`cordis`、`ptc` 会话中生效，`chat`/`minimal` 不加载 skill。
- **优先级提示**：同名项目技能（`.dsh/skills`）与 DSH 内置/自定义技能（`computer-use`、`dsh-doc`、`dsh-upgrade-plugin` 等）会优先于用户目录技能；页面会提示，不会静默覆盖未托管技能。

## 内置目录 `catalog.json`

```json
{
  "version": 1,
  "skills": [
    {
      "id": "my-skill",
      "name": "显示名称",
      "description": "一句话简介",
      "github": "https://github.com/owner/repo/tree/main/path/to/skill",
      "homepage": "https://github.com/owner/repo",
      "large": false,
      "tags": ["optional"]
    }
  ]
}
```

- `github` 支持：仓库根（仓库仅一个 SKILL.md 时）、`/tree/<ref>/<subdir>`、`/blob/<ref>/<subdir>/SKILL.md`、raw GitHub 文件链接。
- 仓库含多个 skill 时必须带子目录，或指向具体的 `SKILL.md`。
- `homepage`（可选）：原项目 GitHub 链接；卡片会在安装来源链接之外显示「原项目 GitHub」。
- `large`（可选，仅可信内置条目）：使用扩展上限（20,000 文件、单文件 8 MB、总计 96 MB、下载 96 MB、解压流 160 MB）；默认仍为 200 文件、单 2 MB、总计 8 MB、下载 32 MB、解压流 64 MB。
- 内置目录读取 `https://raw.githubusercontent.com/abuluoshuai/sch-skills/main/catalog.json`；`config.catalogUrl` 可覆盖。仓库当前预置使用指南示例（`examples/sch-skills-guide`）与三个新技能；把自己喜欢的 skill 链接继续写进 `catalog.json`，所有用户即可看到。
- 当前三个新自带技能：
  - `ela-widget-tools`：上游 [Liniyous/ElaWidgetTools](https://github.com/Liniyous/ElaWidgetTools) 是 Qt Widgets Fluent 组件库，没有 SKILL.md；本仓库 `skills/ela-widget-tools/SKILL.md` 提供选型、CMake 集成与排错指引。
  - `liquidglass`：上游 [dilmurod3037729-max/liquidglass](https://github.com/dilmurod3037729-max/liquidglass) 是 Web/Qt/Windows 液态玻璃图形库，没有 SKILL.md；本仓库 `skills/liquidglass/SKILL.md` 提供平台选择与集成指引。
  - `ppt-master`：直接安装上游 [hugohe3/ppt-master](https://github.com/hugohe3/ppt-master) 的 `skills/ppt-master`（v7.2.0，大型，`large: true`）。
- 用户自己添加的 GitHub 链接保存在本机 `$DSH_HOME/sch-skills/state.json` 的 `customCatalog`，不会写回仓库。

## 安装

### 作为 DSH-Scher 子插件

包含在 [DSH-Scher](https://github.com/abuluoshuai/DSH-Scher) 中（模块 `sch-skills`，默认开启）。安装 Scher 后，左上角出现「技能」。

### 单独安装

在 DSH 的 Plugins 页用本地目录或 GitHub 地址安装本仓库；`cordis.patch.yml` 已含 `sch-skills` 行。也可在 `DSH-Scher` 的配置里覆盖 `catalogUrl`。

## 数据与安全

- 技能根目录：`$DSH_HOME/skills`（只写这里，不碰项目技能目录、不碰 DSH 自己安装的技能）。
- 管理状态 / 缓存 / 备份：`$DSH_HOME/sch-skills/`。
- GitHub 下载：仅 `github.com` / `raw.githubusercontent.com`；通过 codeload 下载 tar.gz，安全读取归档（拒绝路径穿越、绝对路径、符号/硬链接、重复条目；单次 ≤200 文件、单文件 ≤2MB、总计 ≤8MB），先写入临时目录再原子替换。
- 只删除由本页发起操作的技能，删除前备份；托管技能更新会检查本地修改，默认要求确认后才强制覆盖。
- 无 GitHub 令牌、不调用 git 命令；公开仓库可直接安装，私有仓库暂不支持。

## Host API

前缀 `/api/sch-skills`（同源 / 回环 / Connection 围栏，`{ ok, value | error }`）：

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/overview?refresh=1` | 已安装技能 + 内置/自定义目录 + 提示 |
| POST | `/catalog` `{github}` | 解析 GitHub 链接并加入「我的」目录 |
| DELETE | `/catalog/:id` | 移除「我的」目录项（内置项不可删） |
| POST | `/install` `{kind:"github"\|"skillmd", github?, content?, overwrite?}` | 安装（冲突时 409，确认后带 `overwrite:true`） |
| POST | `/update` `{name, force?}` | 更新 GitHub 来源技能（本地修改需 `force`） |
| POST | `/delete` `{name}` | 备份后删除 |

## 使用说明

1. 安装 / 更新后如当前会话未显示新技能：新开一个会话，或刷新页面；`/` 菜单可能有缓存。
2. 用 `standard`（默认）或 `cordis` / `ptc` 会话，skill 才能被 DSH 调用；`chat` / `minimal` 不加载 skill。
3. 若你在项目 `.dsh/skills` 里已有同名技能，或与 `computer-use` / `dsh-doc` / `dsh-upgrade-plugin` 同名，优先的是它们——页面会标出警告。
4. 删除/覆盖前会备份到 `$DSH_HOME/sch-skills/backups/`，可从那里手动找回。

## 开发与测试

```sh
pnpm install
node --test "tests/*.test.mjs"
```

结构：

```
lib/index.js      Host 入口
lib/manager.js    技能目录/安装/更新/删除管理
lib/github.js     GitHub URL 解析 + 安全 tar 下载
lib/routes.js     /api/sch-skills 路由
client.js         Client 单文件（主面板「技能」+ 注册）
catalog.json      内置技能目录
skills/           本仓库自带的技能（ela-widget-tools / liquidglass 使用指引）
examples/         随目录发布的示例 skill（sch-skills-guide）
tests/            Node 内置测试
docs/IMPLEMENTATION.md  实现契约
```

## 许可

MIT
