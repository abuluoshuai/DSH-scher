# 给 Agent 的安装流程（从 GitHub 自主安装 DSH-scher）

> 本文件是**给正在替用户安装本仓库的 Agent 读的**。三条硬要求：
> 1. **逐模块询问用户要不要装**；
> 2. **相互依赖 / 外部前提必须重点提醒**；
> 3. **全程播报进度**：不能静默到最后才说话。先发开始消息，依赖装好后发一条，**每启用一个模块就发一条**，最后再发完成消息。
>
> 不要一次性把 14 个模块全装上再问。进度消息用
> [`scripts/install-progress.mjs`](scripts/install-progress.mjs) 生成（带进度条），把它的 stdout **原样发到对话里**。

## 0. 进度播报协议（先读，强制）

长安装（拉 GitHub、装依赖）可能 1–3 分钟没有输出。**不要等全部做完才说话**；按下面节奏在对话里发短消息：

```sh
# 1) 问完模块选择后、开始装依赖前：初始化进度并发送 begin 的输出
node scripts/install-progress.mjs begin --modules <最终选中的模块 id，逗号分隔 | defaults | none>

# 2) install_bundle 返回成功后（或批准构建重试成功后）：标记依赖完成并发送 prepared 的输出
node scripts/install-progress.mjs prepared

# 3) 每成功启用一个选中模块：标记完成并发送 next 的输出（不要攒到最后一起发）
node scripts/install-progress.mjs next --module <模块 id>

# 4) 全部选中模块都启用后：发送 finish 的输出
node scripts/install-progress.mjs finish
```

- `begin` 的 `--modules` 传**最终要安装的模块**（`defaults` = 默认 11 个；用户逐项选择时传选中的 id 列表；一个都没选传 `none`）。`begin` 会打印「共 N 步 + 进度条 + 将安装/未选择清单 + 长耗时提示」，**在调用 `install_bundle` 之前发出去**。
- **`install_bundle` 运行期间 Agent 无法发言**——所以 `begin` 的消息必须提前说明「约 1–3 分钟可能没有新输出，不是卡住；若弹出构建审批我会先来问你」。`install_bundle` 一返回就发 `prepared` 的消息；有 `pendingBuilds` 时先告知用户正在等构建审批，别让用户干等。
- 之后**逐个启用**（见第 3 节）：每成功 `set_plugin` 打开一个模块，就执行 `next --module <id>` 并**立刻**把它输出的那一两行发到对话（含 `进度 [██░░░░░░░░] k/N` 与 `✅ 便笺（dsh-tips）已安装并启用`）。失败或跳过时**不要**调用 `next`，先告诉用户卡在哪。
- 全部完成后发 `finish` 的输出（满进度条 + 已安装/未选择清单 + 重启复核提醒）。
- 进度消息要短；不要用「马上就好」代替真实进度，也不要把每个模块的消息合并成最后一条。`--json` 可给脚本使用；`--state <文件>` 默认按 `DSH_PROFILE` 放在系统临时目录，一般不用传。
- **只更新已有安装**：不要重跑模块选择器。先 `begin --modules <当前已启用的模块 id>`；依赖更新后发 `prepared`；确认这些行仍处于 active 后逐个 `next`（它们保持启用，不需要先关再开）并发消息，最后 `finish`。如果用户可能不知道当前启用集合，先用 `select-modules.mjs status` / `list_plugins` 查。
- **直接在最左边的 Plugins 页点 Add plugin 安装**（没有 Agent 在对话里）不适用这套脚本：由 DSH 自己的安装界面显示进度，装完 14 行都会启用，用户再在 Plugins 页关掉不需要的模块。只有 Agent 代装流程才逐条播报。

**还没有本仓库的本地副本？** `begin` 要在 `install_bundle` 之前运行，此时只需把**单个脚本**下载到临时目录；本地没有 `modules.json` 时它会使用与仓库同步维护的内置模块快照（`id`/`row`/默认选择/中文名），无需联网、无需 clone。例如：

```powershell
# PowerShell（下载到 %TEMP%，不改 profile）
Invoke-WebRequest 'https://raw.githubusercontent.com/abuluoshuai/DSH-Scher/main/scripts/install-progress.mjs' -OutFile "$env:TEMP\dsh-scher-install-progress.mjs"
node "$env:TEMP\dsh-scher-install-progress.mjs" begin --modules defaults
```

```sh
# bash / sh
curl -fsSL 'https://raw.githubusercontent.com/abuluoshuai/DSH-Scher/main/scripts/install-progress.mjs' -o /tmp/dsh-scher-install-progress.mjs
node /tmp/dsh-scher-install-progress.mjs begin --modules defaults
```

已安装进 profile 后，可直接用 `$DSH_PROFILE_DIR/node_modules/dsh-scher/scripts/install-progress.mjs`（或本地 checkout 的 `scripts/install-progress.mjs`）；后续 `prepared`/`next`/`finish` 用同一路径和同一个默认状态文件即可。若环境确实没有 shell 或下载工具，按本节示例手写同样格式的短消息，不能因此静默到最后。

## 1. 先读模块目录，再逐个询问用户

读仓库根目录的 [`modules.json`](modules.json)：每个模块有 `id`、`row`（Loader 行 id）、
`package`、`version`、`sizeMB`、`summary`、`requires`、`recommends`、`external`、`notes`。
其中 `recommends` 与 `external` 就是必须提醒用户的依赖信息。也可以运行
`node scripts/select-modules.mjs list` 得到人类可读版本（`--json` 供解析）。

按 `modules.json` 的顺序，用 `ask_user_question` **一次只问一个模块**，例如：

> 需要安装「远程工作区（dsh-remote）」吗？约 1.5 MB。
> 它提供 SSH 远程工作区、远程终端与文件浏览。**注意：它建议与「右侧栏」一起安装**——
> 远程资源管理器与终端会注册进右侧栏；只装它时使用 DSH 原生侧栏。另外需要至少一台
> 可 SSH 连上的主机。

规则：

- 回答「不要」就记下来，不要装；**问完所有模块后再开始安装**（这样 `begin --modules` 才能带上最终选中集合）。
- 每组依赖在问到**后面的模块时**再强调一次（见下表），不要只靠用户自己想起来。
- 用户不想逐个选时，提供预设：`默认`（除 `im`、`feishu-notify`、`comfyui` 外的 11 个）、`最小`（只装 `color-style`）、`全部`（14 个）。默认预设的 id 列表可用 `--modules defaults`。
- 不要替用户默认勾选 `im`（体积最大：约 22 MB 代码 + 40 MB 运行时依赖）、`feishu-notify`（依赖 IM 和飞书机器人）或 `comfyui`（需要外部 ComfyUI 服务）。
- 用户逐项选择时，记录最终选中模块的 `id`；不需要用户理解 `row`/包名，播报由助手负责。

### 必须重点提醒的依赖关系

| 模块 | 关系 | 怎么提醒 |
| --- | --- | --- |
| `remote` | 与 `better-sidebar` 相互配合 | 「远程资源管理器 / 远程文件 / 终端会注册进右侧栏；不装右侧栏就只用 DSH 原生侧栏。**建议一起装**」 |
| `dsh-tips` | 与 `better-sidebar` 相互配合；桌面便笺为可选能力 | 「右侧栏与底栏的『便笺』标签会注册进 better-sidebar；不装右侧栏时左上角『便笺』主面板仍可用。**建议一起装**。0.2.0 的『钉到桌面』磨砂玻璃窗按需复用 `$DSH_HOME/electron`（与 pet 共用缓存；首次可能下载约 100MB 级 Electron）；无图形桌面/远程环境不可用，但普通便笺仍可用」 |
| `sch-skills` | 使用 DSH 自带的 skill 插件 | 「技能安装到 `$DSH_HOME/skills`；standard/创造/PTC 会话生效，chat/minimal 不加载 skill；同名项目技能、内置 `computer-use`/`dsh-doc` 等会优先，页面会警告。默认开启，无需额外启用 skill 行」 |
| `system-monitor` | 依赖 `remote` 才能看远程主机 | 「只装系统监控只能看本机；要监控远程工作区所在主机，需要同时装远程工作区」 |
| `color-style` | 包含任务栏闪烁（仅 Windows） | 「配色全平台可用；会话完成时闪烁任务栏是 Windows-only，依赖系统 PowerShell，可在 `config.taskbarFlash.enabled` 单独关闭」 |
| `feishu-notify` | 依赖 `im` + 飞书机器人 | 「先装 IM 模块并配好飞书机器人；默认发给机器人 owner，没有机器人时跳过推送」 |
| `im` | 外部前提 + 最大体积 | 「需要各平台自己的机器人凭据（token / 应用 ID 与密钥 / 扫码）与网络；不用的平台不用配」 |
| `comfyui` | 外部前提 | 「需要一个可访问的 ComfyUI 服务（默认 http://127.0.0.1:8188）；没有它面板能打开但跑不了任务」 |
| `pet` | 桌面模式可选前提 | 「浏览器 overlay 不需要额外依赖；桌面透明置顶窗需要 Electron，首次使用会按平台自动下载」 |
| `terminal-keys` | 仅桌面端体验 | 「在终端里优先保留终端快捷键，不拦截复制/粘贴/中断等按键；不装不影响其它模块」 |
| `ws-recency` / `better-sidebar` | 不冲突 | 一个管左侧工作区会话栏、一个管右侧栏，可以都要 |

### 侧边对话：官方 sidechat 插件要跟 DSH 同版本

`better-sidebar` 0.35.1 的「侧边对话」调用官方 `@deepseek-ai/dsh-client-ui-sidechat` 的 `remote.sidechat`。
这个插件必须与 DSH 本身版本匹配（例如 DSH **0.3.0-rc.4** ↔ sidechat **0.3.0-rc.4**）。
若 profile 里还是旧的 **0.2.3-alpha.3**，点「侧边对话」会被误报为“先在主会话发一条消息，再开启侧边对话”
（实际是旧插件没有 `remote.sidechat`，better-sidebar 捕获到 `the official side conversation API is unavailable`）。
在 profile 目录升级即可：

```powershell
cd C:\Users\sch\.dsh\profiles\desktop
pnpm add --save-exact @deepseek-ai/dsh-client-ui-sidechat@0.3.0-rc.4
```

然后刷新 DSH 页面（必要时重启 DSH）。`dsh-tips` 便笺数据与会话内容不受影响。

## 2. 装依赖（不挂载任何模块）+ 构建审批

1. **先发开始进度**（在 `install_bundle` 之前）：
   ```sh
   node scripts/install-progress.mjs begin --modules <选中 ids | defaults | none>
   ```
   把输出发到对话。它包含总步数、初始进度条、长耗时提示与将安装/未选择清单。
2. 用 `plugin_manager` 装依赖、**先不挂载**：
   ```
   install_bundle target="git+https://github.com/abuluoshuai/DSH-Scher.git" enabled=false
   ```
   - `enabled=false` 只把仓库与第三方依赖装进 profile，不挂载任何模块，这样不会先全开再拆。
   - 从 GitHub 安装实测：pnpm 会报 `Ignored build scripts: cpu-features@0.0.10, ssh2@1.17.0`，`pendingBuilds` 通常就是这两项（**带版本号，以工具实际返回为准**）。先问用户是否允许构建，批准后在重试参数里把工具返回的 `pendingBuilds` **原样**作为 `approvedBuilds` 传入（不要自己去掉 `@version`）；`ssh2` 的 native crypto 绑定是可选的，构建失败会回退纯 JS，不要因 gyp 警告放弃。
   - 如果 pnpm 还拦截了构建脚本（通常是 `sharp`、`cpu-features` 这类原生包），同样把 `pendingBuilds` 报给用户，等批准后再带 `approvedBuilds` 重试；`sharp` 缺预编译二进制时才真正影响 IM 的图片处理。
3. **依赖装好之后立刻发 `prepared`**：
   ```sh
   node scripts/install-progress.mjs prepared
   ```
   把输出发到对话（`✅ DSH-Scher 仓库与依赖已安装` + 进度 1/N）。

## 3. 逐个启用模块并逐条播报（Agent 安装默认流程）

### A. 用 plugin_manager（推荐，能真正逐模块播报）

1. `set_bundle target="dsh-scher" enabled=true` 挂载 bundle。
2. **先关闭全部 14 行**，这样接下来每启用一个才是真正的一步。对 `modules.json` 中每个模块的 `row` 执行：
   ```
   set_plugin target="include:<row>" enabled=false
   ```
   （例如 `include:color-style`、`include:xmanrui-dsh-im`、`include:comfyui-workspace`；`terminal-keys` 的 row 是 `terminal-keys`。）
3. 按 `modules.json` 顺序，对用户选中的每个模块执行 `set_plugin target="include:<row>" enabled=true`；**确认这次调用成功后**，立刻：
   ```sh
   node scripts/install-progress.mjs next --module <模块 id>
   ```
   把输出（如 `进度 [███░░░░░░░] 2/12`、`✅ 便笺（dsh-tips）已安装并启用`）发到对话，再继续下一个。不要等所有模块都启用后才补发。启用失败的错误要直接告诉用户，不要调用 `next`。
4. 全部完成后执行 `node scripts/install-progress.mjs finish`，把输出发到对话。未选中的模块保持关闭（默认预设即 `im`、`feishu-notify`、`comfyui` 三项；`begin --modules defaults` 已自动统计为未选择）。
5. 用户之后改主意时，反过来 `set_plugin ... enabled=true` 即可，不需要重装；不用再播报历史模块。

### B. 用仓库脚本（仅本机开发或用户明确要求快速批量时）

```sh
node scripts/select-modules.mjs apply --modules color-style,ws-recency,better-sidebar,remote
```

- 只接受 `modules.json` 里的模块 id（`im`、`comfyui`、`remote`…），未选中的行会写成 `disabled: true`，维护的是 profile `cordis.patch.yml` 里一段带标记的块，不动用户其它内容。
- `--modules defaults` 使用默认预设（关闭 `im`、`feishu-notify`、`comfyui`）；`--dry-run` 先预览；`--json` 输出机器可读结果。
- 然后 `set_bundle target="dsh-scher" enabled=true`。批量脚本一次切换全部行，**没有逐模块进度**，只用于本地开发或用户明确不要逐条进度时；Agent 安装默认走 A。
- 如果用户选择「更新已有安装」：**不要重跑模块选择器**；Loader 行保持向后兼容的启用状态，用户已有的 profile 覆盖原样保留。按第 0 节用 `begin`/`prepared`/`next`/`finish` 播报进度即可。

## 4. 验证并汇报

- `list_plugins` 确认 `dsh-scher` 的 14 行里，用户要的是 `active`、不要的是 `disabled`。`verify-install.mjs`（CI 每次 push 运行）可检查运行入口/跟踪状态。
- 汇报格式：装了哪些（含版本）、跳过了哪些、**每个已装模块的外部前提**（SSH 主机、ComfyUI 服务、IM 凭据、仅 Windows 的闪烁）以及重启/刷新要求。
- 不要声称用户已经测试过功能；只报告「已安装、已启用、需要用户自己确认的项」。
- **启用时报 `Cannot find package '@deepseek-ai/dsh-settings'` 之类的 import 错误**（常见于同一台机器上刚从本地 `link:` 安装切换到 GitHub 安装）：包其实已经装好，只是正在运行的进程还缓存着旧安装的模块路径（`better-sidebar`、`dsh-remote` 最容易中招）。让用户**完全退出并重新打开 DSH 应用**，重启后这 14 行会从新副本正常加载；重启后再用 `list_plugins` 复核一次即可。
- 需要用户重启时，先把「已完成/未完成」和「为什么需要重启」说清楚，不要只丢一句「重启一下」。

## 附：模块与行 id 对照

| 模块 id | Loader 行 id | 包名 |
| --- | --- | --- |
| `color-style` | `color-style` | `dsh-color-style` |
| `ws-recency` | `ws-recency` | `dsh-ws-recency` |
| `terminal-keys` | `terminal-keys` | `dsh-terminal-keys` |
| `better-sidebar` | `better-sidebar` | `dsh-better-sidebar` |
| `remote` | `dsh-remote` | `dsh-remote` |
| `countdown` | `dsh-offwork-countdown` | `dsh-offwork-countdown` |
| `system-monitor` | `system-monitor` | `dsh-system-monitor` |
| `pet` | `dsh-pet` | `dsh-pet` |
| `global-todo` | `global-todo` | `dsh-global-todo` |
| `dsh-tips` | `dsh-tips` | `dsh-tips` |
| `sch-skills` | `sch-skills` | `sch-skills` |
| `im` | `xmanrui-dsh-im` | `@xmanrui/dsh-im` |
| `feishu-notify` | `feishu-notify` | `dsh-feishu-notify` |
| `comfyui` | `comfyui-workspace` | `dsh-comfyui-workspace` |
