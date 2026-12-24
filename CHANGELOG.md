# Changelog

## 0.9.75 — 2026-12-25

- **`dsh-glass-theme` 0.1.13：优化流式输出期间 A 模式反复扫描造成的卡顿**
  - `viewArea` 内容流式增长时，用 MutationObserver（childList/characterData）+ ResizeObserver 记录“内容仍在变化”，只重置 settle 定时器；变化中滚动仅收窄一次 8px，不再循环「收窄→全量按钮扫描→恢复」；内容停止变化 140ms 后才恢复一次完整 gap。
  - 视觉不变（静止 gap/渐隐带一致，滚动中仍 8px）；关闭主题时 observer 一并断开。Playwright 2.5s 流式 A/B：`RecalcStyleCount` 650→86、帧间隔 p95 150→100ms、fade 调用 ~8→1 次；超长会话下剩余 long task 为 DSH/其他插件基线。
- 自检 / verify 通过；issue #1 回复。

## 0.9.74 — 2026-12-24

- **`dsh-color-style` 0.8.7：左侧工作区名称 + 顶部当前会话标题跟随方案的 H1 标题色**
  - 左侧边栏全部工作区名称（`_projectRow` → `_projectText` → `_title`）与顶部当前会话标题（`_titleCluster` → `_crumbCurrent`）改用 `palette.heading`，切换配色方案自动换色。
  - `!important` 钉色并置于作用域规则之后，品牌/其余界面开关任一组合下均生效；会话行与「创造模式」等其它头部文本保持原色。
  - 实测 Dracula `#ff79c6`、Paper `#2a1f16`，与对应方案 H1/H2 标题色一致。
- 自检 / verify 通过；profile 安装、push、CI。

## 0.9.73 — 2026-12-24

- **`dsh-glass-theme` 0.1.12：修复 A 模式滚动到底部时内容被隐藏**
  - scroll-driven mask 的结束百分比改为按 `maxScroll / (viewAreaHeight - maskHeight)` 计算（`--dsh-glass-mask-end`），补偿 viewArea 高于滚动视口 composerOffset 的差值；滚到底部时渐隐带结束在输入框上方 2px，不再出现大片空白/最后几行不可见。实测底部 106.75% 正常。
  - 仅修正 A 模式 mask 几何；沿用原有性能优化（零逐帧 JS/零扫描），无新增加载负担。
- 自检、README、模块版本同步；profile 安装、push、CI。

## 0.9.72 — 2026-12-23

- **`dsh-glass-theme` 0.1.11：修复侧边/底部终端仍为黑底**
  - 右侧终端：xterm 的 `.xterm-scrollable-element` 内联黑底 + `.xterm-viewport` 的 58% 底 tint 叠加导致纯黑；现在 xterm 各层背景透明化，外层容器改用 36% 轻玻璃 tint。底部终端 `KuP55W_pane` 同样 36% 轻玻璃；tabBar/Shell 48%、按钮 25%。已实测截图确认极光透出、文字可读。
- **`dsh-color-style` 0.8.6：修复新版 DSH 主窗口文字全白**
  - DSH 的 markdown 类名变为无尾下划线的 `GRA1Wq_markdown`，原 `[class*="_markdown_"]` 规则不匹配；改为 `[class*="markdown" i]` 后，标题/链接/引用/行内代码/表格恢复 palette 配色（Dracula 标题恢复 `#ff79c6` 等）。已用 4 套 palette 实测。
- 自检、README、模块版本同步；profile 安装、push、CI。

## 0.9.71 — 2026-12-23

- **`dsh-glass-theme` 0.1.10：右侧栏、底部终端/工作台及各类侧边面板全面毛玻璃化**
  - 右侧栏欢迎页卡片、全局待办、便笺、文件、任务管理等改为半透明玻璃（作用域化 DSH 背景 token，覆盖 `_rightbarCol` / `_bottomPanel` 内全部组件）。
  - 侧边/底部终端：pane 58% 底色 tint、tabBar/Shell 工具条 48%、按钮/Shell 下拉 25% 层叠玻璃，活动 tab 柔白高光；xterm 保持高对比。
  - 使用 `@property` 解析 tint 避免 var 循环；不新增 backdrop-filter，不影响滚动性能与主界面/左侧栏。
  - 自检、README、模块元数据同步；安装到 profile、push、CI。

## 0.9.70 — 2026-12-23

- **`dsh-glass-theme` 0.1.9：保留 0.1.7 视觉，继续优化 A 模式滚动性能**
  - A 的 viewArea mask 位置改由 CSS scroll-driven animation 跟随滚动；滚动过程中不再扫描 214 个按钮、不再每帧写 mask-position。停下 140ms 后测一次安全 gap；向下滚动先收窄到 8px，按钮保持清晰。实测 A 滚动 p95 33.3ms、0–2 long task（上一版 33–66ms、9–22 个），与 B/C 持平。
  - 0.1.8 的局部渐变层保持回退，外观与 0.1.7 一致；同时恢复底部面板双 tooltip 的去重（关闭/卸载恢复原生 title）。
  - 自检/文档同步；安装到 profile、push、CI。

## 0.9.68 — 2026-12-23

- **`dsh-glass-theme` 0.1.7：滚动/点击卡顿的主要性能根因修复**
  - **整窗静态化**：去掉 `_frame` 的整窗实时 `backdrop-filter`，保留静态底色 + 柔光 + 亮边；连续动画/输入光标不再导致整窗每帧重模糊。隔离测试空闲从 ~10fps 恢复 ~60fps。
  - **滚动只动 `_viewArea` 内联 mask**：不再把 `scrollTop`/动态 fade 边界写到 `<html>`（旧实现每次滚动触发整棵会话子树重算：32 次滚轮 RecalcStyleCount ≈3,063、RecalcStyleDuration ≈6.6s）。现在 rAF 节流更新 `mask-position`，gap 变化才重建 `mask-image`；B/C 的 gap 仅写 `composerSeat` 子树。滚动实测 p50 16.7ms / p95 ~50ms（旧 p50 100ms / p95 300ms），动态按钮保护保留。
  - **关闭主题即停监听**：`scroll`/`resize` 仅在主题开启时注册；关闭/卸载移除并清空内联 mask/gap。关闭状态刷新也不会挂监听（实测 active listener 2 → 0 → 0 → 2）。
  - **tooltip / hovercard 去实时模糊**：94% 静态玻璃 tint，保留亮边与 sheen；点击/悬停延迟明显下降（实测 event duration 约 160ms → 约 88ms；整窗模糊消除前为 272–320ms）。
  - 设置文案、README/模块说明、自检同步更新；`verify` 通过后安装到本地 profile 并推送。

## 0.9.67 — 2026-12-23

- **`dsh-glass-theme` 0.1.6：修复底部渐隐/模糊覆盖消息操作按钮（复制/点赞/点踩/分享）**
  - 不再按距底部固定像素定渐隐带；改为测「最低内容控件底边 ↔ 输入框上界」的中点，A 的 mask 渐隐与 B/C 的 Dock/scrim 都从该中点开始；浮动「回到底部」与轮次时间线按钮不计入，消息操作行与 diff 卡等按钮始终清晰。
  - 实测：底部操作行（复制/好的回答/有问题的回答/分支）紧贴输入框时 gap≈8px，渐隐起点在按钮下方；滚动到其他位置时按可见内容控件动态调整（上限 120px）；A/B/C 三种模式都应用该 gap。
  - 自检断言新增动态 fade 变量与测量逻辑；`verify` / CI 通过。

## 0.9.66 — 2026-12-22

- **`dsh-glass-theme` 0.1.5：便笺墙毛玻璃卡 + 玻璃配色（6 套内置 + 自定义多套保存）**
  - 便笺墙（主面板 / 右侧栏 / 底栏共用）`.tips-card` 改为保留 `--nc-bg` 色相的毛玻璃卡：半透明底色 + 柔和 blur + 斜向高光 + 强调色 hairline + 内阴影；与钉到桌面的玻璃便笺观感统一。
  - 新增「玻璃配色」设置卡：内置 6 套环境光配色（极光蓝紫/玫瑰暮光/青岚薄荷/琥珀日落/冰蓝星雾/森夜极光），默认极光蓝紫；每套 7 个颜色驱动整窗背景色场与预览，浅色主题自动粉彩派生。
  - 自定义配色编辑器：名称 + 7 个颜色选择器 + 实时预览；可反复新建保存多套（上限 16），支持应用、编辑、删除；删除当前选中自动回落 Aurora；非法颜色/未知配色有安全回退。`glassPresetId` / `glassPresets` 持久化到 localStorage + cookie。
  - 自检覆盖内置配色变量、自定义多套保存/编辑/删除/回退、未知配色回退、默认值及 CSS 钩子；`verify-install`、安装进度测试通过。已安装到桌面 profile（Scher 0.9.66 / glass 0.1.5）并验证通过。

## 0.9.65 — 2026-12-22

- **`dsh-glass-theme` 0.1.4：底部 A/B/C 方案设为选项 + 悬浮提示 / 行内 code / 主面板 / 标题栏**
  - 设置 → 毛玻璃主题新增 **底部滚动内容处理** 单选：A 内容渐隐（推荐/默认，视口贴底 mask，滚动跟踪）、B 底部 Dock 玻璃带（局部渐入 blur）、C 同色渐隐遮罩；三方案均保留整窗玻璃，选定后可只留一个。新增 **顶部标题栏也使用毛玻璃** 开关（默认开，仅 Windows 桌面版；让 preload 探针透明并保留窗口按钮）。
  - 悬浮提示 `[role="tooltip"]` 与 `_compact _copyable` 会话悬浮卡片改用同家族玻璃（替换不透明深灰底）。
  - 行内 `code` 的深色实底改为 11% label-primary 透明 tint + hairline；不改文字颜色/字重/语法高亮，不改代码块与表格。
  - 自动化任务 / 便笺 / 技能 / 演示文稿 / 插件主面板去掉不透明黑底与 `_pageBar::before` 遮罩；技能 `.ss-card` 改淡玻璃卡片。
  - 自检覆盖：2 开关 / 3 模式默认与切换、持久化、未知模式回退、titlebar 属性、新样式钩子、单层无噪点与无 Markdown 文字色改动。
  - 已安装到本地桌面 profile 供验证。

## 0.9.64 — 2026-12-22

- **`dsh-glass-theme` 0.1.3：顶部两处与左侧栏底部过渡融入整窗玻璃**
  - 左上角：移除 `dsh-color-style` 品牌作用域在 `_logoRow` 上的不透明底色块；修正 `_newSession` 选择器过宽导致 label/shortcut 被层层套深色框的问题，只给实际按钮透明底 + hairline + 12px 圆角（hover 轻亮）。
  - 顶部 `IDE 模式`（dsh-remote 内联样式按钮）：不再用不透明 `bg-layer-2` 深色按钮，改为透明安静 chip；hover 才有极淡 tint/hairline，`aria-pressed=true` 仅轻量高亮。
  - 左侧栏底部：隐藏原生不透明 `_scrollFade`，改用 `_scrollArea` 的 52px `mask-image` 渐隐，列表内容自然溶入整窗玻璃（Dracula + brand/chrome scope 实测）。
  - 自检新增整合规则断言；整窗单层、无噪点、无 Markdown 选择器、token 混色、持久化断言保留；`verify` 与 GitHub Actions 通过。

## 0.9.63 — 2026-12-22

- **`dsh-glass-theme` 0.1.2：去掉高斯噪点，实际窗口对齐「整窗预览」的干净通透效果**
  - 移除整窗、环境光与浮层上的 SVG `feTurbulence` 颗粒与 `overlay` 混合；预览本来干净，实际窗口此前却满是噪点/粗糙磨砂感。
  - 背景色场改为与预览一致的蓝→紫→青通透渐变 + 同位置环境光；深色鲜明、浅色为对应粉彩色场；预览也随深浅主题自动匹配。整窗仍保持一层玻璃（同一底色、模糊、柔光高光与亮边），没有分模块玻璃。
  - 修复设置页状态行与滑杆不一致：原先固定显示「浓度 48% · 模糊 28px」，滑到 24% / 40px 仍显示旧值；现在实时显示「当前 24% / 40px · 开启」，「恢复默认」按钮 hint 明确 48% / 28px。
  - 自检新增无噪点（无 `--dsh-glass-noise` / `feTurbulence` / `background-blend-mode`）与深/浅场景对齐预览的断言；单层结构、无 Markdown 选择器、token 混色断言保留。实测 Dracula / 默认深色下实际聊天窗口与预览均为干净蓝紫青玻璃；Markdown 抽查元素计算样式在开/关前后一致。

## 0.9.62 — 2026-12-22

- **`dsh-glass-theme` 0.1.1：重做为「整窗一整块毛玻璃」**（废弃 0.1.0 的分模块玻璃方案；用户反馈分模块交界难看）。
  - 整窗只保留**一层**毛玻璃：整个应用外框（`_frame:has(> _sidebarCol)`）是唯一带 `backdrop-filter`、底色、噪点、斜向高光与 inset 亮边的表面；背景为深/浅两套柔和蓝紫青暖环境光场。
  - 左侧栏、右侧栏、顶栏、底部面板、中央会话根节点、输入区全部透明，只用 1px hairline 分隔；移除各模块自己的模糊、圆角玻璃条、玻璃边框与厚阴影，消除交界接缝。
  - 输入卡片、`newSession`、pane 卡片改为极淡同色内嵌底色 + hairline（无 blur、无独立玻璃阴影）；仅菜单/对话框/设置窗口保留同家族更浓一档的浮层玻璃。
  - 设置页改为「启用整窗毛玻璃」「玻璃浓度」（24–85%，默认 48%）、「整窗模糊强度」（6–40px，默认 28px）、「整窗预览」；偏好键与默认开启行为不变（localStorage + cookie）。
  - 自检改为单层结构断言：仅 app frame 带 blur/sheen/noise，模块无自己的 blur/sheen/noise，侧栏透明；仍校验无 Markdown 选择器、不覆盖墨色 token、设置注册、持久化与卸载。实测开/关前后 Markdown 抽查元素计算样式一致；Dracula 深色 / Paper 浅色整窗效果通过。

## 0.9.61 — 2026-12-22

- **新增 `dsh-glass-theme` 0.1.0：毛玻璃框架主题（仅材质，不定义配色）**
  - 侧栏、右侧栏、顶栏、输入卡片、面板卡片、菜单/弹层与设置窗口变为半透明磨砂玻璃：`color-mix` 从当前 `--dsw-alias-bg-layer-*` token 混出玻璃底色，`backdrop-filter` 模糊，叠加细噪点、斜向高光、亮边与内阴影；画布增加蓝紫青柔和环境光，深/浅配色各自适配。**没有任何 Markdown / 消息正文选择器**，不覆盖 `--dsw-alias-label-*` 墨色 token，可与 `dsh-color-style` 十套配色任意组合。
  - 设置 → 新增「毛玻璃主题」独立分区（配色方案之后）：启用开关、玻璃不透明度 30–95%（默认 62%）、模糊强度 6–40px（默认 22px）、实时材质预览、恢复默认；偏好 localStorage + cookie 双写（跨本地端口），默认开启，关闭即移除属性与样式表。
  - 模块目录 / Loader 行 / README / INSTALL / 安装进度内置快照与测试计数同步到 **15 个模块（默认 12 个）**；新增 `dsh-glass-theme/tests/selfcheck.cjs` 并纳入 `npm run verify` 与 GitHub Actions；模块默认启用、推荐搭配 `color-style`（可选）。

## 0.9.60 — 2026-12-21

- **ws-recency 0.27.6：修复「通用设置 → 历史折叠天数」标题/说明被压成竖排的问题**
  - 原因：`.wsr-setRow` 是单行 flex，`.wsr-setText` 没有分配伸缩宽度，而 `.wsr-controls` 是一大块 `flex:none` 的按钮 + 输入框 + 复选框长文案；窄设置栏里文字块被压到最小内容宽度，中文标题与说明变成一字一行。
  - 修复：设置行允许换行（`flex-wrap:wrap`、`align-items:flex-start`）；文字块 `flex:1 1 240px;min-width:0` 占满可用宽度；控件区可换行并在空间不足时整体落到下一行（`flex-wrap:wrap;flex:0 1 auto;max-width:100%`），复选框标签 `min-width:0;max-width:100%`。三个设置行（折叠、置顶、参数归因）统一受益。
  - 真实 DSH 验证：设置 → 通用设置中「历史折叠天数」标题/说明现在横向完整显示（530px 宽），下方为 `− 3 + ☑ 运行中 / 等待处理…` 控件行；「置顶的工作区」「把工具参数计入主 agent」排版正常。selfcheck / handoff 通过。

## 0.9.59 — 2026-12-21

- **ws-recency 0.27.5：修复当前会话豁免在真实 DOM 包裹层下不生效**
  - 0.27.4 已把当前选中会话加入无条件豁免，但真实侧栏中 `foldRows` 拿到的往往是**包裹行**（`data-row-key="session:…"` 在内层，外层才挂 `data-wsr-hidden`）；`isSelectedRow` 之前只读包裹层自身的 `aria-selected`，所以选中旧会话后仍可能被折回历史。
  - 现在 `isSelectedRow` 同时检查包裹层自身及其后代 `[aria-selected="true"]`（与 `isUnreadRow` 的写法一致）；`MutationObserver` 已监听 `aria-selected`，点击切换会话即重算。
  - selfcheck 新增「`aria-selected` 在后代节点时当前会话不折叠」用例；真实 DSH + `keepActive=false` + `foldDays=1` 实测：选中超期会话后收起历史，该会话保持可见、折叠控件消失；切到别的会话后才恢复折叠。

## 0.9.58 — 2026-12-21

- **ws-recency 0.27.4：当前选中的会话永不历史折叠（用户反馈）**
  - 场景：旧会话完成未读（变绿）时不会被折叠；点进去读过之后不再是未读，若它还超过 `foldDays`，旧逻辑会在「保持活跃」关闭时把它折回历史区，用户就找不到当前会话所在的工作区。
  - 现在 `foldRows` 的豁免为 **`未读 || 当前选中（aria-selected）|| (keepActive && 运行中/等待处理)`**：当前会话与未读一样**无条件永不折叠**；切到别的会话后，旧会话恢复按时间折叠。`MutationObserver` 已监听 `aria-selected`，切换选中时立即重算。
  - 设置项文案改为「运行中 / 等待处理的会话也不折叠（当前会话与未读始终保留）」；README 与 modules 说明同步。`keepActive` 开关只再控制运行中/等待处理的额外豁免。
  - 测试：`dsh-ws-recency` selfcheck 新增「keepActive 关闭时当前选中会话不折叠、取消选中后恢复折叠」及完成未读/等待交互/异常三种未读状态永不折叠的断言；修复 selfcheck 的 react stub 缺少 `useRef`（原先在搜索页测试处崩溃）。selfcheck + handoff 均通过，并加入根 `verify` 与 GitHub Actions。

## 0.9.57 — 2026-12-21

- **DSH 0.3.0-rc.4 升级：官方 sidechat 插件从 0.3.0-rc.3 升到 0.3.0-rc.4，Scher 14 子插件兼容性复核**
  - 升级 profile：`@deepseek-ai/dsh-client-ui-sidechat` 0.3.0-rc.3 → 0.3.0-rc.4（rc.3 的 peerDependencies 要求精确 rc.3，在 rc.4 下被判定 `incompatible-version` 并跳过，`ui-sidechat` 行不加载；这是侧边对话不可用的原因）。
  - 升级后实测：右侧「侧边对话」成功创建并打开 tab（`Side conversation` / `Side conversation (1)`），显示继承历史，可输入；关闭 tab 正常；无功能报错。
  - 兼容性复核：DSH 内置包均为 rc.4；Scher 0.9.56 的 14 个子插件 `engines.dsh` 全部接受 rc.4（13 个启用行 active；ComfyUI 由 profile 显式关闭，非版本拒绝）；rc.3→rc.4 无升级指南条目；Scher 自检、便笺 65 项（62 通过 + 3 个真实 Electron E2E 默认跳过）、sch-skills 47 项、安装进度 6 项测试通过；页面冒烟无插件 JS 报错。此次只升级官方 sidechat 依赖并更新文档，不改 Scher 插件代码；profile 中旧的官方 plugin-market 0.2.1-alpha.4 依赖仍停用，未在本次清理。

## 0.9.56 — 2026-12-20

- **修复 better-sidebar「侧边对话」总是提示“先在主会话发一条消息”（环境兼容性）**
  - 根因：本机 profile 里的官方插件 `@deepseek-ai/dsh-client-ui-sidechat` 停在 **0.2.3-alpha.3**（旧版只注册 `sidechat` tab，不挂 `remote.sidechat`），而配置的 `dsh-better-sidebar` 0.35.1 已按 DSH 0.3 的新接口调用 `remote.sidechat.fork`；`forkOfficialSidechat` 抛 `the official side conversation API is unavailable`，`Guide.tsx` 的通用 catch 把**任何** fork 失败都显示为 `sideChatNeedsTurn`（“先在主会话发一条消息，再开启侧边对话”），所以与左侧是否说过话无关。
  - 已把本地 desktop profile 的 `@deepseek-ai/dsh-client-ui-sidechat` 升级到与 DSH 0.3.0-rc.3 匹配的 **0.3.0-rc.3**（同时保留 `dsh-better-sidebar` 0.35.1），刷新页面后实测「侧边对话」正常创建并打开：继承来源历史、右侧栏显示「Side conversation / 以上为继承的历史消息」、可继续输入；不再是误报。
  - 文档新增官方 sidechat 插件与 DSH 版本匹配/排查说明（旧版 `0.2.3-alpha.3` 会触发此误报）。本项为 profile 依赖升级 + 文档，不改便笺数据、会话内容或 Scher 插件代码。

## 0.9.55 — 2026-12-18

- **便笺 0.2.3：修复新建/编辑时几秒后光标丢失、输入被清空（用户反馈）**
  - 根因：桌面便笺每 2.5 秒轮询桌面状态时无条件通知订阅者，导致编辑页 DOM 每隔约 2.5 秒重建；新便笺草稿只在 DOM 中，重建后回到空值 → 光标丢失、文字回到浅灰 placeholder。
  - 修复：轮询结果未变化时不发通知；编辑视图期间忽略后台 store 通知、不重建编辑器 DOM（仅被编辑的已有便笺被删除时退出）。标题/正文输入在等待期间保持不变。
  - 回归：新增“桌面轮询未变化不触发通知”测试；便笺测试 **65 项（62 通过 + 3 个真实 Electron E2E 默认跳过；`DSH_TIPS_E2E=1` 3/3 通过）**；真实 DSH 实测编辑框等待 6.5 秒后焦点和文本均保留、可继续追加。

## 0.9.54 — 2026-12-18

- **便笺 0.2.2：修复全文模式无法拖动桌面窗（用户反馈）**
  - 之前只有紧凑标题卡能拖；全文模式的标题栏用 Electron 原生 `-webkit-app-region: drag`，嵌在 `no-drag` 玻璃卡片里时拖不动。现在标题/全文两种模式统一走自定义标题栏拖动（5px 阈值；全文仅标题栏可拖，正文仍可正常选择；grab/grabbing 光标；拖动后 x/y 写回 `desktop.json`）。
  - 真实鼠标实测：紧凑卡展开全文 380×460 后按住标题栏拖动，窗口 (1540,46)→(1607,117)，`desktop.json` 同步；紧凑模式拖动保持正常。E2E 新增全文标题栏拖动状态回归。
  - 便笺测试仍 **64 项（61 通过 + 3 个真实 Electron E2E 默认跳过；`DSH_TIPS_E2E=1` 3/3 通过）**。

## 0.9.53 — 2026-12-18

- **便笺 0.2.1：桌面便笺默认改成“只显示标题”的小卡片（用户反馈）**
  - 新钉到桌面的便笺默认 **340×140 只标题模式**（`mode:'title'`），像 DSH 左侧卡片；不再一打开就 380×460 全文。
  - 卡片底部新增 **`标题 ⇄ 全文` 左右滑动开关**（`role=switch`，可点击/键盘）：左=只标题、右=全文；**点击紧凑卡片/标题也会展开全文**并记住模式；全文模式点正文不误收起，用开关切回。编辑时开关禁用，紧凑模式编辑按钮隐藏（展开后再编辑）；compact 下 pin/关闭/磨砂透明度滑杆仍可用。
  - 两种模式分别记住尺寸（`titleWidth/titleHeight` 默认 340×140，最小 300×124；`fullWidth/fullHeight` 默认 380×460，最小 300×240）；旧 `desktop.json` 的 width/height 迁移为 full 尺寸、mode 缺省 title。
  - 测试：便笺 **64 项（61 通过 + 3 个真实 Electron E2E 默认跳过；`DSH_TIPS_E2E=1` 3/3 通过）**；新增覆盖默认 compact、点击展开、开关切回、两模式 resize 记忆、编辑时开关禁用、compact 下 pin/透明度/close、重启恢复与旧 state 迁移。

## 0.9.52 — 2026-12-18

- **便笺 0.2.0：钉到桌面的置顶磨砂玻璃便笺**
  - 卡片右上角与详情页新增「钉到桌面」：每条便笺一个无边框透明小窗，可拖动、可缩放；按需启动一个独立 Electron Helper（一进程多窗），默认置顶（📌 pin 可切换），关闭只取消桌面显示、不删便笺。
  - **半透明磨砂玻璃**：六种便笺色系的半透明 tint + 磨砂噪点 + 高光/亮边/阴影/圆角；窗口底部有 30%–95% 透明度滑杆（默认 68%），实时生效并按便笺持久化。Windows 10 上使用 CSS 磨砂叠层（不依赖 Win11 原生 acrylic）；正文 Markdown 仍支持表格等现有语法。
  - 桌面窗内支持编辑标题/正文（同一 Host notes store，保留原子写/备份；外部改动有冲突提示）；位置/尺寸/pin/透明度/打开集合存 `$DSH_HOME/dsh-tips/desktop.json`，不改 `notes.json`；DSH 重启恢复、删除便笺自动关窗、Host 退出或被杀 Helper 自动退出。
  - 按需复用 `$DSH_HOME/electron`（与 dsh-pet 共用的 Electron 45.5.0 缓存；缺失时下载）；无图形环境隐藏入口或返回可读错误；首次使用桌面窗可能需要等待 Electron 下载。
  - 测试：便笺 63 项（60 通过 + 3 个真实 Electron E2E 默认跳过；`DSH_TIPS_E2E=1` 时 3/3 通过）；现有便笺数据/备份语义不变。

## 0.9.51 — 2026-12-17

- **修复 GitHub Actions `verify-install / verify` 在 sch-skills 测试步骤失败**：
  - 根因（已复现）：workflow 从未运行依赖安装；`verify-install` 与 dsh-tips 测试不依赖第三方包，但新增的 sch-skills 测试会 `import 'tar'` / `'yaml'`，裸 checkout 没有 `node_modules`，测试以 `ERR_MODULE_NOT_FOUND: Cannot find package 'tar'` 失败（14 pass / 2 fail，步骤退出 1）。这不是版本/API 接口问题，也不阻塞用户从 GitHub 安装：DSH 安装时会自己 `pnpm install`，不会运行 GitHub Actions。
  - 修复 workflow：加 `pnpm/action-setup@v4` + `pnpm install --ignore-scripts --frozen-lockfile` 后再跑测试。
  - 另外在 WSL Ubuntu + Node 22.22.2 复现时发现 `fetchBytes` 的定时器 `.unref()` 会让 mock `Response` 流测试在 Node 22 下被 `cancelledByParent`（本地 Windows 是 Node 24 所以没暴露）；已同步修复：移除 `timer.unref()`，`finally` 仍清理定时器，超时取消逻辑不变。sch-skills 0.2.1。
  - 验证：安装依赖后 Node 22 下 dsh-tips 24、sch-skills 47、安装进度助手 6 项全部通过；CI 保留 Node 22 以持续覆盖该运行时。

## 0.9.50 — 2026-12-17

- **安装进度播报（Agent 代装流程）**：之前 Agent 从 GitHub 安装时可能长时间不发言，用户以为卡住。
  - 新增 `scripts/install-progress.mjs`（零依赖 CLI）+ 6 项测试：`begin` → `prepared` → 每启用一个模块一次 `next` → `finish`，每次输出带 Unicode 进度条（`进度 [███░░░░░░░] 3/12`）的短消息，可直接发到对话。开始装依赖前若没有本地 checkout，只需下载这一个脚本即可（本地无 `modules.json` 时使用内置模块快照，测试会与仓库目录同步）。
  - `begin` 会在安装前说明拉取 GitHub/依赖约需 1–3 分钟且可能无新输出，不属于卡死；`prepared` 在依赖装好后立即发出；之后每成功启用一个模块就发一条「✅ 某模块已安装并启用」，最后发完成消息；不再静默到最后。
  - `INSTALL.md` 重写为进度优先的 Agent 流程：先问完模块选择，`begin` 后 `install_bundle enabled=false`、`prepared`，`set_bundle true` 后关闭全部 14 行，再按 `modules.json` 顺序逐个 `set_plugin enabled=true` 并逐条 `next` 播报；新增 `AGENTS.md` 强调此约定，README 同步。
  - 更新已有安装时不重跑选择器，用 `begin --modules <当前启用>` 播报；直接在最左边 Plugins 页 Add plugin 时由 DSH 自己的界面显示进度（对话播报只适用于 Agent 代装）。
- 顺带补上 INSTALL.md 模块/行对照表里漏掉的 `terminal-keys` 行；测试合计：便笺 24 + sch-skills 47 + 安装进度 6。

## 0.9.49 — 2026-12-17

- **sch-skills 0.2.0：内置目录新增 3 个自带技能**
  - `ela-widget-tools`：上游 [Liniyous/ElaWidgetTools](https://github.com/Liniyous/ElaWidgetTools) 是 Qt Widgets 的 Fluent 组件库（没有 SKILL.md）；本仓库 `skills/ela-widget-tools/SKILL.md` 提供控件选型、CMake 集成、构建与排错指引，卡片保留原项目 GitHub 链接。
  - `liquidglass`：上游 [dilmurod3037729-max/liquidglass](https://github.com/dilmurod3037729-max/liquidglass) 是 Web/Qt/Windows 液态玻璃图形库（没有 SKILL.md）；本仓库 `skills/liquidglass/SKILL.md` 提供平台选择、Web/PySide6/原生集成指引与原项目链接。
  - `ppt-master`：直接安装上游 [hugohe3/ppt-master](https://github.com/hugohe3/ppt-master) 的 `skills/ppt-master`（v7.2.0，约 1.3 万文件 / 39 MB；含模板库与脚本）。
- **sch-skills 扩展**：目录条目支持 `homepage`（原项目链接，卡片显示「原项目 GitHub」）与 `large`（可信内置大型技能）；`large` 安装/更新/覆盖确认使用扩展上限（20,000 文件、单文件 8 MB、总计 96 MB、下载 96 MB、解压流 160 MB），默认限制不变（200 文件 / 8 MB 等）。实测三项均可从目录安装，`ppt-master` 大型安装约 20 秒、更新约 48 秒；sch-skills 测试 47 项通过。
- 打开「技能」页面时自动刷新一次内置目录，离线回退本地缓存；避免旧缓存让新条目看不到。
- 独立仓库 [sch-skills](https://github.com/abuluoshuai/sch-skills) 同步发布 0.2.0（commit `e498c5e`）；`DSH-Scher` 内置副本同步，模块版本 0.2.0。

## 0.9.48 — 2026-12-17

- **新增第 14 个子插件 `sch-skills` 0.1.0（技能管理，默认开启）**：
  - 左上角「技能」主面板，卡片显示已安装 / 可安装技能的 name、简介与 GitHub 链接；支持安装 / 更新 / 删除。
  - 内置目录来自独立仓库 [abuluoshuai/sch-skills](https://github.com/abuluoshuai/sch-skills) 的 `catalog.json`（raw 拉取 + 缓存 + 离线回退；预置一个 `sch-skills-guide` 使用指南示例，可继续添加喜欢的链接）。
  - 支持添加自己的 GitHub 链接（公开仓库 tar.gz 安全解压、整目录安装）或直接粘贴 / 选择 `skill.md`。
  - 技能装到 `$DSH_HOME/skills`，由 DSH 自带 `skill`/`ui-skill` 与会话预设里的 `skill-filesystem`/`tool-skill` 发现和调用；`standard`/创造/PTC 生效，`chat`/`minimal` 不加载 skill。
  - 新增依赖 `tar`；状态、缓存、备份在 `$DSH_HOME/sch-skills/`；覆盖/更新/删除前备份，检测本地修改并拒绝静默覆盖，保留名（`computer-use`、`dsh-doc`、`dsh-upgrade-plugin`）与项目同名技能优先级会提示。
  - 新增 `plugins/sch-skills/tests/`、CI 测试与 Host API `/api/sch-skills/*`；独立仓库 https://github.com/abuluoshuai/sch-skills 同版发布。
- **DSH 0.3.0-rc.3 兼容性审计**：
  - 当前 profile 中既有 13 行均可加载（12 行 active；ComfyUI 为 profile 显式关闭，审计时临时启用成功加载后已恢复关闭；非版本/API 拒绝）；全部 `engines.dsh` 接受 `0.3.0-rc.3`。
  - 升级指南 v0.3.0-rc.2 的变更只涉及 CUA 与聊天默认工具，未触及 Scher 使用的接口；`dsh-remote` 的远程 skill provider 在 rc.3 下仍按 rank 90/190/380/480 工作。
  - 唯一优先级变化：DSH 内置 `computer-use` skill（rank 250）压过用户/自定义目录同名技能（300/400），项目 `.dsh/skills`（100）仍优先；sch-skills 已在安装与页面提示中处理。

## 0.9.47 — 2026-12-17

- **GitHub 直接安装可靠性**：
  - 在干净的 DSH web profile 中仅从 GitHub 安装本仓库并启动验证：批准 `cpu-features`、`ssh2` 构建后依赖安装成功，Scher 13 行正常加载，便笺、表格与现有数据正常。
  - README 新增「从 GitHub 安装（其他机器）」：仓库地址、构建批准（`cpu-features`/`ssh2`，`ssh2` native 为可选）、安装后默认启用全部 13 行及建议关闭的重模块、重启/验证步骤；INSTALL 补充实际 `pendingBuilds` 与直接安装说明。
  - 新增 `scripts/verify-install.mjs` 与 GitHub Actions：检查 Loader 行/模块/插件入口/版本一致、运行文件已被 git 跟踪、嵌套 `.gitignore` 未误忽略运行产物；每次 push 自动运行。
  - 依赖说明更正：GitHub/DSH 安装会自动装依赖，无需预先 clone 或 `pnpm install`；本地开发安装时的构建拦截处理已补充。
- 本次无插件运行时代码变更，`dsh-tips` 仍为 0.1.3。

## 0.9.46 — 2026-12-17

- **`dsh-tips` 0.1.3：修复表格“没有线”与热更新旧样式残留**：
  - 0.1.2 的表格 CSS 在新页面里本来生效；问题出现在 HMR/热更新后旧 `<style id="dsh-tips-style">` 残留、新渲染逻辑配旧样式。现在 `ensureStyle()` 发现旧样式表会原地替换，并在模块加载时立即刷新，HMR 后无需重挂载也能拿到新 CSS。
  - 表格网格线加强：外框、表头底色、表头底边、列间竖线、行分隔线；表头加粗、偶数行浅底，粉/黄/绿等彩色背景下都清晰可见。
  - 新增 1 项样式刷新测试，`dsh-tips` 测试共 **24 / 24** 通过；`modules.json` 中 `dsh-tips` 版本升至 0.1.3。

## 0.9.45 — 2026-12-17

- **`dsh-tips` 0.1.2：Markdown 表格渲染补全**：
  - GFM 表格：外侧竖线可省略（`1|2|3` + `-|-|-` + `a|b|c` 渲染为 3 列表格）、列对齐、单元格内粗体/斜体/行内代码/链接/删除线、转义竖线 `\|`、行内代码中的竖线。
  - 补充 `h4`–`h6`、分割线、删除线、`~~~` 代码围栏；表格带深色边框与横向滚动，窄侧栏不撑破布局。
  - 只改变渲染，不改写便笺原文；已有便笺（含本次反馈的表格笔记）重启后直接按表格显示。
  - Markdown 测试新增 2 项，`dsh-tips` 测试共 **23 / 23** 通过；`modules.json` 中 `dsh-tips` 版本升至 0.1.2。

## 0.9.44 — 2026-12-17

- **升级/重装 Scher 不再影响已有便笺（`dsh-tips` 0.1.1）**：
  - 便笺数据固定在 `$DSH_HOME/dsh-tips/notes.json`，位于插件/Scher 安装目录之外；更新或重装 Scher 只替换程序文件，不删除、不改写这份数据。
  - Host 每次启动后的第一次写入，会先把启动时读到的文件复制为 `notes.json.bak`（同进程内不轮换）；升级或误操作后可回退。
  - 读取兼容旧数据：缺正文/标题/时间戳的便笺仍可打开；未来版本新增的背景色键原样保留（当前按默认色显示），不会让整面墙报错。
  - 数据版本高于当前支持版本时拒绝读写并保持原文件不变，避免旧版覆盖新版数据。
  - 新增 3 项升级安全测试，`dsh-tips` 测试共 **21 / 21** 通过；`modules.json` 中 `dsh-tips` 版本升至 0.1.1。

## 0.9.43 — 2026-12-16

- **新增 `dsh-tips` 0.1.0（便笺）子插件，安装 Scher 时默认开启**：
  - 便笺墙：4 列小卡（窄容器自动 2 列），平时只显示标题、颜色、时间，点开看 Markdown 详情（标题/列表/任务清单/引用/代码块/链接；原始 HTML 转义，不执行）；
  - 新建、编辑（Markdown 工具栏）、删除（二次确认），六种背景色（靛紫/暖黄/薄荷/樱粉/天蓝/石墨）；
  - 三处入口共用同一份数据：左上角导航「便笺」主面板、better-sidebar 右侧栏与底栏的 `+` 菜单「便笺」标签（不固定占用底栏）；
  - Host 数据存 `$DSH_HOME/dsh-tips/notes.json`（原子写入、写入串行化），HTTP 接口挂在 `/api/dsh-tips`；
  - 作为 `plugins/dsh-tips/` 子插件并入，Loader 行 `id: dsh-tips` 排在 `dsh-remote` 之后、`dsh-pet` 之前（位于 `better-sidebar` 之后）；`modules.json` 新增模块，`defaultSelected: true`，推荐与 `better-sidebar` 同装（不装它时主面板仍可用，仅缺右侧栏/底栏标签）；
  - 源码随包保留（`lib/`、`client.js`、`tests/`、`docs/`、`design/`）；README / INSTALL / modules 的模块数同步为 13，并补齐根 patch 顶部行 id 列表。

## 0.9.42 — 2026-12-16

- **dsh-color-style 0.8.5**：停留在插件/待办等主面板时完成的会话保持「完成未读」绿色背景；回到该会话后清除。原因：主面板保留 mainView 绑定，宿主把完成自动记为已读；现通过 `layout.panelInfo.activePanelId` 识别主面板并在 running→idle 时用 `sessionStatus.mark(id,true)` 写回未读。


## 0.9.41 — 2026-12-16

- **dsh-terminal-keys 0.1.2**：不声明不存在的 `@deepseek-ai/dsh-client-shortcuts` client 包依赖；插件仅通过 `inject: ["shortcuts"]` 等待核心快捷键服务，避免 client 模块加载失败。

## 0.9.40 — 2026-12-16

- **dsh-terminal-keys 0.1.1**：每次同步都重新确认终端焦点期间的 `recording(true)`，避免快捷键录制编辑器结束并清掉 recording 后、焦点仍回到终端时应用快捷键重新抢占按键；版本清理。

## 0.9.39 — 2026-12-16

- **新增 `dsh-terminal-keys` 0.1.0（终端焦点快捷键保护）**：
  - 当键盘焦点位于 `.xterm` 终端内时，调用公开的 `ctx.shortcuts.recording(true)` 暂停 DSH Desktop 的原生快捷键拦截和菜单快捷键；
  - 让 `Ctrl+C`（SIGINT）、`Ctrl+R`、`Ctrl+W`、`Ctrl+Z` 等按键真正进入终端 PTY，覆盖侧边栏、底部工作台、本机/远程/多平台远程终端；
  - 焦点离开终端立即恢复；快捷键录制编辑器打开时不会覆盖其录制状态；
  - Web/Linux Web 无需该机制。

## 0.9.38 — 2026-12-16

- **dsh-remote 1.6.15**：X11 转发默认开启，无需额外配置：
  - `remote ssh` 终端默认带 `-X`（取消勾选或显式 `x11Forward:false` 可关闭）；
  - 本机 `DISPLAY` 默认取机器设置 → DSH 进程环境 → `127.0.0.1:0.0`；
  - `x11Trusted` 默认仍为 false（-X）；需要 `-Y` 时再开「信任 X11」；
  - 新机器和缺少 `x11Forward` 字段的旧机器记录都按默认开启处理。

## 0.9.37 — 2026-12-16

- **修复 better-sidebar 安装后缺少 `lib/`**：移除从上游带入的 `plugins/dsh-better-sidebar/.gitignore`（它忽略了 `lib/`，pnpm/GitHub 打包时会把运行产物排除）；
- 补齐 X11 转发的发布文档说明。

## 0.9.36 — 2026-12-16

- **dsh-remote 1.6.14：恢复本地 X11 转发**：
  - 该定制在 1.2.1 上游同步时丢失；现从 Scher 0.8.0 的 1.1.2/1.2.1 实现移植回当前的 1.6.x 终端链路；
  - 机器设置恢复 `X11 转发（ssh -X）` / `信任 X11（ssh -Y）` / `X11 DISPLAY` 字段（`x11Forward` / `x11Trusted` / `x11Display`）；
  - `remote ssh` launcher 在同一次 ssh 调用上带 `-X`/`-Y`，为子进程设置本机 `DISPLAY`；
  - 恢复 WSLg 的远端 /tmp/.X11-unix DISPLAY 自动发现；
  - 仅影响 `remote ssh` 终端；普通远程工作区与文件/端口转发不受影响。

## 0.9.35 — 2026-12-15

- **DSH 0.3 兼容清单补全**：
  - `dsh-remote` 1.6.13：补 `engines.dsh`，把 `dsh.engines.dsh` 和 peerDependencies 扩到 0.3.0-rc.1+；
  - `dsh-offwork-countdown` 0.2.6、`@xmanrui/dsh-im` 5.14.2、`dsh-comfyui-workspace` 0.7.1、`dsh-feishu-notify` 0.2.1、`dsh-system-monitor` 0.2.1：补 `engines.dsh`；
  - `dsh-ws-recency` 0.27.3：`sessionController.list()` 按 DSH 0.3 签名传 `({}, signal)`，恢复/移动会话后的侧栏公告不再退回最小 summary；
- `modules.json` 版本同步。

## 0.9.34 — 2026-12-15

- **第三方子插件源码纳入 Scher**：
  - `dsh-better-sidebar`：加入 `src/`、`tests/`、`scripts/`、`detail/`、`tsdown.config.ts`、`tsconfig*.json`、`pnpm-lock.yaml` 等源码/构建配置；
  - `@xmanrui/dsh-im`：加入 `src/`、`plugin-src/`、`scripts/`、`docs/`；
  - `dsh-ws-recency`：加入 `tests/`、`tools/`；其余第三方插件的 plain JS 源码原本已在 `lib/` 或包根目录；
  - `dsh-pet`、`global-todo`、`remote`、`offwork-countdown` 保持源码随包；
- `modules.json` / `README.md` 的版本号同步到实际安装版本（better-sidebar 0.35.1、dsh-pet 0.4.14、dsh-im 5.14.1、color-style 0.8.4、global-todo 0.24.4、ws-recency 0.27.2、countdown 0.2.5）；
- README 新增「源码与构建产物」说明。

## 0.9.33 — 2026-12-15

- **dsh-pet 0.4.14**：补充 `engines.dsh`（`>=0.3.0-rc.1 <0.4.0`），修复内网安装时被判定不支持 DSH 0.3.0-rc.2 的问题。
- **better-sidebar 源码同步**：`DSH-better-sidebar` 的 `main` 分支已更新到 0.35.1（含上游 foldSurface 迁移与 DSH 0.3 适配），不再保留 0.32.x 的 `@deepseek-ai/dsh-session/surface` 旧接口。

## 0.9.32 — 2026-12-15

- **dsh-im 5.14.1**：
  - 修复 DSH 0.3 下飞书/微信等渠道初始化失败（`feishu-startup-failed`）：5.10.0 仍读取已移除的 `session/modelCatalog`，5.13.0 起改用 DSH 0.3 模型控制器；
  - 新增飞书 WebSocket 半开连接自动重连（5.13.0，#697）；
  - `@tencent-connect/qqbot-nodejs` 升至 1.1.0。

## 0.9.31 — 2026-12-15

- **color-style 0.8.4**：修复 DSH 0.3 / Cordis 4.2 下 `uiSession.sessionStatus` 未注入导致会话状态色全部失效（工作中波浪扫光、完成未读、等待交互、异常）的问题；当前会话边框保留。

## 0.9.30 — 2026-12-14

- **better-sidebar 0.35.1（DSH 0.3 支持）**：
  - 合并上游 0.35.1，peerDependencies / engines.dsh 支持 DSH 0.3.0-rc.2；
  - 保留自定义底部终端 Shell 选择器（含 remote ssh）与双列分屏按钮；
  - 旧 20 个 locale 文件按上游删除，自定义 3 个文案键迁入新 locales 目录；
  - 154 项 core 测试、typecheck、build 通过。

## 0.9.29 — 2026-12-14

- **dsh-pet 余额启动竞态**：DSH 重启早期账号服务尚未恢复授权时，`deepseek-account` 的「账号未登录」自动延迟 4 秒重试一次，避免启动即告警。

## 0.9.28 — 2026-12-14

- **DSH 0.3.0-rc.2 适配与插件更新**：
  - global-todo：移植上游 0.23.8 的 Cordis 4.2 `ctx.root` 修复（先读 `Symbol.for('cordis.root')`，旧属性加保护），保留自定义 0.24.x 功能；引擎扩到 `<0.4.0`（0.24.4）；
  - color-style：保留自定义配色/状态/任务栏闪烁，引擎扩到 `<0.4.0`（0.8.3）；
  - ws-recency：保留自定义工作区拖拽置顶，引擎扩到 `<0.4.0`（0.27.2）；上游 0.38.1 仍未声明 DSH 0.3，未强行合并 52 个上游提交；
  - dsh-pet 继续兼容 DSH 0.3。

## 0.9.27 — 2026-12-14

- **dsh-pet 兼容 DSH 0.3**：
  - `peerDependencies` 的 DSH 包范围扩到 `^0.2.0-rc.1 || ^0.3.0-rc.1`；
  - Cordis 接受 `^4.1.0`（当前 4.2.0），React 接受 18/19；
  - Scher `engines.dsh` 扩到 `<0.4.0`；
  - 兼容表加入 `0.3.0-rc.1`。

## 0.9.26 — 2026-12-09

- **dsh-pet 监工**：过期待办气泡加前缀「已过期：」；网页 overlay 与桌面 helper 同步。

## 0.9.25 — 2026-12-09

- **dsh-pet 监工空清单文案**：改为「全都干完啦！开始炫大白饭！」。

## 0.9.24 — 2026-12-09

- **dsh-pet 监工提醒范围最终确定**：
  - 只纳入未完成且有 `dueAt` 的待办；无截止时间不提示、不兜底；
  - 所有过期项先提醒，按到期日从早到晚；
  - 无论是否有过期项，都额外提醒最近到期日当天的全部未完成待办；
  - 没有可提醒项时显示「全都干完啦，真开心！」。

## 0.9.23 — 2026-12-09

- **dsh-pet 监工范围与首轮反馈**：
  - 纳入全部未完成状态（含「未开始」open），排除 done / archived；
  - 先提醒所有过期项（按到期日从早到晚），再提醒最近到期日的同一天条目；
  - 若所有待办都没有截止时间，退化为按优先级提醒全部未完成项，避免开启后完全没反应；
  - 开启监工立即执行第一轮；空清单显示「监工中：暂无可提醒待办」。

## 0.9.22 — 2026-12-09

- **dsh-pet「监工」桌面端补齐**：
  - 桌面透明窗右键一级菜单同样有「监工 / 停止监工」；
  - 新增宿主路由 `GET /dsh-pet-7340/supervisor/todos`，服务端读取 `$DSH_HOME/global-todo/todos.json`，网页与桌面 helper 共用；
  - 桌面 helper 不再直接跨域请求 `/api/global-todo/list`；
  - 保持 5 秒/2 秒/10 分钟与优先级颜色规则。

## 0.9.21 — 2026-12-09

- **dsh-pet「监工」菜单**：
  - 右键一级菜单新增「监工 / 停止监工」；
  - 开启后暂停会话工作状态气泡（不显示进度），改为周期播报全局待办；
  - 取未完成且有截止时间的待办，按最近截止日筛出同一天的全部条目，再按紧急/高/普通/低排序；
  - 每 10 分钟一轮，每条显示 5 秒、间隔 2 秒；文字颜色：紧急红、高橙、普通蓝、低灰；
  - 待办数据来自 `GET /api/global-todo/list?status=active`。

## 0.9.20 — 2026-12-09

- **dsh-pet 默认显示方式**：
  - `pets[0].display` 默认从 `both` 改为 `desktop`（仅桌面透明窗，单显示器只出现一只）；
  - `confineToScreen` 默认从 `false` 改为 `true`：抛掷和自主漫游锁定在当前屏幕，不跨显示器。

## 0.9.19 — 2026-12-09

- **dsh-pet 改为 Scher 子插件行**：
  - 移除 vendored `dsh-pet` 的 `dsh.bundle.patch` 元数据与 `cordis.patch.yml`；
  - 只由 Scher 根 patch 的 `dsh-pet` 行挂载，插件管理页不再显示成独立 bundle；
  - 在 Scher 的模块/行列表里开关；默认仍为启用；
  - 署名与素材许可不变（见 `plugins/dsh-pet/ATTRIBUTION.md`）。

## 0.9.18 — 2026-12-09

- **集成 dsh-pet 0.4.13（默认启用）**：
  - 源码/运行产物/动画素材来自 PC2005-cloud/dsh-pet 的 `dsh-pet/dsh-pet` 包；
  - 新增 Loader 行 `dsh-pet`，默认启用；模块目录 `pet` 默认选中；
  - 第三方运行依赖加入仓库 `package.json`（edge-tts、Anthropic SDK、Electron downloader、openai、zod）；
  - 署名：作者 PC2005-cloud，代码 MIT，素材 CC BY-NC-SA 4.0（禁止商用），公开二创/整合保留
    https://github.com/PC2005-cloud/dsh-pet；详情见 `plugins/dsh-pet/ATTRIBUTION.md`。
- 插件行数 10 → 11；README / INSTALL / modules.json 同步。

## 0.9.17 — 2026-12-09

- **默认选项（安装流程）**：
  - `im`、`feishu-notify`、`comfyui` 默认不启用；
  - 新增 `select-modules apply --modules defaults` 默认预设；
  - **只影响首次安装**：更新 bundle 不重写 profile 里的模块选择，已有用户配置保持不变；
  - Loader 行保持启用以兼容升级，不在 bundle 层强制 disabled。
- **IDE 模式（dsh-remote 1.6.12）**：
  - IDE 模式按钮默认隐藏，布局默认仍为关闭；
  - 需要时在 dsh-remote 设置里开启「显示 IDE 模式按钮」。

## 0.9.16 — 2026-12-09

- **下班烟花（dsh-offwork-countdown 0.2.5）**：
  - 「爆量」档位发数与粒子预算提高到 1.5 倍；
  - 烟花动画总时长不变，其它档位不受影响。

## 0.9.15 — 2026-12-08

- **历史折叠（dsh-ws-recency 0.29.2）**：未读会话不再被折叠。
  - 完成未读 / 手动未读 / 等待交互 / 异常状态（`data-dcs-state` 为 completed、attention、error）永不折叠；
  - 该豁免不依赖「保持活跃」设置；
  - MutationObserver 监听 `data-dcs-state`，任务结束后立即重算折叠；
  - 设置说明同步更新。

## 0.9.14 — 2026-12-08

- **文件浏览器文件夹大小（better-sidebar 0.32.2）**：
  - 文件行显示自身大小，文件夹行递归累计大小；
  - 工具栏 Σ 按钮与右键「统计文件夹大小」可强制刷新；
  - 树加载后自动为可见文件/目录补大小，根目录也包含；
  - 单次统计限制 20 万条目 / 5 秒，超限显示 `+`。
- **远程文件夹大小 4KB 修复（dsh-remote 1.6.11）**：
  - `/du` 只返回根目录一条时回退 SFTP 递归遍历；
  - 客户端不再用目录 inode 的 `entry.size` 作为文件夹大小兜底；
  - 避免把非空目录统一显示成 4 KB。
- Scher 0.9.14；modules.json / README / CHANGELOG 同步。

## 0.9.13 — 2026-12-08

- **Git Bash（dsh-remote 1.6.10）**：Windows 工作区终端自动检测 Git Bash；
  - 查找 `GIT_BASH` / `GIT_BASH_PATH` / `GIT_INSTALL_ROOT`、Program Files 与 PATH 里的 Git 安装；
  - 贡献 `git-bash.cmd` 到宿主终端 shell 列表；
  - 启动器设置 `chcp 65001`、`LANG` / `LC_ALL` 为 UTF-8，修复中文显示；
- Scher 0.9.13；modules.json / README / CHANGELOG 同步。

## 0.9.12 — 2026-12-08

- **远程工作区（dsh-remote 1.6.9 本地补丁）**：资源管理器工具栏新增「统计文件夹大小」，点击后在后台递归统计，并在每行右侧**常显**文件夹/文件大小（再点关闭）。
  - 宿主新增 `GET /dsh-remote/du`：一次请求返回整棵树（目录递归总量 + 文件自身大小），展开子目录不再重复请求；
  - 三路采集：本地工作区用宿主 Node 递归；远程 POSIX 用 `du -ab --apparent-size`（macOS 回退 `du -ak`）；**远程 Windows 用一次 PowerShell `Get-ChildItem -Recurse -File` 枚举**，宿主把文件大小折叠成各级目录总量（兼容 Git Bash 与 cmd 两种引号环境）；
  - 宿主尚未提供该接口时前端回退为逐目录 `/ls` 扫描（并发 4、4000 目录 / 45 秒上限），并提示「正在逐目录统计」；
  - 尺寸改用常显样式（原 `.dsh-rw-row-meta` 仅悬停时显示，导致“统计了但看不见”）；
  - 上限 40 万条目 / 180 秒，超限提示「仅统计了部分目录」。
- Scher 0.9.12；modules.json / README / CHANGELOG 同步。

## 0.9.11 — 2026-12-08

- **底部终端（dsh-better-sidebar 0.32.1）**：远程工作区的底部「终端」自动选择宿主终端里的 `remote ssh` shell；
  - 通过会话 cwd 是否位于 `remote-workspaces` 镜像识别远程工作区；
  - 本地工作区仍回退本地 shell；用户手动选择或已持久化的 shell 优先；
- modules.json / README / CHANGELOG 同步。

## 0.9.10 — 2026-12-08

- **远程工作区（dsh-remote 1.6.9）**：
  - 每次点击「远程」tab 或主机列表「刷新」都会重新读取 `~/.ssh/config`；
  - 不同 Host 别名即使指向同一 HostName/User/IdentityFile 也分别显示，不再按连接身份去重；
  - 主机列表请求带时间戳绕过缓存。
- Scher 0.9.10；modules.json / README / CHANGELOG 同步。

## 0.9.9 — 2026-12-07

- **远程工作区（dsh-remote 1.6.8）**：同步上游 1.6.7 并保留本地 `dshRemote.exec` 补丁。
  - 选择器改为 SSH 主机 chips + 目录树：展开/收起、上一级、主目录、刷新、滚动位置保持、当前行高亮；
  - 接管新版 DSH 的 `workspace.picker.directoryFlow` 座位，并把注册优先级降到 -1000，避免原生 Windows 文件夹选择器抢占；
  - 树底部「设为远程工作区」直接创建并进入工作区，不再只回填路径；
  - 修复 POSIX 根目录面包屑双斜杠、`/home` 的上一级判断、空子目录清空父树等问题。
- Scher 0.9.9；modules.json / README / CHANGELOG 同步。

## 0.9.8 — 2026-11-30

- **配色（dsh-color-style 0.8.2）**：侧栏当前会话行增加 1px 边框，颜色取左上角主题强调色；边框与任务状态底色并存，用于区分“当前窗口”和“任务状态”。
- modules.json / README / CHANGELOG 同步；Scher 0.9.8。

## 0.9.7 — 2026-11-30

- **全局待办自动拆分的可见性与误操作修复（dsh-global-todo 0.24.3）**：
  - 拆分在途时面板每 2 秒刷新（最多 2 分钟），子事项写回后立即出现，不再等默认 20 秒轮询；
  - 检测到拆分完成时自动展开被拆事项与全部祖先，避免“看起来没拆”；
  - 事项行显示「拆分中」；拆分期间最前面的完成按钮变静态标记，状态菜单不再提供完成；
  - 服务端在 `splitPending` 期间拒绝完成/归档（doing/open 仍可），防止误点覆盖拆分状态。
- modules.json / README / CHANGELOG 同步；global-todo 0.24.3，Scher 0.9.7。

## 0.9.6 — 2026-11-30

- **系统监控（dsh-system-monitor 0.2.0）**：
  - Windows 非 NVIDIA 显卡：新增 WMI `GPU Engine` / `GPU Adapter Memory` 回退探针，覆盖 AMD/Intel 利用率与显存；
  - macOS Apple M 系列：`ioreg` 同时尝试 `IOAccelerator` 与 `AGXAccelerator`，多处 `Device Utilization %` 取最强值，统一内存口径；
  - Linux AMD 的 amdgpu sysfs 路径保留；
  - **远程工作区**：Client 把当前会话 id 传给 snapshot，Host 通过 dsh-remote 的 `dshRemote.exec` 在远程 Linux/macOS 主机执行同一个只读探针（CPU/内存/GPU/显存）；无远程绑定或不可达时回退本机，不再只显示本机指标；
- **远程工作区（dsh-remote 1.2.2 本地补丁）**：新增 in-process API `dshRemote.exec({cwd, command, timeoutMs})`，按会话 cwd 解析远程主机并复用现有 SSH 池执行一条只读命令。
- modules.json / README / CHANGELOG 同步；system-monitor 0.2.0，remote 1.2.2，Scher 0.9.6。

## 0.9.5 — 2026-11-30

- **全局待办：拆分与执行状态（dsh-global-todo 0.24.2）**：
  - 自动拆分派发先把手头事项标为进行中（`beginSplit` + `splitPending`），拆分工具写回子事项后清除标记并回到未开始；
  - `global_todo_split` 视为 Agent 的明确结论，拆分那一轮结束不再误自动完成父事项；
  - 拆分结束面板提示、系统窗口通知，并尝试把执行拆分的会话标为完成未读（变绿）；
- **顺序与并行执行**：
  - 父事项派发成功后立即把第一个执行叶子（或第一个并行组）标为进行中；
  - 子事项完成时推进到下一个并行组；同组未全部完成前不启动下一组；
  - 拆分工具新增 `parallel` 标记（可与前一项并行），拆分提示要求 Agent 逐对判断依赖；树中显示「∥ 可并行」；
  - 父事项派发提示按并行组列出子事项，并要求使用 Agent Teams / 子智能体真正并行执行；
- **会话绑定**：
  - 右键菜单新增「解绑会话」，清空整棵事项树的会话绑定（保留工作区、来源与派发历史）；
  - 根父事项已绑定时，派发按钮从「交给当前会话」改为「交给对应会话」；
- modules.json / README / CHANGELOG 同步；global-todo 0.24.2，Scher 0.9.5。

## 0.9.4 — 2026-11-29

- **全局待办截止时间选择器（dsh-global-todo 0.24.1）**：
  - 原生 `datetime-local` 的小时/分钟滚轮会循环滚动、选完分钟不收起；
  - 改为与下班倒计时一致的自定义结构：日期用日历，时间用 00–23 / 00–59 两列有限列表；
  - 点小时保持展开，点分钟提交并收起；支持清除、完成、点外部/Esc 收起；
  - 新增待办与待办详情两处共用同一个 `DeadlineField` 组件。
- 检查其余插件：offwork-countdown 已是自定义 TimeField；better-sidebar 命中仅为 HTML 属性白名单；无其他时间选择器。

## 0.9.3 — 2026-11-26

- **全局待办树形子事项（dsh-global-todo 0.24.0）**：
  - 子事项是完整待办，用 `parentId` 指向父项；父子共享工作区/工作目录，子项不需要归档；
  - 父状态按直属子事项自动派生：全未开始=未开始、全完成=已完成、其余=进行中（递归生效）；
  - 树形折叠：父行可展开/收起子待办，折叠按钮外圈显示**递归完成进度环**（每个子项均分，子项按自己的完成比例递归参与）；
  - 菜单/右键菜单新增「添加子事项」「自动拆分子任务」「设置为完成」；「设置为完成」会把整棵子树的所有叶子标记完成；
  - 新增 `global_todo_split` 工具，Agent 可按执行顺序一次创建子事项；父事项派发提示词按树形顺序列出子事项；
  - 子事项派发先找顶层父项：已绑定会话则强制送该会话；未绑定则使用当前会话并绑定顶层（同步后代工作目录）；
  - 修复「未完成」筛选把已完成子项从树中过滤掉导致进度环归零的问题；已完成子项始终保留在父项下；
  - 修复子项背景透出父项颜色、完成行整卡半透明、右键菜单被后续行遮挡的问题。
- modules.json / README / CHANGELOG 同步；global-todo 0.24.0，Scher 0.9.3。

## 0.9.2 — 2026-11-26

- **待办整行右键菜单（dsh-global-todo 0.23.6）**：在待办卡片任意位置右键，弹出与右侧 ⋮ 完全相同的操作菜单；
  输入框/文本框区域保留原生右键，不影响粘贴。
- modules.json / README / CHANGELOG 同步；Scher 版本 0.9.2。

## 0.9.1 — 2026-11-25

- **待办状态背景 + 配色联动（dsh-global-todo 0.23.5 / dsh-color-style 0.8.2）**：
  - 待办行按状态着色：进行中 = 会话「正在工作」色 + 移动扫光，待办 = 同色淡版，完成 = 完成未读色，
    取消/归档为中性混合；底色都与当前会话语义背景层混合，换配色方案时一起变；
  - dsh-color-style 把会话状态配色/浓度/扫光速度发布为 `--dcs-status-*` CSS 变量，
    改设置里的工作色、背景浓度、速度会即时反映到待办列表；
  - 状态已是进行中时，菜单项改为「标为未开始」，不再是无变化的「标为进行中」。
- **历史与搜索（dsh-ws-recency 0.29.1）**：历史 Tab 读完整会话日志（含压缩前 shadowed 提问）；
  打开「搜索会话内容」时自动把焦点放进输入框。
- modules.json / README / CHANGELOG 同步；Scher 版本 0.9.1。

## 0.9.0 — 2026-11-25

- **重新收录 `dsh-feishu-notify` 0.2.0（多机同步）**：飞书完成推送作为 Scher 模块加回仓库，
  供多台个人电脑从 GitHub 同步安装（生产环境外网受限可不装）。
  - 飞书卡片升级到 **卡片 JSON 2.0 的 `markdown` 组件**：标题、列表、引用、行内代码、表格正常渲染；
    单组件最多 4 张表，长正文按表格边界自动分块；代码围栏转成引用块；旧客户端自动退回 `lark_md`。
  - 仓库内只保留通用代码与空配置，**不含任何 bot appId / open_id / secret**；每台机器在 dsh-im
    配好自己的飞书机器人即可。
  - modules.json / README / INSTALL / 根 cordis.patch.yml 均补回该模块；Scher 版本 0.9.0。

## 0.8.6 — 2026-11-25

- **dsh-remote 远程目录选择器重做（本地 UI 定制）**：
  - 「打开远程目录」改为截图中的形态：顶部一排**服务器列表**（当前机器高亮），下方是**可展开的目录树**
    （文件夹就地展开/收起、懒加载子目录、文件灰显），不再显示「最近打开的工作区」和机器下拉。
  - 增加「上一级 / 主目录 / 刷新」工具栏：三者都真正重新加载对应目录作为树根；底部显示当前选择路径，
    「打开」选用该目录。
  - 对话框固定为视口内最大高度，目录树内部滚动——展开/收起文件夹不会改变弹窗大小。
  - 本机 tab 的按钮文案「打开系统文件夹选择器」改为「浏览文件夹」。
  - modules.json / README / CHANGELOG 同步；Scher 版本 0.8.6。

## 0.8.5 — 2026-11-23

- **dsh-offwork-countdown 升到 0.2.4（本地修复）**：上下班时间改用自绘选择器。
  - 原生 `<input type="time">` 的滚轮选择器会循环滚动，且选完分钟不收起；现在换成两列
    有限列表（小时 00–23、分钟 00–59，滚到两端即停、不循环）。点小时保持展开，
    **点分钟立即更新并收起**；点外部 / Esc 也会收起；上班、下班两个字段都改。
  - 修复上一版误把 `React.useEffect` 改成 `React.React.useEffect` 导致倒计时胶囊从 dock
    消失的问题。
  - README / modules.json / CHANGELOG 同步；Scher 版本 0.8.5。

## 0.8.4 — 2026-11-23

- **dsh-offwork-countdown 升到 0.2.3（本地功能）**：下班烟花增加可选择的样式。
  - 设置框「下班烟花」组新增「样式」下拉：**经典爆裂**（原形态）、**心形**、**五角星**、**圆环**、
    **双环**、**柳枝**、**螺旋**、**笑脸**、**随机混合**（每一发随机挑一种）。
  - 形状用参数化轮廓生成粒子目标点（心形曲线 / 五角星多边形 / 圆与双环 / 螺旋臂 / 笑脸圆弧），
    爆开后先定格成形状再自然散开；柳枝用高重力长寿命做下垂长尾。
  - 「预览烟花」现在使用当前选中的样式（包括未保存改动）；样式随设置持久化到
    `$DSH_HOME/offwork-countdown/settings.json`，插件更新不会重置。
  - README / modules.json / CHANGELOG 同步；Scher 版本 0.8.4。

## 0.8.3 — 2026-11-23

- **dsh-offwork-countdown 升到 0.2.2（本地修复）**：两个实际使用问题。
  - **设置不再被重置**：时间点与烟花参数从浏览器 `localStorage` 移到 Host 侧
    `$DSH_HOME/offwork-countdown/settings.json`（原子写入）。DSH 重启换端口/插件升级都不会再
    回到默认值；旧 `localStorage` 副本会自动迁移一次。
  - **到点先闪任务栏、回到前台再放烟花**：到点判断改由 Host 侧独立定时（不依赖页面计时器，
    后台被 Chromium 节流也不会漏），Host 先闪烁任务栏并写临时的 pending；页面回到前台
    （或重新加载）时再播放烟花。按「到点事件」去重，同一天改时间到新点可再次播放。
  - README / modules.json / CHANGELOG 同步；Scher 版本 0.8.3。

## 0.8.2 — 2026-11-21

- **dsh-global-todo 升到 0.23.4（本地改动）**：侧栏/待办交互按实际用法重做。
  - **注册进 better-sidebar**：装了 better-sidebar 时，待办面板同时作为它的一个 tab 出现
    （`ctx.inject(['betterSidebar'])` 等它可用再注册；没装时自动跳过，不影响单独安装）。
  - **「交给」默认当前会话**：面板先判定你所在/选中的对话（better-sidebar tab 用它所属会话，
    主页面用侧栏选中行或已挂载对话，兜底由 Host 取最近说话对话），点「交给：当前会话」直接在该
    对话及其工作区开工；手选目标不再持久化，刷新即回默认。
  - **添加待办不绑定工作区/会话**：工作目录显示「待定（不绑定工作区）」，只有开新对话才需要工作区。
  - README / modules.json / CHANGELOG 同步；Scher 版本 0.8.2。

## 0.8.1 — 2026-11-19

- **dsh-color-style 升到 0.8.1（本地修复）**：异常会话的红色背景在打开会话后不再残留。
  - 打开会话即视为已读并清红；历史错误行按文本签名记录，重开/重挂载不会重复标红，只有新的
    错误内容才会重新标红（切换会话、点击会话行、`markRead` 时写入签名）。
  - README / modules.json / CHANGELOG 同步；Scher 版本 0.8.1。

## 0.8.0 — 2026-11-19

- **dsh-remote 升到 1.2.1（本地同步）**：把安装副本中已升级的上游 1.2.1 收回仓库，替换原来的 1.1.2。
  - 入口重组为 `lib/boot.js` → `lib/main.js`，新增 `lib/local-workspace.js`、
    `lib/connect-summary.js` 等模块；bundle 行仍是 `./plugins/dsh-remote/lib/boot.js`，行 id
    不变（`dsh-remote`）。
  - 依赖未变（ssh2 / iconv-lite / yaml / @deepseek-ai/schemastery），无需新增 native 构建。
  - modules.json / README / bundle 注释版本同步；Scher 版本 0.8.0。

## 0.7.1 — 2026-11-17

- **修复 dsh-global-todo 的展开崩溃（本地修复，版本记 0.23.3）**：`TodoItem` 渲染「已绑定会话」
  待办的详情/回读区块时引用了未声明的 `ctx`——`typeof ctx?.uiWorkspace?.openSession` 里的
  `typeof` 只对裸标识符安全，带 `?.` 会真正求值 `ctx`，于是抛出
  `ReferenceError: ctx is not defined`，面板错误边界接管后整块报错。
  现在 `ctx` 由 `Panel` 透传给 `TodoItem`（默认 `null`），跳转按钮的可用性判断和点击都走
  这个 prop；其余 `ctx` 引用均确认位于有 `ctx` 绑定的作用域。
- `modules.json` 的 global-todo 条目更新到 0.23.3；Scher 版本 0.7.1。

## 0.7.0 — 2026-11-17

- **dsh-ws-recency 升到 0.29.0（本地定制）**：「历史」页改为读会话日志的完整版。
  - Host 半边新增 `/ws-recency/user-messages`，直接解码会话 JSONL（`sessionPersistence`），
    按顺序返回全部真人提问；系统注入消息（时间、工作区指令、技能目录、压缩检查点、策略通知）
    按 `source.kind === "user"` 过滤掉。
  - 历史页进入时默认滚到最底部（最近的提问），点击气泡按日志里的 turn 跳回对话并高亮；
    不再依赖聊天窗口分页，老会话也能一次看全。
  - README / locale / modules.json / package.json 同步。
- Scher 版本 0.7.0。

## 0.6.0 — 2026-11-17

- **dsh-color-style 升到 0.8.0**：任务栏闪烁扩展为「需要用户交互时也闪」。
  - 触发点：根会话完成一轮（原有）、工具审批请求、结构化提问（`ask_user_question`）；
  - 新增 `config.taskbarFlash.onInteraction`（默认 `true`）单独控制交互闪烁；子代理请求
    受 `ignoreSubagents` 约束；一次提问里的多个问题用 250ms 防抖合并成一次；
  - 只观察事件、不替用户作答；不配置时完成闪烁行为与 0.7.0 一致。
- `modules.json` 的 color-style 条目更新到 0.8.0；Scher 版本 0.6.0。

## 0.5.0 — 2026-11-16

- **dsh-color-style 升到 0.7.0（本地定制）**：设置 → 配色方案 页新增「用户消息区域」。
  - 可以单独指定对话里**历史用户消息气泡**的背景色与文字颜色，选色即时生效；
    「跟随主题」恢复成跟随当前配色方案（默认）。
  - 颜色保存在本机浏览器 localStorage（`dsh.color-style.userMessages.v1`），只影响用户
    消息气泡，不改变输入框、助手消息与配色方案本身；取色器旁另有十六进制输入框，可直接
    粘贴 `#rrggbb`（也接受省略 # 与三位简写），与取色器双向同步。
- **dsh-offwork-countdown 0.2.1**：修复设置对话框在改上下班时间后崩溃的问题——两个时间输入的
  onChange 只重建 `start/end`，把「下班烟花」设置块丢掉，下一次渲染访问 `draft.fireworks.*`
  抛异常，宿主把弹层槽位判为崩溃，之后点胶囊打不开；改为保留其它字段并加渲染兜底。
- **dsh-ws-recency 0.28.0（本地定制）**：会话标题下方的 View Tab 新增「历史」。
  - 按顺序把当前会话里全部用户提问（含中途插话）排成一列左对齐气泡，带序号；
  - 点击任意气泡切回「对话」视图，滚动并高亮原始消息；还没加载的老消息会自动向上翻历史查找；
  - 只读、跟随主题配色，不影响原会话内容。
- `modules.json` 的 color-style 条目更新到 0.7.0、countdown 到 0.2.1、ws-recency 到 0.28.0；
  Scher 版本 0.5.0。

## 0.4.0 — 2026-11-16

- **dsh-offwork-countdown 升到 0.2.0（本地定制）**：新增「下班烟花」。
  - 工作日走到下班时间那一刻，在 DSH 窗口上放一段烟花（默认整窗、10 秒、密度「多」）；
    一天只自动放一次，系统开启「减少动态效果」时自动跳过；无声音，播放时是一层
    `pointer-events: none` 的透明 canvas，不挡点击与输入，结束自动移除。
  - 胶囊设置里可配置：到点放烟花开关、范围（整窗/对话区）、密度（少/标准/多/爆量）、
    持续时间（3/6/10/15 秒），并带「预览烟花」按钮随时试放。
  - 实现：`client.js` 内手绘 canvas（requestAnimationFrame + 重力/摩擦/拖尾、随机角度与
    开方分布的爆炸半径、随机寿命与闪烁），无第三方依赖；插件 README / locale 同步更新。
- `modules.json` 的 countdown 条目更新到 0.2.0；Scher 版本 0.4.0。

## 0.3.0 — 2026-11-16

- **任务栏闪烁并入 `dsh-color-style` 0.6.0**：删除独立的 `dsh-taskbar-flash` 插件与它的行，
  闪烁逻辑改由配色方案的 Host 半边负责（`config.taskbarFlash`）。行数回到 9，配色与闪烁
  可分别关闭；`dsh-color-style` 仓库同步更新（0.6.0，新增 10 项单元测试）。
- **按模块安装**：新增 [modules.json](modules.json) 模块目录（id、行 id、版本、体积、
  相互依赖与外部前提）和 `scripts/select-modules.mjs` 选择器。
  - `list` / `status` / `apply --modules …`：把未选中的行写成 profile 里的 `disabled: true`，
    只维护一段带标记的覆盖块，不动用户其它覆盖。
  - README 新增「从 GitHub 自主安装（给 DSH / Agent 的流程）」：安装时先 `enabled: false`
    落依赖，然后**逐条询问用户**要哪些模块，并对相互依赖（remote ↔ better-sidebar、
    system-monitor ↔ remote）与外部前提（ComfyUI 服务、IM 平台凭据、仅 Windows 的闪烁）
    重点提醒，最后再启用组合包。
## 0.2.0 — 2026-11-16

- **新增 `dsh-taskbar-flash 0.1.0`**（自研，Host-only）：会话跑完一轮、且 DSH 桌面窗口
  不在前台时，闪烁 Windows 任务栏上的 DSH 图标提醒用户；窗口在前台时不闪（只看屏幕即可），
  子代理的完成默认忽略，冷却窗口内的多次完成合并成一次。
  - 实现：监听 `agent/status` 的 `running → idle`（根会话），用随包 PowerShell 脚本按
    `process.ppid` 找到 Electron 主进程的任务栏窗口，调用 Win32 `FlashWindowEx`
    （`FLASHW_ALL | FLASHW_TIMERNOFG`，窗口激活后停止）。不修改 DSH 安装目录、不依赖
    Electron 内部 IPC。
  - 配置：`enabled`、`ignoreSubagents`、`onlyWhenUnfocused`、`flashCount`、`cooldownMs`、
    `processName`、`powerShellCommand`、`log`；排查日志 `~/.dsh/taskbar-flash/attention.log`。
  - 限制：仅 Windows；依赖系统 PowerShell；窗口隐藏到托盘时没有任务栏按钮。

## 0.1.0 — 2026-11-16

首个整合版本：把下列 9 个插件按「当前正在运行的修改后版本」收进同一个项目、同一个
bundle，安装一次即可全部挂载。所有插件代码**直接落盘**在本仓库（不用 git clone /
submodule），因为其中若干包已按个人习惯定制，与上游发布版不再是同一份代码。

- **dsh-ws-recency 0.27.1**（本地定制）：工作区整组按最近活跃排序，支持拖动或表头图钉把
  整个工作区固定到顶部；丢弃颜色标记与「全局置顶」区；保留过期历史折叠、归档与回收站、
  Token 统计、移动到工作区、交接到新会话、会话内容搜索。
- **dsh-color-style 0.5.0**：十种 Markdown 阅读配色，控制整窗背景、正文排版与左上角主题色。
- **dsh-better-sidebar 0.32.0**：右侧栏（文件树、编辑器、变更、任务、侧边对话），并按会话隔离。
- **dsh-remote 1.1.2**（本地定制）：SSH 远程工作区、远程终端与文件浏览；注册到右侧栏；
  增加 X11 转发与 macOS 主机支持；远程文件树按 VS Code 风格加图标。
- **dsh-offwork-countdown 0.1.0**：输入框下方的下班倒计时胶囊，到点转为加班计时。
- **dsh-system-monitor 0.1.0**（自研）：dock 里的 CPU／内存／显卡／显存进度条，指标在
  DSH Host 进程采集，支持远程工作区与 Linux/macOS，支持 NVIDIA/AMD/Apple 显卡。
- **dsh-global-todo 0.23.2**：跨会话全局待办，Agent 报「完成」只进待确认，人点头才算数。
- **@xmanrui/dsh-im 5.10.0**：IM 机器人，接入微信／飞书／企业微信／钉钉／QQ／Telegram／
  WhatsApp／Slack／Discord／Matrix；直接整合已安装代码，不再走上游 submodule 跟随路线。
- **dsh-comfyui-workspace 0.7.0**（自研）：ComfyUI 简易工作台，导入工作流、卡片式调参、
  跑图/跑视频并归档每次参数与种子。

工程结构：

- `cordis.patch.yml` 用相对路径行（`./plugins/<name>/<入口>.js`）把 9 个 Host 行插进 Loader；
  Client 半边按最近的 `package.json` 认定身份，沿用各插件原来的包名，客户端模块、槽位、
  locale、图标与 `/plugins/<包名>/…` 资源路由都不变。
- `plugins/` 下每个插件是完整独立包（原 `package.json` / `exports` / `dsh.client` /
  `locale` / `icon` 原样保留）。`dsh-im` 只保留运行需要的文件（`lib`、`locale`、`assets`、
  清单与文档），未带上游的 `src` / `plugin-src` / `bin` / `scripts` 开发目录。
- 为 `dsh-ws-recency` 与 `dsh-remote` 补了 `locale/`（插件行在 Plugins 页的标题与说明）
  与原创 SVG 图标（两者上游都没有图标）；其余插件沿用各自的 locale/icon。
- 行 id 保持与单独安装时一致（`color-style`、`global-todo`、`dsh-offwork-countdown`、
  `better-sidebar`、`ws-recency`、`dsh-remote`、`system-monitor`、`xmanrui-dsh-im`、
  `comfyui-workspace`），profile 的 `cordis.patch.yml` 仍可按 id 覆盖配置。
- `better-sidebar` 自带的「聚合 bundle 重复挂载保护」`!!js` 表达式保留。
- `node_modules/`（不进 git）落盘了各插件 Host 半边需要的第三方依赖，含 `sharp` 与
  `@img/sharp-win32-x64`、`dingtalk-stream`、`imapflow`、`mailparser`、`nodemailer`、
  `qrcode`、`undici`、`@matrix-org/olm`、腾讯 QQ/企微 SDK、`ssh2`、`ws`、`yaml` 等。
- 已核对：`plugins/` 里的运行时代码与整合前正在运行的版本逐字节一致（含 `dsh-im` 与
  `dsh-comfyui-workspace`）。
