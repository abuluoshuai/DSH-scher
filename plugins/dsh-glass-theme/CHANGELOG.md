# 更新记录

## 0.1.13 — 2026-12-25

- **修复毛玻璃主题开启时，流式输出期间主界面反复重算/卡顿**：
  - 原问题：流式输出让 viewArea 持续增高，DSH 自动跟随滚动；A 模式每次滚动都「收窄到 8px → 140ms 后全量扫描所有按钮（getBoundingClientRect）→ 恢复完整 gap」。流式期间滚动/涨高频繁，一轮输出会重复扫描多轮，毛玻璃开启时主线程样式重算与 long task 明显增多。
  - 现在在 `viewArea` 上轻量观察内容变化（`MutationObserver` childList/characterData + `ResizeObserver` 尺寸），只重置 settle 定时器、把内容标为变化中；变化期间滚动只做一次 8px 收窄，不再反复全量扫描/修改 mask。整个内容停止变化 140ms 后，才执行一次完整按钮扫描并恢复原来的安全 gap。
  - 未改任何配色、透明度、模糊、背景或 mask 渐变尺寸；静止时的渐隐带与之前一致（滚动过程中仍是 8px 窄带）。关闭主题时 observer 与监听一并断开。
  - Playwright A/B（同一超长会话，2.5s 流式追加，玻璃开启）：更新前 `RecalcStyleCount` 650、帧间隔 p95 150ms、`updateConversationFade` 约 8 次；更新后 86、p95 100ms、1 次（一次收窄 + 结束后恢复）。该会话下 long task 主要来自 DSH/其他插件基线（玻璃关闭时也有），本次只消除毛玻璃特有的重复扫描开销。
  - 自检新增 observer / 内容变化防抖 / 变化期间跳过扫描的断言。

## 0.1.12 — 2026-12-24

- **修复 A 模式滚到底部时最后几行被渐隐带隐藏**：viewArea 通常比滚动视口高（它在输入框上沿结束），0→100% 的 scroll-driven mask 在底部对齐 viewArea 底边（= 输入框上沿），导致视口大小的渐变整体上移 composerOffset（实测约 130px），底部留下一大片透明区。
  - 现在按 `maxScroll / (viewAreaHeight - maskHeight)` 计算 `--dsh-glass-mask-end`，动画从 0 到该百分比：任意滚动位置 mask 都恰好贴合滚动视口，底部渐隐带结束在输入框上方 2px。实测底部 mask-position 106.75%，最后一行正常可见。
  - 自检新增 mask 终点百分比 / maskTravel 断言；性能路径不变（仍无逐帧 JS/扫描）。

## 0.1.11 — 2026-12-23

- **修复侧边/底部终端仍是黑底**：
  - 右侧终端里 xterm 通过内联 `style="background: rgb(0,0,0)"` 涂在 `.xterm-scrollable-element` 上，同时 `.xterm-viewport` 又被作用域玻璃 token 涂了一层 58% 底色，叠成纯黑；现在把 `.xterm` / `.xterm-viewport` / `.xterm-scrollable-element` / `.xterm-screen` 的底色全部透明（含 `!important` 压过 xterm 内联黑），只在终端外层容器保留一层 **36% 轻玻璃 tint**（`--dsh-glass-panel-terminal`）。
  - 底部终端（`KuP55W_pane`）同样改用 36% 轻玻璃 tint；tabBar / Shell 工具条 / 按钮仍保持 48% / 25% 的层叠玻璃。极光背景真实透出，文字保持高对比。
- 自检新增终端 tint / xterm 内联黑透明化断言。

## 0.1.10 — 2026-12-23

- **侧边栏 / 底部工作台全部组件适配毛玻璃**（`dsh-better-sidebar` 的右侧栏与底栏）：
  - 右侧栏欢迎页卡片（文件/侧边对话/Git/线索收集/任务管理/新建终端/浏览器/便笺/工作区文件/待办/桌宠对话/更多）不再黑底；通过把 `_rightbarCol` 与 `_bottomPanel` 作用域里的 DSH 背景 token（`--dsw-alias-bg-base` / `layer-1` / `layer-2` / `interactive-bg-active` / `button-ghost-active-fill`）映射为半透明玻璃 tint，待办、便笺、文件、任务管理等所有消费 token 的组件自动跟随。
  - **终端（侧边/底部命令行）**：pane 用 58% 底色半透明 tint、tabBar/Shell 工具条 48%、工具条上的按钮/Shell 下拉 25% 的层叠玻璃；活动 tab 改为柔白玻璃高光，不再是实心灰块；xterm 文字保持浅色高对比。
  - 全局待办：tabs/搜索/输入框/分组下拉/优先色卡片变为玻璃 tint；右侧栏顶部活动 tab 去掉实心 `#2c2c2e`。
  - `@property` 注册 `<color>` 先在 `body` 解析 tint，再作用域覆盖 token，避免 var 循环导致透明；不改主界面、左侧栏或 body 级弹层。**没有新增 `backdrop-filter`**，维持上一版滚动性能优化。
- 自检增加 panel tint / 作用域 token / 终端 shell / 活动 tab 断言，并把 markdown selector 守卫里的 `syntax` 关键字换成 `hljs`/`prism`（`@property syntax` 是合法 CSS）。

## 0.1.9 — 2026-12-23

- **延续 0.1.7 的视觉（A 仍是 viewArea 内容渐隐），把 A 模式的滚动性能对齐 B/C：**
  - A 的 `mask-position` 改由 **CSS scroll-driven animation**（`animation-timeline: scroll(nearest block)`，0→100%）在合成线程跟随滚动；不再每帧由 JS 写内联 `mask-position`。不支持的旧 Chromium 才回退到 JS 写位置。
  - 滚动过程中**完全不做控制扫描、不做样式写入**：scroll settle 140ms 后才扫描一次内容按钮算安全 gap；向下滚动时先把带收窄到安全 8px（按钮不会进入带内），停下后恢复完整动态 gap。`mask-image` / `mask-size` 只在 gap / composer 高度变化时更新一次。
  - 实测同一长会话：A 从上一版 p95 33–66ms、9–22 个 long task，降到 **p95 33.3ms、0–2 个 long task**（A2 0 个），与 B/C 持平；滚动时 `ScriptDuration` 降到约 0.1s，不再有每帧 214 个 `getBoundingClientRect`。
  - 保留 0.1.7 的静态整窗材质、无根级 CSS 变量、tooltip 去实时模糊、关闭即移除监听；**没有重新引入 0.1.8 的局部玻璃渐变层**（该视觉已回退）。
  - 顺带恢复底部面板的双悬浮标签修复：`aria-label` 的玻璃 tooltip 之外不再弹出原生 `title`；theme off/卸载时恢复 title。
- 自检新增 scroll-driven mask、滚动零测量、settle 后测量、向下 8px 收窄、title 守卫与监听启停断言。

## 0.1.7 — 2026-12-23

- **性能修复：整窗材质改为静态，不再每帧逐像素重算；滚动渐隐只在主题开启时工作。**
  - **整窗不再实时 backdrop 模糊**：`_frame` 去掉大范围 `backdrop-filter`（背景本来就是平滑渐变场），只保留静态 tint + sheen + 亮边。隔离测试：主题开启的空闲帧率从约 10fps 恢复到 ~60fps；滚动 p50 帧间隔从 100ms 降到 16.7ms，p95 从 300ms 降到约 50ms；移除后连续动画/光标不再每帧触发整窗重模糊。
  - **滚动渐隐不再写 `<html>` 继承变量**：旧方案每次滚动写 5 个根级 CSS 变量，触发 6,000 节点会话子树大量样式重算（32 次滚轮：RecalcStyleCount 3,063、RecalcStyleDuration 6.6s）。现在 A 的 mask 只作用于 `_viewArea`，用 rAF 节流更新它的内联 `mask-position`（每帧只写这一个属性），仅在动态 gap / composer 高度变化时才重建 `mask-image`；B/C 的动态 gap 只写在 `composerSeat` 小子树。动态按钮安全 gap 逻辑保留。
  - **监听随主题开关启停**：`scroll`/`resize` 监听只在 `enabled === true` 时安装；关闭主题（以及卸载）会移除监听、取消 rAF/定时器、清掉内联 mask 与 gap；关闭状态下刷新页面不会注册监听。实测初始启用 2 个监听 → 关闭移除 2 个 → 关闭状态刷新后 0 个 → 重新启用恢复 2 个。
  - **悬浮提示/悬浮卡片去掉实时模糊**：改为 94% 高浓度 tint + sheen + 亮边，保留玻璃观感与可读性；实测可把悬停/点击事件延迟从约 160ms 降到约 88ms（原 272–320ms 的整窗模糊阶段已先消除）。菜单/对话框、B 底部 Dock、便笺等局部浮层仍保留由「浮层 / Dock 局部模糊」控制的局部模糊。
  - 设置文案更新：模糊滑杆改为「浮层 / Dock 局部模糊」，并注明整窗材质是静态的；自检新增静态整窗（无 backdrop blur）、无根级 fade 变量、内联 mask 架构、监听启停计数、tooltip 无 blur 等断言。

## 0.1.6 — 2026-12-23

- **底部渐隐/模糊不再压到复制、点赞、点踩、分享等消息操作按钮。**
  - 原因：之前按「距底部固定像素」定义 100px 渐隐带（B/C 为固定 72px），操作按钮恰好落在输入框上方时会被盖进渐变里。
  - 改为运行时测量「最低的内容控件/消息操作按钮下界」与「输入框卡片上界」，取两者中点为渐隐/模糊起点（上限 120px）；B/C 的 Dock/scrim 同样按这个动态 gap 向上延伸，A 的渐隐终点停在输入框上界上方 2px。
  - 忽略「回到底部」和右侧轮次时间线等浮动导航按钮，避免它们把渐隐带压没；消息操作按钮（`_action`）、diff 卡按钮、文件引用等其他内容控件都会保护。操作行贴近输入框时渐隐带自然缩到很小甚至为 0；按钮始终位于渐隐起点之上。
  - 自检新增 `--dsh-glass-fade-start/end`、`--dsh-glass-bottom-gap` 与动态 gap 测量（`lowestBottom`/`composerTop`/排除 `toBottom`/`_mark`）断言。

## 0.1.5 — 2026-12-22

- **便笺墙卡片毛玻璃化**：`.dsh-tips-root .tips-card` 改为保留便签色相的毛玻璃卡：`--nc-bg` 46% tint + 斜向高光 + 柔和 blur + 便签强调色 hairline + 内高光/阴影；hover 仍抬起并保留原 `--nc-soft` 光晕。不再是不透明深色块，观感与便笺「钉到桌面」的玻璃卡一致（桌面置顶窗本身已玻璃，不在此插件控制范围）。
- **玻璃配色系统**：
  - 新增 6 套内置配色（默认 **极光蓝紫**）：极光蓝紫 / 玫瑰暮光 / 青岚薄荷 / 琥珀日落 / 冰蓝星雾 / 森夜极光。每套 7 个颜色（3 个底色渐变 + 4 个光斑），驱动整窗背后环境光色场与设置预览；浅色主题自动从同一组颜色混出粉彩版本。
  - 设置页新增「玻璃配色」卡：3 列色板卡（hover/选中高亮），点选立即应用并持久化。
  - **自定义配色**：点「新建自定义配色」→ 填名称 + 7 个颜色选择器（底色起点/中段/终点，光斑左上/右下/右上/左下）→ 实时预览 → 保存并应用。可重复新建、保存多套（最多 16 套、名称最多 32 字）；我的配色卡片支持再次应用、编辑、删除；删除当前选中的自定义配色自动回落到极光蓝紫。未知/非法颜色自动回落 Aurora。
  - 新增 CSS 变量 `--dsh-glass-scene-1..3`、`--dsh-glass-glow-1..4` 驱动 body / 预览 / 自定义色板；`glassPresetId`、`glassPresets` 随其它偏好存入 localStorage + cookie。
- 自检更新：预置配色变量应用、自定义颜色校验/非法回退、多套保存、删除后回落、未知配色回落、持久化默认值（含 glassPresetId / glassPresets）与相关 CSS 钩子/便笺玻璃规则。

## 0.1.4 — 2026-12-22

- **底部滚动三方案做成设置选项**：`bottomMode` = `a`（内容渐隐，默认）/ `b`（Dock 玻璃带）/ `c`（同色渐隐遮罩），设置页新增可点选的 A/B/C 单选卡片；偏好随其它设置一起持久化，验证后再决定保留哪个。
  - A 使用 `viewArea` 的 `mask-image`；由 scroll/resize 监听把视口高度与 `scrollTop` 写入 `--dsh-glass-scroll-h` / `--dsh-glass-scroll-top`，使 100px 渐隐带始终贴在视口底部，不遮 composer，也不影响 sticky composer。
  - B 在 composerSeat 上生成向上延伸 72px 的渐入伪元素（tint + backdrop blur + mask）；C 用同色 64%→96% 渐变 scrim；两者均只影响底部过渡。
- **悬浮提示美化**：`[role="tooltip"]`（展开底部面板等）与 `_compact _copyable` 会话悬浮卡片改用同家族 84% 玻璃 tint + 柔和 blur + 亮边/阴影，替换原来的不透明深灰块。
- **行内 code 底色美化**：`[data-conversation-content] code:not(pre code)` 的背景从深色实底换成 11% label-primary 透明 tint + hairline + 内高光；不改文字颜色、字重与语法高亮。代码块、表格等其它 Markdown 样式不动。
- **主面板页去黑底**：`_mainPanel` 透明；自动化任务 (`_page`)、便笺 (`dsh-tips-root`)、技能 (`sch-skills-root`)、演示文稿 (`ppt-workbench`) 的根背景透明；`_pageBar::before` 的不透明顶栏遮罩透明；技能 `.ss-card` 从深色渐变卡片改为淡玻璃内嵌层（便笺保留自身彩色卡片）。
- **顶部标题栏可选项**：新增 `titlebarGlass`（默认开启，仅 Windows 桌面版）：`[data-windows-titlebar]` 下把 `frame::before` 标题栏条设为透明（保留拖拽与细线），让它显示同一块玻璃；通过匹配 preload 探针 span 把原生 `titleBarOverlay` 颜色变成透明，并在 body style 上设探针变量触发 preload 重新发送窗口外观。关闭选项即恢复原生不透明标题栏。
- 自检扩展到 2 个开关 / 3 个底部模式、默认值、切换、持久化、未知模式回退、titlebar 属性、新样式钩子与单层玻璃/无噪点/无 Markdown 文字色改动等断言。

## 0.1.3 — 2026-12-22

- **顶部与左下角细节融合到整窗玻璃中。**
  - **左上角品牌区 / 新会话**：不再出现突兀的深色方框。`dsh-color-style` 品牌作用域给 `[class*="_logoRow"]` 铺的不透明底色被改为透明；旧规则 `[class*="_newSession"]` 误伤了行内 label / shortcut 等多个嵌套节点，形成一层层深色内框——现改为只作用于 `button[class*="_newSession"]`：透明底 + 1px hairline + 12px 圆角 + 极轻顶部高光，hover 才给一点浅色。行容器与内部文字节点保持透明。
  - **顶部 `IDE 模式` 开关**：它是 dsh-remote 的内联样式按钮，之前带不透明 `--dsw-alias-bg-layer-2` 深色底与边框。现改为安静的文字 chip：默认透明无边框、配合整窗玻璃的次要文字色；hover 出现极淡 tint/hairline；`aria-pressed="true"` 时才给轻量高亮，不再像一块独立按钮。
  - **左侧栏底部过渡**：DSH 原生的 `_scrollFade` 用不透明 `layer` 色做 24px 渐变，在整窗玻璃上变成一条深色抹痕。现隐藏这个原生 fade，改为给 `_scrollArea` 加 52px 的 `mask-image` 渐隐，让列表内容自然溶进整窗玻璃；任何 palettes / 深浅主题下都保持干净。
  - 自检补充断言：品牌行/新会话按钮只作用于正确节点、IDE toggle 与滚动 fade 的集成规则存在；原有单层玻璃、无噪点、无 Markdown 选择器等断言保留。

## 0.1.2 — 2026-12-22

- **去掉高斯噪点，实际窗口对齐「整窗预览」的干净通透观感。**
  - 移除整窗 / 环境光 / 浮层上的 SVG `feTurbulence` 颗粒与 `overlay` 混合（预览本来就是干净的，实际窗口却满是噪点）。
  - 背景色场改为与预览一致的「蓝 → 紫 → 青」通透渐变 + 同位置同色系的环境光；深色鲜明、浅色为对应粉彩色场；预览也会跟随深浅主题自动匹配。
  - 整窗玻璃保持一层（同一底色、模糊、柔光高光、亮边），删除噪点后不再有“真磨砂颗粒”的粗糙感；边框亮边略加强。
  - 修复设置页状态行与滑杆不一致：原先固定显示「浓度 48% · 模糊 28px」，拖动后在 24% / 40px 时仍显示 48/28；现在实时显示「当前 X% / Ypx · 开启/已关闭」，恢复默认按钮的 hint 改为 48% / 28px。
  - 自检新增「无噪点/无 feTurbulence/无 blend-mode」及「深/浅场景与预览一致」断言；整窗单层结构、无 Markdown 选择器、token 混色等既有断言保留。

## 0.1.1 — 2026-12-22

- **重做为「整窗一整块毛玻璃」**（0.1.0 的分模块玻璃方案废弃）。
  - 整窗只保留**一层**毛玻璃：整个应用外框作为唯一玻璃面，共用同一层底色、background blur、噪点、斜向高光与 inset 亮边。
  - 左侧栏、右侧栏、顶栏、底部面板、中央会话根节点、输入区全部透明，只用 1px hairline 分隔；移除各模块自己的 `backdrop-filter`、圆角玻璃条、玻璃边框与厚阴影，消除模块交界处难看的接缝。
  - 输入卡片、`newSession`、pane 卡片改成极淡的同色内嵌底色 + hairline（无模糊/无独立玻璃阴影），仍属于同一块玻璃；只有菜单/对话框/设置窗口保留同家族但更浓一档的浮层玻璃。
  - 画布环境光重做：深色为蓝/紫/青/暖橙柔和光场，浅色为对应的粉彩光场；默认**玻璃浓度 48%**（范围 24–85%）、**整窗模糊 28px**（范围 6–40px），预览改为「整窗只有一张玻璃」。
  - 设置页文案/分组名改为「启用整窗毛玻璃」「玻璃浓度」「整窗模糊强度」「整窗预览」；偏好键与行为不变（默认开启、localStorage + cookie）。
  - 自检改为断言单层结构：只有 app frame 有 blur/sheen/noise，模块不得带自己的 blur/sheen/noise，侧栏透明；仍校验无 Markdown 选择器、不覆盖墨色 token、设置注册、默认值、持久化与卸载。

## 0.1.0 — 2026-12-22

- 首个版本：分模块毛玻璃框架主题（侧栏/顶栏/输入区/卡片分别加玻璃）与独立设置分区；初版默认 62% / 22px。0.1.1 起废弃该方案。
