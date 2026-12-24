<div align="center">
  <img src="icon/scher.png" alt="Scher" width="120" height="120" />
</div>

<h1 align="center">DSH-scher</h1>

<p align="center"><i>个人插件合集 · 个人常用 DSH 插件整合包</i></p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="license" />
<img src="https://img.shields.io/badge/version-0.9.75-informational.svg" alt="version" />
  <img src="https://img.shields.io/badge/DSH-0.2.2--rc.1%2B-4d6bfe" alt="DSH" />
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/changelog-view-informational.svg" alt="changelog" /></a>
</p>

# 这是什么

把 15 个日常插件收进同一个项目、同一个 bundle：在 DeepSeek Harness 里安装一次，Plugins 页只多出一个 **Scher** 条目，它下面挂着 15 个插件行，行为与分别安装这些插件时一致；从 GitHub 自主安装时按 [modules.json](modules.json) 逐个询问用户要哪些模块。

**所有插件代码都是直接落盘的**——`plugins/` 里放的就是整合前正在运行的那一份（含本地定制），
不通过 git clone / submodule 跟随上游。原因很简单：其中若干包（`dsh-ws-recency`、
`dsh-remote`、`dsh-comfyui-workspace` 等）已经按个人习惯改过，和上游发布版不再是同一份代码，
用仓库地址安装只会覆盖掉这些改动。需要换版本时，直接把新代码整包替换 `plugins/<name>/` 即可。
本仓库自研或二次修改的部分（任务栏闪烁、系统监控、ComfyUI 工作台、便笺、技能管理）也按同样方式放在 `plugins/` 里。

整合的做法不是把代码揉成一个大文件，而是**把插件放进同一个可安装项目**：

- `plugins/` 下每个插件都是完整、独立的包，原来的 `package.json`、`exports`、
  `dsh.client`、`locale`、`icon` 原样保留；
- 根目录的 `cordis.patch.yml` 用相对路径行（`./plugins/<包名>/<入口>.js`）把 15 个 Host 行
  插进 Loader；
- Client 半边按「最近的 `package.json`」认定身份，所以每个插件继续用**自己原来的包名**
  注册客户端模块——槽位、locale、图标、`/plugins/<包名>/…` 资源路由都与单独安装时一样；
- 行 id 也与各插件单独发布时一致，profile 的 `cordis.patch.yml` 仍可按 id 覆盖配置。

# 包含的插件

以下版本就是整合前**正在运行的那一份**（含本地修改），不是上游最新版的重装。

| 插件 | 版本 | 上游 / 来源 | 在 Scher 里做的事 |
| --- | --- | --- | --- |
| `dsh-ws-recency` | 0.27.6 | [chyxhtc/dsh-ws-recency](https://github.com/chyxhtc/dsh-ws-recency) | 侧栏工作区按最近活跃排序；**本地定制**：拖动或表头图钉把整个工作区固定顶部，去掉颜色标记与「全局置顶」区；保留过期历史折叠、归档与回收站、Token 统计、移动工作区、交接到新会话、会话内容搜索；新增「历史」Tab：直接读会话日志列出全部真人提问（过滤系统注入），进入时停在最近提问，点击气泡跳回原消息；搜索页打开时自动聚焦输入框；当前选中会话与未读会话永不折叠 |
| `dsh-color-style` | 0.8.7 | [abuluoshuai/dsh-color-style](https://github.com/abuluoshuai/DSH-color-style) | 十种 Markdown 阅读配色：整窗背景、正文排版、左上角主题色；对话中历史用户消息气泡的文字颜色与背景色可单独自定义；**左侧工作区名称与顶部当前会话标题跟随方案 H1 标题色**（换方案自动换色，任一作用域开关下均生效）；**Host 半边**在会话完成一轮、或需要你审批/回答提问而窗口不在前台时闪烁 Windows 任务栏图标（可单独关）；**本地修复**：异常会话打开后不再残留红色，历史错误重挂载不会重复标红；会话状态配色发布为 `--dcs-status-*` CSS 变量，供待办等面板联动；当前会话行加 1px 左上角主题色边框；**适配新版 DSH 的 markdown 类名（无尾下划线）**，恢复标题/链接/引用/行内代码等配色 |
| `dsh-glass-theme` | 0.1.13 | 自研（本仓库） | **整窗一整块平滑毛玻璃（性能版）**：整个 DSH 窗口共用一层**静态**材质（底色、柔光高光与亮边；不做整窗实时 backdrop 模糊），背景色场由所选**玻璃配色**驱动（内置 6 套 + 自定义多套）；侧栏/顶栏/输入区/卡片只用极细 hairline 分隔；悬浮提示与会话悬浮卡片为高浓度静态玻璃；行内 code 半透明 tint；便笺墙毛玻璃卡；**底部 A/B/C 可选（默认 A 内容渐隐）**：A 的 viewArea mask 位置由 **CSS scroll-driven 动画**跟随（按 viewArea 与视口高度差计算结束百分比，滚到底部时渐隐带仍贴合输入框，不再把最后几行藏掉），**滚动时零测量/零样式写入**，停下 140ms 后才测一次安全 gap；**流式输出期间用 MutationObserver/ResizeObserver 合并内容变更，不再反复「收窄→全量扫描→恢复」循环，按钮扫描只在整个内容停止变化后执行一次**；向下滚动先把渐隐带收窄到 8px，按钮永不进带；主题关闭即停监听与 observer 并清掉 mask；**底部面板去除重复原生 title 悬浮标签**；**右侧栏与底部工作台全面毛玻璃化**：右侧栏/底栏内的背景 token 作用域化为半透明玻璃（欢迎页卡片、待办面板、便笺、文件、任务管理、终端等跟随），**终端 xterm 内联黑底与重复 viewport 黑层透明化，侧边/底部终端用 36% 轻玻璃 tint 真实透出极光**，tabBar/Shell 工具条/按钮/输入框、活动 tab 单独染色；顶部标题栏毛玻璃可选；可调玻璃浓度 24–85% 与局部模糊 6–40px；设置 → 毛玻璃主题 |
| `dsh-better-sidebar` | 0.35.1 | [omdsh-dev/DSH-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar) | 右侧栏：文件树、编辑器、变更、任务、侧边对话，每个会话独立。**本地定制**：底部终端 Shell 选择器（含 remote ssh）与分屏到右侧双列；已合并上游 0.35.1，适配 DSH 0.3 的 foldSurface 迁移与 engines.dsh；源码与构建配置见「源码与构建产物」 |
| `dsh-remote` | 1.6.15 | [flymysql/dsh-remote](https://github.com/flymysql/dsh-remote) | SSH 远程工作区、远程终端、远程文件浏览与搜索；**本地同步到上游 1.6.7**（入口重组为 boot → main，新增本地工作区 / 连接摘要模块），并保留注册进右侧栏、**本地 X11 转发（仅 `remote ssh` 终端；默认开启 `-X`，可在机器设置取消，支持 -Y、DISPLAY 与 WSLg 自动发现）**、macOS 主机支持、远程文件树 VS Code 风格图标；**本地 UI 定制**：远程目录选择器改为服务器列表 + 可展开目录树（上一级 / 主目录 / 刷新），本机按钮为「浏览文件夹」；**本地新增** `dshRemote.exec({cwd, command, timeoutMs})`，供 system-monitor 复用远程 SSH 池采集远程主机指标；远程工作区选择器为 SSH 主机 chips + 目录树，并接管新版 DSH 的目录流座位；**本地新增**「统计文件夹大小」：资源管理器工具栏一键递归统计（POSIX `du` / 远程 Windows 一次 PowerShell 枚举 / 本地宿主遍历），一次返回整棵树、每行常显大小 |
| `dsh-offwork-countdown` | 0.2.6 | [ZydFirst/dsh-offwork-countdown](https://github.com/ZydFirst/dsh-offwork-countdown) | 输入框下方的下班倒计时胶囊，到点转为加班计时；**本地定制**：设置存 Host 侧不再被重启重置，到点先闪任务栏、回到前台再放烟花；支持 9 种样式（经典爆裂/心形/五角星/圆环/双环/柳枝/螺旋/笑脸/随机混合）与范围/密度/时长，设置里可预览 |
| `dsh-system-monitor` | 0.2.1 | 自研（本仓库） | dock 里的 CPU／内存／显卡／显存进度条；支持 Windows/Linux/macOS 与 NVIDIA/AMD/Apple M 系列；当前会话绑定 dsh-remote 远程工作区时，通过 `dshRemote.exec` 在远程 Linux/macOS 主机上采集，展示远程机器的指标 |
| `dsh-global-todo` | 0.24.4 | [LUgABeEEE/dsh-global-todo](https://github.com/LUgABeEEE/dsh-global-todo) | 跨会话全局待办：Agent 报「完成」只进待确认，人点头才算数；支持步骤计划、文档与地址、多机同步；**本地改动**：注册进 better-sidebar 的 tab，「交给」默认当前会话，添加待办不绑定工作区/会话；待办状态底色跟随 color-style 会话状态配色（进行中为流光带），整行右键弹出同一菜单；**树形子事项**：子事项是带 `parentId` 的完整待办，父状态自动派生，折叠按钮显示递归完成进度环；支持添加子事项、自动拆分子任务、设置为完成；子事项派发强制落在顶层父待办绑定的会话（未绑定时用当前会话并绑定）；截止时间使用自定义日期+有限时/分列表，不循环滚动；子事项可标「∥ 可并行」，执行时按并行组推进；拆分期间快速刷新/自动展开并锁定完成按钮；右键可解绑整棵树会话 |
| `dsh-tips` | 0.2.3 | 自研（[abuluoshuai/DSH-Tips](https://github.com/abuluoshuai/DSH-Tips)） | 便笺：贴在 DSH 里的便签墙——平时只显示标题的小卡，点开看 Markdown 详情；新建/编辑/删除、六种背景色；Markdown 表格（含 `1|2|3` + `-|-|-` 无外侧竖线写法，带网格线，HMR 后样式自动刷新）；左上角「便笺」主面板、better-sidebar 右侧栏与底栏 `+` 菜单三处入口共用一份数据；数据存 `$DSH_HOME/dsh-tips/notes.json`；升级/重装不丢已有便笺（首次写入备份 `notes.json.bak`，旧数据与未知背景色兼容）；**0.2.0 新增桌面置顶磨砂玻璃便笺**（卡片/详情「钉到桌面」、默认 340×140 只标题小卡、底部 `标题 ⇄ 全文` 开关、点击展开全文、可拖动/缩放、置顶 pin、30–95% 透明度与桌面内编辑）；**默认开启** |
| `sch-skills` | 0.2.1 | 自研（[abuluoshuai/sch-skills](https://github.com/abuluoshuai/sch-skills)） | 技能管理：卡片查看已安装 / 可安装技能（名称、简介、GitHub 链接），安装 / 更新 / 删除；内置目录来自仓库 `catalog.json`（使用指南 + ElaWidgetTools / liquidglass / PPT Master 大型技能），支持添加自己的 GitHub 链接或直接粘贴 `skill.md`；装到 `$DSH_HOME/skills`，由 DSH 自带 skill 插件加载调用；覆盖/更新/删除前备份；**默认开启** |
| `dsh-pet` | 0.4.14 | [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) | 桌面宠物「大肥鱼」：一百余段透明动画、多开、拖拽甩抛、屏幕漫游、会话工作状态联动、余额/待办/天气/通知/语音；浏览器 overlay、Electron 透明置顶窗、独立模式。**默认启用**；默认只显示桌面透明窗（`display: desktop`），并锁定在宠物当前所在屏幕（`confineToScreen: true`）。右键菜单新增「监工」：暂停工作状态气泡，优先播报所有过期项，并始终播报最近到期日当天的全部未完成待办；没有截止时间的条目不参与，开启立即输出第一轮（网页 overlay 与桌面透明窗都支持）。源码集成自上游 [`dsh-pet/dsh-pet`](https://github.com/PC2005-cloud/dsh-pet/tree/main/dsh-pet)；**以 Scher 普通插件行挂载**（移除上游 bundle 元数据，避免在插件页显示成独立 bundle）；代码 MIT，素材 CC BY-NC-SA 4.0（禁止商用），公开二创/整合须保留原作者项目地址 |
| `@xmanrui/dsh-im` | 5.14.2 | [xmanrui/dsh-im](https://github.com/xmanrui/dsh-im) | IM 机器人：微信／飞书／企业微信／钉钉／QQ／Telegram／WhatsApp／Slack／Discord／Matrix 接入 DSH |
| `dsh-feishu-notify` | 0.2.1 | 自研（本仓库） | 本机任意根会话完成一轮时，用 dsh-im 的飞书机器人推送会话名 + 用户输入 + 最终 markdown；**飞书卡片 2.0 markdown** 渲染标题/列表/表格，单组件最多 4 张表自动分块，旧客户端退回 lark_md |
| `dsh-terminal-keys` | 0.1.2 | 自研（本仓库） | 终端焦点快捷键保护：键盘焦点在 `.xterm` 内时，暂停 DSH Desktop 的原生快捷键拦截与菜单快捷键，让 `Ctrl+C`（SIGINT）、`Ctrl+R`、`Ctrl+W`、`Ctrl+Z` 等回到 shell；焦点离开终端即恢复。覆盖侧边栏、底部工作台、本机/远程/多平台远程终端 |
| `dsh-comfyui-workspace` | 0.7.1 | 自研（本仓库） | ComfyUI 简易工作台：导入工作流、卡片式调参、跑图/跑视频、归档每次参数与种子 |

### 源码与构建产物

除作者自研的几个插件外，第三方子插件把**源码与构建产物一起**放在 `plugins/<name>/` 里，内网可以直接查看、修改和重新构建：

| 插件 | 源码位置 | 构建/说明 |
| --- | --- | --- |
| `dsh-better-sidebar` | `src/`、`tests/`、`scripts/`、`detail/`、`tsdown.config.ts`、`tsconfig*.json`、`pnpm-lock.yaml` | `cd plugins/dsh-better-sidebar && pnpm install && pnpm build`；`lib/` 为构建产物 |
| `@xmanrui/dsh-im` | `src/`、`plugin-src/`、`scripts/`、`docs/` | `node plugin-src/client/build.mjs` 与 `node plugin-src/host/build.mjs`；`lib/` 为构建产物 |
| `dsh-pet` | `src/`、`runtime/`、`scripts/` | 源码随包保留（上游要求保留署名与素材许可） |
| `dsh-global-todo` | `lib/*.js`（按模块组织的 plain JS 源码）、`tools/`、`docs/` | 当前 0.24.x 本地定制直接维护在 `lib/`，`lib/client.js` 为前端入口 |
| `dsh-remote` | `lib/*.js`（按模块组织的 plain JS 源码） | 当前 1.6.15 本地定制直接维护在 `lib/` |
| `dsh-ws-recency` | `client.js`、`index.js`、`tests/`、`tools/` | plain JS 源码 |
| `dsh-offwork-countdown` | `client.js`、`index.js`、`assets/`、`scripts/` | plain JS 源码 |

作者自研插件（`dsh-color-style`、`dsh-glass-theme`、`dsh-comfyui-workspace`、`dsh-feishu-notify`、`dsh-system-monitor`、`dsh-terminal-keys`、`dsh-tips`、`sch-skills`）仍按原方式维护，不在上述第三方源码清单内。`dsh-tips` 随包保留 `lib/`、`client.js`、`tests/`、`runtime/electron-helper/`、`docs/`、`design/`（设计规格、界面示意图与可交互原型），可在 `plugins/dsh-tips/` 内直接 `node --check` 与 `node --test "tests/*.test.mjs"`。

> 第三方子插件不要带会忽略运行产物的嵌套 `.gitignore`（例如 `dsh-better-sidebar` 上游 `.gitignore` 会忽略 `lib/`）。GitHub/pnpm 打包会按这些规则排除文件，导致安装后的插件缺少 `lib/index.js`；运行产物必须随仓库提交。

### dsh-pet 署名与素材授权

`dsh-pet` 由 **PC2005-cloud** 开发，源码集成自
[`PC2005-cloud/dsh-pet`](https://github.com/PC2005-cloud/dsh-pet/tree/main/dsh-pet)。
按原作者要求，任何公开渠道的二创、改版、换皮或整合都必须保留：

<https://github.com/PC2005-cloud/dsh-pet>

- 代码：MIT；
- 动画 / 图片 / 源视频素材：仅限非商业使用；
- 角色素材：CC BY-NC-SA 4.0（署名 · 非商业 · 相同方式共享）；
- 宠物形象「大肥鱼」非 DeepSeek 官方形象；原型「溟月」出自 B 站
  [@上善无形](https://space.bilibili.com/4456176)，DeepSeek 版设计出自
  [@ZipZipPipe](https://space.bilibili.com/4168597)。

完整说明见 [`plugins/dsh-pet/ATTRIBUTION.md`](plugins/dsh-pet/ATTRIBUTION.md) 与
上游 [`LICENSE`](https://github.com/PC2005-cloud/dsh-pet/blob/main/LICENSE)。

# 安装

## 从 GitHub 安装（其他机器）

1. 打开 **Plugins** 页 → **Add plugin**，填入本仓库地址
   `https://github.com/abuluoshuai/DSH-Scher`；或者让 Agent 用 `plugin_manager` 的
   `install_bundle`，`target` 填 `git+https://github.com/abuluoshuai/DSH-Scher.git`。
2. 安装依赖时，pnpm 会拦截依赖的构建脚本。从 GitHub 安装实测，pending builds 会列出
   `cpu-features`、`ssh2`（带版本号，例如 `cpu-features@0.0.10`、`ssh2@1.17.0`）：
   **允许构建**后继续/重试即可。`ssh2` 的原生加密绑定是可选的，crypto 绑定构建失败会回退
   纯 JS，不影响使用；用 Agent 安装时，待用户确认后把工具返回的 `pendingBuilds` **原样**
   作为 `approvedBuilds` 重试。
3. 安装完成后 Plugins 页出现 **Scher**，展开可见 15 个插件行。直接安装会启用全部 15 行；
   建议关闭不用/未配置的 `xmanrui-dsh-im`、`feishu-notify`、`comfyui-workspace`
   （或让 Agent 按 [INSTALL.md](INSTALL.md) 逐模块选择，默认即这三项关闭）。
4. 若页面没有出现新行、或提示旧模块路径（`Cannot find package ...`），完全退出并重新打开
   DSH。验证：Plugins 页有 Scher；左上角出现「便笺」；`GET /api/dsh-tips/notes` 可用。
5. 如果之前分别装过这些插件，请把原来那些组合包**停用**，避免同一个插件挂两份
   （客户端模块 id 会撞车）；装过独立 `dsh-tips` 的也请先停用它。

> 实测记录（0.9.46）：在干净的 DSH web profile 里只从 GitHub 安装本仓库，批准
> `cpu-features`/`ssh2` 构建后安装成功；启动后 Scher 的 15 行加载，便笺、表格与现有数据
> 正常。0.9.47 起新增安装自检脚本与本文档更新，功能未变。

**让 Agent 从 GitHub 代装时的进度播报**：Agent 会先发一条带进度条的「开始安装」消息（说明拉依赖约需
1–3 分钟、期间可能无新输出），依赖装好后每启用一个模块就发一条「✅ 某模块已安装并启用」，最后再发
完成消息；这不是安装完才补发的总结。协议与命令见 [INSTALL.md](INSTALL.md) 第 0、3 节和
[`scripts/install-progress.mjs`](scripts/install-progress.mjs)。直接在最左边 Plugins 页点 Add plugin
则由 DSH 自己的安装界面显示进度。Agent 没有本地 checkout 时只需把该脚本下载到临时目录
（本地没有 `modules.json` 时使用内置模块快照），详见 [INSTALL.md](INSTALL.md) 第 0 节。

## 从本地目录安装（开发/本机）

1. 打开 **Plugins** 页 → **Add plugin**，选择本目录 `DSH-scher`；
   或者让 Agent 用 `plugin_manager` `install_bundle` 指向本目录。
2. 安装完成后，Plugins 页出现 **Scher** 组合包，展开可见 15 个插件行。
3. 如果之前分别装过这些插件，请把原来那些组合包**停用**，避免同一个插件挂两份
   （客户端模块 id 会撞车）。

## 逐模块选择安装（推荐给 Agent）

> 这段是给「让 DSH 从 GitHub 自主安装本仓库」用的行为约定：**不要一次全装**。按下面的顺序
> 逐个询问用户，遇到相互依赖与外部前提必须重点提醒。更完整的逐模块问答话术见
> [INSTALL.md](INSTALL.md)。**安装期间必须播报进度**：用 `scripts/install-progress.mjs` 在开始、
> 依赖完成、每个模块启用后和完成时各发一条带进度条的消息，不能静默到最后才说话。

1. **先读模块目录并与用户确认选择**：[modules.json](modules.json)，或运行
   `node scripts/select-modules.mjs list`（`--json` 供 Agent 解析）。把模块清单**逐条**问
   用户「这个需要吗？」——一次只问一个，附一句话说明和体积。`im`、`feishu-notify`、
   `comfyui` 默认关闭，只有用户明确要才启用。
2. **重点提醒相互依赖与外部前提**（见下表）——这类提醒不能省，否则用户按默认装完才发现
   缺东西。
3. **开始进度**：`node scripts/install-progress.mjs begin --modules <选中 ids | defaults | none>`，
   把输出发到对话（含初始进度条、长耗时提示、将安装/未选择清单）。
4. **只落依赖、不挂载**：`plugin_manager` 的 `install_bundle`，`target` 指向本仓库（本地目录
   或 GitHub 地址），`enabled: false`。这样不会先把 15 个模块全挂上再拆。从 GitHub 安装若返回
   `pendingBuilds`（实测为 `cpu-features`、`ssh2`），先请用户确认构建，再带
   `approvedBuilds` 重试。依赖装好后执行 `node scripts/install-progress.mjs prepared` 并把输出
   发到对话。
5. **逐个启用并播报**：`set_bundle target="dsh-scher" enabled=true`，先关闭全部 15 行，再按
   `modules.json` 顺序对选中的模块逐个 `set_plugin ... enabled=true`；**每成功一个**，执行
   `node scripts/install-progress.mjs next --module <id>` 并立刻把输出发到对话。完整步骤与
   row 对照见 [INSTALL.md](INSTALL.md) 第 3 节。
6. **收尾**：全部启用后发 `install-progress.mjs finish` 的输出；汇报装了哪些、跳过了哪些、
   每个装上的模块有什么外部前提需要用户自己准备。

> 只想在装好之后改选择，可用 `node scripts/select-modules.mjs apply --modules …`（会一次写入
> profile 中由脚本维护的块）。批量切换没有逐模块播报，不用于 Agent 对话安装的默认流程。
> **更新已有安装时不要重跑模块选择器**，profile 里已有的选择会原样保留。

### 模块依赖与外部前提

| 模块 | 关系 | 说明 |
| --- | --- | --- |
| `remote` | 推荐同时装 `better-sidebar` | 远程资源管理器、远程文件与终端会注册进右侧栏；只装 remote 时用 DSH 原生侧栏 |
| `dsh-tips` | 推荐同时装 `better-sidebar` | 右侧栏与底栏的「便笺」标签依赖 better-sidebar 的标签注册服务；只装 dsh-tips 时左上角主面板仍可用，只是没有侧栏/底栏入口 |
| `system-monitor` | 推荐同时装 `remote` | 想监控**远程工作区所在主机**的资源，需要 remote 提供远程会话；只装本模块只看本机 |
| `color-style` | 仅 Windows 的能力 | 配色全平台可用；其中的任务栏闪烁只在 Windows、依赖系统 PowerShell，可在 `taskbarFlash.enabled` 单独关闭 |
| `glass-theme` | 推荐搭配 `color-style`（可选） | 只改整窗框架材质，不定义配色；与配色方案任意组合，单独开启时使用当前深浅主题 token |
| `im` | 外部前提 | 各平台自己的机器人凭据（token／应用 ID 与密钥／扫码）与网络；体积最大（约 22 MB 代码 + 40 MB 依赖） |
| `feishu-notify` | 依赖 `im` + 飞书机器人 | 复用 dsh-im 里已配置的飞书机器人；没有 IM 或没配机器人时跳过推送；多台个人电脑各自配置机器人即可 |
| `comfyui` | 外部前提 | 一个可访问的 ComfyUI 服务（默认 `http://127.0.0.1:8188`）；没有它面板能开、任务跑不了 |

## 模块选择（装好之后也能改）

`modules.json` 是模块目录，`scripts/select-modules.mjs` 把选择写进 profile 的
`cordis.patch.yml`（一段带标记的托管块，删除整块 = 全部启用）：

| 命令 | 作用 |
| --- | --- |
| `node scripts/select-modules.mjs list` | 列出模块、体积、相互依赖与外部前提（Agent 逐条询问时用它） |
| `node scripts/select-modules.mjs status` | 显示当前 profile 里哪些模块被关掉 |
| `node scripts/select-modules.mjs apply --modules a,b,c` | 启用选中的模块、关闭其余；`all` / `none` 也行 |
| `… apply … --dry-run --json` | 预览／机器可读输出；`--profile-dir` 可指定别的 profile |

## 安装自检

```sh
node scripts/verify-install.mjs
```

检查 15 个 Loader 行、15 个模块、各插件 package 入口是否存在且已纳入 git，嵌套 `.gitignore`
没有误忽略运行产物；每次 push 由 GitHub Actions 自动运行。发版前可运行 `npm run verify`
（另跑便笺测试 65 项 [默认 62 通过 + 3 个真实 Electron E2E 可选]、sch-skills 测试 47 项与安装进度助手测试 6 项）。

## 依赖


从 GitHub 安装或通过 DSH 插件管理器安装时，依赖会自动安装（实测约 144 个包），不需要预先
clone 或执行 `pnpm install`。只有把仓库 checkout 到本机做开发时，才需要在本目录执行
`pnpm install` 重建 `node_modules/`（会按 `pnpm-workspace.yaml` 把 `plugins/*` 的依赖装成
hoisted 布局）；本地 `pnpm install` 可能因构建脚本被拦截而退出 1，按提示运行
`pnpm approve-builds` 允许 `cpu-features`/`ssh2` 等可选原生构建即可，构建失败不影响核心功能
（`ssh2` 回退纯 JS）。

已落盘的第三方依赖（约 330 MB）：

- `dsh-remote`：`ssh2` 及其原生依赖、`iconv-lite`、`yaml`；
- `dsh-pet`：`@andresaya/edge-tts`、`@anthropic-ai/sdk`、`@electron/get`、`openai`、`zod`（素材约 66 MB，随插件目录分发）；
- `dsh-tips` 桌面便笺与 pet 共用 `@electron/get`、`@electron-internal/extract-zip` 和 `$DSH_HOME/electron` 的 Electron 45.5.0 缓存（缺失时按需下载；无图形环境不会启动）；
- `dsh-better-sidebar`：`ws`、`yaml`；
- `sch-skills`：`tar`、`yaml`（公开 GitHub 仓库归档安全解压 + SKILL.md frontmatter 解析）；
- `@xmanrui/dsh-im`：`sharp` + `@img/sharp-win32-x64`（图片处理，可选依赖）、
  `dingtalk-stream`/`axios`/`ws`、`imapflow`、`mailparser`、`nodemailer`、`qrcode`、
  `undici`、`@matrix-org/olm`、腾讯 QQ 与企微 SDK 等；
- 公共：`@deepseek-ai/schemastery`、`@deepseek-ai/cosmokit`、`@standard-schema/spec`。

Host 半边的 `@deepseek-ai/*` 依赖（`dsh-tools`、`dsh-settings`、`dsh-session` 等）由 DSH
运行时的解析器提供，不在本仓库里装第二份。`dsh-comfyui-workspace` 没有第三方依赖。

Client 半边全部是预构建产物（各插件的 `client.js` / `lib/client*.js`），**没有构建步骤**。

# 目录结构

```
DSH-scher/
├── package.json          # bundle 清单：dsh.bundle.patch / engines / icon / locale
├── modules.json          # 模块目录：id / 行 id / 版本 / 体积 / 相互依赖与外部前提
├── scripts/              # select-modules.mjs：维护模块选择；install-progress.mjs：安装进度播报
├── cordis.patch.yml      # 十五个 Host 行的唯一配置层（相对路径行）
├── pnpm-workspace.yaml   # plugins/* 的依赖工作区
├── locale/               # 组合包在 Plugins 页的标题与说明（en / zh）
├── icon/                 # 组合包图标（Scher）
└── plugins/
    ├── dsh-ws-recency/
    ├── dsh-color-style/
    ├── dsh-glass-theme/             # 毛玻璃框架主题（仅材质，不定义配色）
    ├── dsh-better-sidebar/
    ├── dsh-tips/                   # 便笺：主面板 + better-sidebar 侧栏/底栏
    ├── sch-skills/                 # 技能管理：技能卡片 + catalog.json + GitHub / skill.md
    ├── dsh-remote/
    ├── dsh-offwork-countdown/
    ├── dsh-pet/                    # 桌面宠物；素材与源码一并保留，见 ATTRIBUTION.md
    ├── dsh-system-monitor/
    ├── dsh-terminal-keys/       # 终端焦点快捷键保护（Desktop）
    ├── dsh-global-todo/
    ├── dsh-im/                     # 包名仍是 @xmanrui/dsh-im
    ├── dsh-comfyui-workspace/
    └── dsh-feishu-notify/
```

每个 `plugins/<name>/` 内保持上游包结构：入口模块、`client` 产物、`locale/`、图标、
`cordis.patch.yml`、`README`、`LICENSE`。**第三方子插件同时保留可重建的源码**（详见上面的
「源码与构建产物」表）：`dsh-better-sidebar` 带 `src/`、`tests/`、`scripts/` 与构建配置；
`@xmanrui/dsh-im` 带 `src/`、`plugin-src/`、`scripts/`、`docs/`；`dsh-pet` 带 `src/`、
`runtime/`、`scripts/`；`global-todo`/`remote`/`ws-recency`/`offwork-countdown` 的 plain JS
源码本身就在 `lib/` 或包根目录；`dsh-tips` 保留 `lib/`、`client.js`、`tests/`、`runtime/`、`docs/`、
`design/`；`sch-skills` 保留 `lib/`、`client.js`、`tests/`、`docs/`、`catalog.json`。只有作者自研的几个插件按原方式维护。

# 配置

十五个行 id 都可被 profile 的 `cordis.patch.yml` 按 id 覆盖（`config` 是整体替换，不深合并）：

| 行 id | 插件 | 可配置项 |
| --- | --- | --- |
| `color-style` | 配色方案 + 任务栏闪烁 | `taskbarFlash.enabled`、`.ignoreSubagents`、`.onlyWhenUnfocused`、`.onInteraction`、`.flashCount`、`.cooldownMs`、`.processName`、`.powerShellCommand`、`.log`（用户消息气泡颜色走浏览器 localStorage，不在行 config 里） |
| `glass-theme` | 毛玻璃主题 | 无行 config；整窗开关、玻璃浓度、浮层/Dock 局部模糊、玻璃配色（内置 6 + 自定义多套保存）、顶部标题栏毛玻璃、底部 A/B/C 模式在「设置 → 毛玻璃主题」里调，偏好存浏览器 localStorage + cookie |
| `global-todo` | 全局待办 | `storePath`、`dispatchDir`、`activityLimit`、`requireExistingFiles`、`guidance`、`toolGroups`、`browseRoot`、`sync.dir`、`sync.intervalMinutes` |
| `dsh-tips` | 便笺 | `home`（空 = `$DSH_HOME/dsh-tips/notes.json`） |
| `sch-skills` | 技能管理 | `catalogUrl`（空 = 本插件仓库 `main` 分支 `catalog.json`）、`home`、`skillsDir`、`stateDir`（调试/测试用） |
| `dsh-offwork-countdown` | 下班倒计时 | 无（时间与烟花设置在胶囊里改） |
| `better-sidebar` | 右侧栏 | 无（在「设置 → 侧边卡片」里改） |
| `ws-recency` | 工作区最近顺序 | 无（置顶状态存在浏览器本地） |
| `dsh-remote` | 远程工作区 | 无（机器列表在面板里维护） |
| `system-monitor` | 系统监控 | `intervalMs`、`gpuCacheMs` |
| `xmanrui-dsh-im` | IM 机器人 | 无（频道与凭据在插件自己的设置页里维护） |
| `comfyui-workspace` | ComfyUI 工作台 | `home`、`server.url`、`server.username`、`server.password`、`server.headers`、`archiveLimit`、`downloadOutputs`、`toolGroups`、`guidance` |

例如把系统监控采样放慢到 5 秒（只写 `id`，不要写 `name`——该行的模块名是整合包内的
相对路径，写 `name` 反而会断言失败）：

```yaml
- id: system-monitor
  config:
    intervalMs: 5000
    gpuCacheMs: 1500
```

# 维护与升级

- **升级 / 替换某个插件**：把你想要的那一份代码整包替换 `plugins/<name>/`（可以是你自己
  改过的版本，也可以是上游新版本），重启或重新安装即可；行 id、包名不变，其余插件不受影响。
  记得把 [modules.json](modules.json) 里该模块的 `version` 与新代码对齐。
- **依赖变化**：在 `DSH-scher` 目录执行 `pnpm install`。
- **新增插件进整合包**：把包放进 `plugins/`，在根 `cordis.patch.yml` 的 `insert` 里加一行
  `name: './plugins/<name>/<入口>.js'`，行 id 用该插件自己的 id；再在
  [modules.json](modules.json) 里补一条目录（含依赖/外部前提说明），否则选择器看不到它。

# 已知差异（相对分别安装）

- 行名是相对路径而不是裸包名，因此：
  - `better-sidebar` 的「聚合 bundle 重复挂载保护」`!!js` 表达式按包名 `dsh-better-sidebar`
    判断——本整合包内不会自己触发；若以后另装一个以该包名挂载的聚合包，保护仍生效。
  - 需要按包名解析的少数诊断/兼容性检查不会把这十四行当成独立安装的包。
- 组合包只有一个（Scher），各插件原来的独立组合包开关变成 Scher 这一个开关；
  按模块启停用 `node scripts/select-modules.mjs apply --modules …`（等价于给对应行加
  `disabled: true`）。
- `dsh-color-style` 的 Host 半边负责任务栏闪烁：仅 Windows，依赖系统 PowerShell；不想用时
  在 `config.taskbarFlash.enabled: false` 关掉，不影响配色。
- `dsh-offwork-countdown` 的基线是整合前的 0.1.0，加入本地「下班烟花」与设置框修复后版本记为 0.2.1；0.2.2 起设置改存 Host 侧（升级/重启不重置），到点由 Host 定时先闪任务栏、回到前台再放烟花；
  上游此后的 0.1.1 窄屏换行修复没有并入，需要时可手动合并（注意保留 client.js 的烟花改动）。
- `dsh-im` 落盘的是 5.14.2（上游 5.14.1 + Scher 的 engines.dsh 声明）：5.13.0 起适配 DSH 0.3 模型目录并修复飞书 WebSocket 半开重连；
  `src/`、`plugin-src/`、`scripts/`、`docs/` 源码与构建脚本一并保留。
- `dsh-tips` 的 `plugins/dsh-tips/cordis.patch.yml` 只用于独立安装 DSH-Tips 这个包；在 Scher 内由根
  `cordis.patch.yml` 的相对路径行挂载（行 id `dsh-tips`、`config.home` 相同），该子包不再单独进入
  bundle 栈。如果之前在 profile 里装过独立的 `dsh-tips`，启用 Scher 前请先停用它，避免同一个
  客户端模块与 `/api/dsh-tips` 挂两份。
- `dsh-tips` 的便笺数据在 `$DSH_HOME/dsh-tips/notes.json`，独立于 Scher 安装目录；升级/重装 Scher
  只替换程序文件，不删除/不改写已有便笺。每次 Host 启动后的首次写入会保留 `notes.json.bak`；
  旧版/缺字段便笺与未知背景色仍可读取，来自更新版本的数据会被旧版拒绝覆盖。
- `dsh-tips` 0.2.0–0.2.2 的**桌面置顶磨砂玻璃便笺**：卡片右上角图钉或详情页「钉到桌面」→ 按需启动一个独立
  Electron Helper（一进程多窗，不占任务栏）；**默认 340×140 只显示标题的小卡片**（`mode:'title'`），
  底部 **`标题 ⇄ 全文` 左右开关**切换全文（默认 380×460）；**点击紧凑卡片/标题也展开全文**并记住模式，
  全文点正文不收起；两种模式分别记住尺寸（`titleWidth/titleHeight`、`fullWidth/fullHeight`，旧 state 迁移
  为 full 尺寸）。窗口默认置顶（标题栏 📌 可取消），标题栏可拖动、可缩放；半透明磨砂玻璃为六色 tint +
  噪点/高光/亮边/阴影的 CSS 叠层，**两种模式底部都有滑杆**调 30–95% 透明度（默认 68%，每张持久化）；
  全文模式可直接在桌面窗内编辑标题/正文（走同一 notes store，保留原子写/备份与冲突提示；编辑时开关禁用，
  紧凑模式先展开再编辑）。**标题/全文两种模式的标题栏都可自定义拖动**（5px 阈值；全文仅标题栏可拖，正文
  仍可选中；拖动写回 x/y；不再依赖 Electron 原生 drag region）。窗口位置/尺寸/模式/pin/透明度/打开集合在 `$DSH_HOME/dsh-tips/desktop.json`，
  DSH 重启后恢复；关闭窗口不删便笺，
  删除便笺自动关窗。Electron 复用 `$DSH_HOME/electron`（与 dsh-pet 共用；首次可能需要下载，Windows 10
  的磨砂是 CSS 视觉而非原生桌面模糊；Win11/macOS 原生材质未在 Windows 10 上验证）。远程/无头/纯 Web
  环境没有图形桌面时不会显示钉按钮（或返回可读错误）。桌面编辑的新输入若遇到 DSH 侧同时修改，会提示
  选择载入最新或仍然保存。
- **侧边对话**需要官方插件的版本与 DSH 匹配：`dsh-better-sidebar` 0.35.1 的入口调用新版
  `@deepseek-ai/dsh-client-ui-sidechat` 的 `remote.sidechat`（`sidechat/fork`）。DSH 0.3.0-rc.4 应对应
  **0.3.0-rc.4**（0.3.0-rc.3 的插件要求精确 rc.3 peer，会在 rc.4 下被 `incompatible-version` 跳过）；若 profile 里停在旧的 **0.2.3-alpha.3**，旧插件不挂这个 Remote，点「侧边对话」会因
  `the official side conversation API is unavailable` 被 better-sidebar 的通用 catch 误报成
  「先在主会话发一条消息，再开启侧边对话」（与有没有发消息无关）。升级方式：
  `pnpm --dir C:\Users\sch\.dsh\profiles\desktop add --save-exact @deepseek-ai/dsh-client-ui-sidechat@0.3.0-rc.4`
  （或 `dsh plugin --profile desktop add ...`），刷新 DSH 页面即可；必要时重启 DSH。本机 2026-12-21 已升级到 **0.3.0-rc.4**
  并实测侧边对话可正常打开、继承历史、继续输入（tab 标题 Side conversation / Side conversation (1)）。
- `sch-skills` 的技能安装到 `$DSH_HOME/skills`（DSH 用户技能根，优先级 rank 400）；管理状态、缓存与
  备份在 `$DSH_HOME/sch-skills/`。同名项目技能 `.dsh/skills`（rank 100）、DSH 运行时内置
  `computer-use`（250）以及 `dsh-doc`/`dsh-upgrade-plugin`（300）会优先；页面会提示，不静默覆盖
  未托管技能。它使用 DSH 自带的 `skill`/`ui-skill` 与会话预设里的 `skill-filesystem`/`tool-skill`，
  无需也不能在 Scher 里额外启用这些行；`chat`/`minimal` 预设不加载 skill。内置目录在
  [sch-skills](https://github.com/abuluoshuai/sch-skills) 仓库的 `catalog.json`（内置使用指南、ElaWidgetTools、liquidglass 与 PPT Master 大型技能）；可在
  本页添加自己的 GitHub 链接或 `skill.md`。
- 兼容性记录（DSH 0.3.0-rc.4，2026-12-21）：Scher 0.9.56 的 14 个子插件 `engines.dsh` 全部接受 rc.4（13 个已启用行 active；ComfyUI 当前由 profile
  配置关闭，非版本拒绝）；rc.3→rc.4 的注册升级指南目录没有对应条目，rc.4 发布说明仅优化 Bash 工具参数（可省略 description）；
  `dsh-better-sidebar` 0.35.1 的侧边对话入口因官方 sidechat rc.3 被拒而暂不可用，升级官方插件到 rc.4 后实测恢复（remote.sidechat / sidechat/fork /
  sidechat.conversation 插槽与 0.35.1 对齐）；Scher 14 模块自检、便笺 65 项、sch-skills 47 项与安装进度 6 项测试通过。
- 兼容性记录（DSH 0.3.0-rc.3，2026-12-17）：Scher 既有 13 行全部可加载（ComfyUI 当前由 profile
  配置关闭；审计时临时启用 ComfyUI 成功加载，随后已恢复关闭；不是版本/API 拒绝）；所有 `engines.dsh` 均接受 `0.3.0-rc.3`；升级指南 v0.3.0-rc.2 的
  变更只涉及 CUA 与聊天默认工具，未触及 Scher 使用的接口。唯一与优先级相关的变化是 DSH 内置
  `computer-use` skill 会压过用户/自定义目录同名技能（rank 250 < 400；项目 `.dsh/skills` 100 仍
  优先），由 `sch-skills` 的警告与优先级说明处理。`dsh-remote` 的远程项目/用户 skill provider
  仍按 rank 90/190/380/480 工作，高于本地镜像，未受该变化影响。
- 第三方子插件的源码目录与构建产物并存：`lib/`/`client.js` 等是运行入口，`src/`、`tests/`、
  `scripts/` 与构建配置用于在内网重新构建；改动源码后按「源码与构建产物」表中的命令重建。
- 本仓库不通过 submodule 跟随上游；所有插件代码都在本仓库内，改了就生效、换了就覆盖。

# 许可证与致谢

本仓库（Scher 的组装部分）以 MIT 发布。`plugins/` 下各插件保留其上游许可证与版权，见各自
的 `LICENSE`；`dsh-im` 另有 `THIRD_PARTY_NOTICES.md`。感谢上述作者把插件开源出来。
