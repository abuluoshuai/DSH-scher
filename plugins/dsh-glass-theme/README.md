# dsh-glass-theme · 毛玻璃主题

把**整个 DSH 窗口**做成**一整块连续的毛玻璃**：整窗只有**一层**平滑的静态材质——同一层底色、柔光高光与亮边，**没有颗粒 / 高斯噪点**。整窗材质只绘制一次，**不做整窗实时逐像素背景模糊**（背景本身是平滑渐变场）；只有菜单、对话框、底部 Dock 等小面积浮层保留局部模糊。左侧栏、右侧栏、顶栏、输入区与卡片都只是这块玻璃上的内容，用极细的 hairline 轻轻分隔，**不再分别套玻璃背景、模糊、圆角边框或阴影**，所以不会出现一块块玻璃交界的接缝。整体观感对齐设置页的「整窗预览」：通透的蓝紫青渐变场 + 一整张光洁的玻璃。

它只定义**框架材质**，不定义配色：玻璃底色由当前 `--dsw-alias-bg-layer-*` 表面 token 混出，可与 [DSH-color-style](https://github.com/abuluoshuai/DSH-color-style) 的十套 Markdown 阅读配色任意组合；不改 Markdown 文字、表格、代码块与语法高亮颜色。唯一一处 Markdown 样式调整是**行内 `code` 的底色**：原方案是深色实底小方块，现换成半透明同色 tint + hairline，文字颜色仍来自当前配色方案（见下）。

## 设计

- **一整块静态玻璃**：`[class*="_frame"]`（整个应用外框）承载整窗的静态底色、柔光高光与亮边，**不再对整窗做 `backdrop-filter` 实时逐像素模糊**；背景是与预览一致的蓝→紫→青通透色场（深色是鲜明蓝紫青，浅色是对应的粉彩色场），**不叠加颗粒噪点 / 噪点纹理**。这样窗口空闲时有状态动画/输入光标也不会每帧重算全窗模糊。
- **结构全部透明**：侧栏、右侧栏、顶栏、底部面板、中央会话根节点、输入区都 `background: transparent`，没有各自的模糊或玻璃边框；分隔只剩 `1px` 的 hairline。
- **轻量内嵌区**：输入卡片、`newSession` 按钮和 pane 卡片只保留极淡的同色系底色与 hairline（无模糊、无独立玻璃阴影），看起来仍属于同一块玻璃。
- **顶部 / 左下角细节**：左上角品牌区透明（不受配色方案品牌作用域的不透明底影响）；`新会话` 只对按钮本体用透明底 + hairline，不再嵌套深色框；顶部 `IDE 模式` 开关改成安静的文字 chip（hover 才轻亮）；左侧栏底部隐藏原生不透明 `scrollFade`，用 `mask-image` 让列表自然溶入整窗玻璃。
- **仅浮层更浓**：菜单、对话框、设置窗口使用同家族但更浓一档的玻璃（同一套柔光与亮边，同样无噪点），只在浮层自身范围内做局部模糊（由「浮层 / Dock 局部模糊」强度控制），因为它们是盖在整窗之上的浮层，不属于框架分块。
- **悬浮提示**：`[role="tooltip"]`（如「展开底部面板」）与会话悬浮卡片（`_compact _copyable`）也使用同家族玻璃，用 94% 高浓度 tint + sheen + 亮边替代深灰实底；**不再实时模糊**（实测它会让鼠标悬停/点击多出约 80ms 延迟）。DSH 的底部面板按钮同时带 `aria-label`（自定义玻璃 tooltip）与原生 `title`；主题开启时会在 hover/渲染时移除冗余 `title`（避免原生悬浮标签与玻璃 tooltip 同时出现），关闭/卸载时恢复。
- **右侧栏 / 底部工作台（better-sidebar 的全部侧边/底部组件）**：不再让组件各自黑底。把 `_rightbarCol` / `_bottomPanel` 作用域内的 DSH 背景 token（`--dsw-alias-bg-base/layer-1/layer-2/interactive-bg-active/button-ghost-active-fill`）映射为玻璃 tint，所有消费这些 token 的组件自动跟随：欢迎页卡片、全局待办（tabs/搜索/输入框/优先色卡片）、便笺、文件、任务管理、侧边对话、Git、线索收集、浏览器等；**终端 xterm 内联黑底（`.xterm-scrollable-element`）与 `.xterm-viewport` 重复黑层全部透明化，终端外层容器用 36% 轻玻璃 tint、tabBar/Shell 工具条 48%、按钮/下拉 25% 的层叠玻璃**，文字仍保持高对比。活动 tab 单独加柔白高光。**不新增 `backdrop-filter`**（保持静态材质性能）。
- **行内 code**：把 DSH-color-style 风格的深色实底替换为 `color-mix(label-primary 11%, transparent)` + hairline；只动背景/边线/内高光，不动 `color` 与字体。
- **主面板页**：自动化任务、便笺、技能、演示文稿、插件等页面的不透明根背景/顶栏遮罩改为透明；技能卡片改为淡玻璃内嵌层，便笺彩色卡片也改为毛玻璃（见下）。这样点进主面板后仍是整窗玻璃背景。
- **便笺墙玻璃卡**：`.dsh-tips-root .tips-card` 保留每条便笺的色相（天蓝/樱粉/靛蓝/琥珀/薄荷/石墨），但把不透明底色改为 46% tint + 柔和 blur + 斜向高光 + 强调色 hairline + 内高光/阴影；主面板、右侧栏与底栏的便笺墙统一，观感对齐「钉到桌面」的玻璃便笺。
- **玻璃配色**：整窗环境光色场不再写死，由 7 个颜色驱动：3 个底色渐变（起点/中段/终点）+ 4 个光斑（左上/右下/右上/左下）。内置 6 套：**极光蓝紫（默认）**、玫瑰暮光、青岚薄荷、琥珀日落、冰蓝星雾、森夜极光；浅色主题自动从同一组颜色混出粉彩版本。可在设置里点选；也可**新建自定义配色**：名称 + 7 个颜色选择器 + 实时预览，保存并应用；可保存多套（上限 16），支持再次应用 / 编辑 / 删除，删除当前选中自动回落 Aurora。自定义配色只改变整窗背景与预览，不改 Markdown 配色。
- **底部滚动处理（可选项）**：设置里先给出 A/B/C 三种方案供选择，默认 A；验证后可以只保留选中的一种。
- **A · 内容渐隐（推荐）**：以「最低可见内容控件（如复制/点赞/点踩/分享操作行、diff 卡按钮）底边 ↔ 输入框上界」的中点作为渐隐宽度（上限 120px），到输入框上方 2px 处完全透明；内容淡出而按钮始终清晰。mask 仍只作用于 `_viewArea`，但位置由 **CSS scroll-driven animation** 在合成线程跟随滚动；**滚动时不做任何 JS 测量或样式写入**，停下 140ms 后才扫描一次按钮恢复完整动态 gap。向下滚动时先把带收窄到 8px（按钮绝不会进入带内），停下再恢复。**流式输出时** viewArea 持续增高会不断触发滚动/尺寸变化：现在用 MutationObserver + ResizeObserver 只重置 settle 定时器，内容变化期间不会反复「收窄→全量按钮扫描→恢复」，整个内容停止变化 140ms 后才恢复一次完整 gap，静止外观不变。
  - **B · 底部 Dock 玻璃带**：在输入区背后按同一动态 gap 向上延伸局部渐入模糊；内容从后方流过并被模糊，操作按钮不被盖住。
  - **C · 同色渐隐遮罩**：用 sheet 同色半透明渐变按同一动态 gap 遮盖内容；稳妥但会有一条柔和色带。
- **顶部标题栏（可选项，仅 Windows 桌面版）**：把 preload 注入的 40px 标题栏条（`frame::before` / 原生 caption overlay）融入同一块玻璃；窗口按钮保留。通过匹配 preload 的探针 `span` 让原生 `titleBarOverlay` 变透明，并用 body style 轻推通知 preload 重新取色。
- **与配色方案解耦**：不覆盖 `--dsw-alias-label-*` 等墨色 token；玻璃底色 `color-mix(in srgb, var(--dsw-alias-bg-layer-*) …, transparent)` 随 palette 改变；深色/浅色各自适配边线与高光。
- **可调**：设置 → **毛玻璃主题**（独立设置分区，配色方案之后）：
  - **启用整窗毛玻璃**开关；
  - **玻璃浓度** 24%–85%（默认 48%）；
  - **浮层 / Dock 局部模糊** 6–40px（默认 28px；整窗静态材质不使用它）；
  - **顶部标题栏也使用毛玻璃**（Windows 桌面版；默认开启）；
  - **底部滚动内容处理** A / B / C（默认 A）；
  - **玻璃配色**：6 套内置色板 + 自定义多套保存/编辑/删除；
  - 整窗材质预览、恢复默认；下方状态行实时显示「当前 X% / Ypx · 开启/已关闭」，不会和滑杆值不一致。
- **持久化**：偏好写入 `localStorage`（`dsh.glass-theme.prefs.v1`）并镜像 cookie（DSH 本地端口变化后仍保留）；默认开启；关闭即移除属性与样式、内联 mask、滚动监听与 title 守卫，恢复 DSH 原样。
- **无副作用**：不写 DSH 安装目录，不修改会话、便笺或 Markdown；Host 半边为空。

## 安装

独立安装时在 DSH 插件管理器中添加本目录/包；随 [DSH-Scher](https://github.com/abuluoshuai/DSH-Scher) 由 `glass-theme` 行自动启用（默认开启）。

要求 DSH `>=0.3.0-rc.1 <0.4.0`（在 0.3.0-rc.4 上验证）。纯客户端插件：无需 Host 服务、无外部依赖。

## 与 DSH-color-style 的组合

- `dsh-color-style` 负责**颜色**（Markdown 阅读配色、会话状态色、任务栏闪烁）；`dsh-glass-theme` 只负责**整窗框架材质**。
- 同时开启：整窗玻璃底色从 color-style 的表面 token 混出；抽查 `h2 / p / a / code / pre / th / td` 的计算样式，开启与关闭毛玻璃前后颜色、字体、字号、字重完全一致。
- 例外：行内 `code` 的**背景/边线**由本主题故意改动（实底 → 半透明 tint），文字颜色和语法高亮仍由配色方案决定。
- 想回到纯配色：关闭「启用整窗毛玻璃」即可；配色方案不受影响。停用配色方案时，整窗毛玻璃使用当前深浅主题的 token。

## 已知边界

- 依赖 DSH 的 CSS Module 类名后缀与结构（`_frame`、`_sidebarCol`、`_rightbarCol`、`_header`、`_composerStack`、`_paneCard`、`_overlay` 等），在 DSH 0.3.0-rc.4 上核对；DSH 改结构后需跟着适配。
- 底部 A 的 mask 内联在 `_viewArea` 上：`mask-position` 由 `animation-timeline: scroll(nearest block)` 的视口渐变遮罩动画驱动；动画结束百分比按 `maxScroll / (viewAreaHeight - maskHeight)` 动态写入 `--dsh-glass-mask-end`（viewArea 通常比滚动视口高、在输入框上沿结束；直接用 0→100% 会让底部渐变整体上移 composerOffset，把最后几行藏进透明带；实测底部应为约 106.75% 而不是 100%）；不支持 scroll-driven animation 的旧 Chromium 才回退到 JS 写 `mask-position`；**滚动时不做控制扫描、不写样式**，scroll settle（140ms）才全量扫描一次内容按钮，算出「最低控件 ↔ 输入框上界」的中点；向下滚动时先收成 8px 保护按钮，停下后恢复完整 gap。B/C 的 gap 只写在 `composerSeat` 小子树。不会再往 `<html>` 写继承变量。`scroll` / `resize` 监听、底部面板 title 守卫与 Observer 都**只在主题开启时安装**，关闭/卸载即移除并清掉 gap、恢复 `title`；关闭状态下刷新也不会挂监听。切会话后若没有触发滚动会沿用旧值（下一次滚动即校正）；gap 扫描排除「回到底部」与轮次时间线；若没有内容控件则回落 A=100px / B/C=72px。
- 侧栏/底栏玻璃 tint 通过 `@property` 注册为 `<color>` 并在 `body` 上先解析成具体颜色，再作用域覆盖 `--dsw-alias-*`（否则自定义属性会形成 var 循环导致背景变透明）；因此只影响右侧栏与底部面板 subtree，不改主界面、左侧栏或弹到 body 的菜单/对话框。没有加局部 `backdrop-filter`，只是半透明底 + 原玻璃场透出。
- 顶部标题栏选项仅 Windows 桌面版生效：依赖 preload 的 `[data-windows-titlebar]`、`frame::before` 与原生 `titleBarOverlay` 探针；Web 端无效果。
- 自定义配色最多保存 16 套、名称最长 32 字；非法/缺失颜色会回落到 Aurora 默认色。便笺「钉到桌面」是 dsh-tips 的独立 Electron 透明窗，已自带玻璃材质，不由本插件重新配色。
- 整窗不做实时 `backdrop-filter`（静态背景场本来就是平滑渐变）；低端 GPU 上如仍觉得浮层模糊开销高，可降低「浮层 / Dock 局部模糊」或关闭主题。
- 只支持 Web/Electron 客户端的 Chromium（`backdrop-filter`、`color-mix`）；终端等纯 Xterm 内容不会被改色。
- 仅框架材质，不改变字体、字号、间距或 Markdown 排版；配色、字体大小仍由 DSH 与 DSH-color-style 控制。

## 文件

```
client.js          整窗主题 CSS、设置分区页面、偏好存储与开关（唯一运行逻辑）
lib/index.js       Host 空入口（插件行仍需要）
icon.svg           主题图标
cordis.patch.yml   独立安装时的 Loader patch
tests/selfcheck.cjs 无浏览器自检（单层结构、无 Markdown 选择器、设置与持久化）
```

## 许可

MIT
