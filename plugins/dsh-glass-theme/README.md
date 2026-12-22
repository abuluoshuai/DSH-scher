# dsh-glass-theme · 毛玻璃主题

把**整个 DSH 窗口**做成**一整块连续的毛玻璃**：整窗只有**一层**平滑的毛玻璃材质——同一层底色、同一层背景模糊、同一层柔光高光与亮边，**没有颗粒 / 高斯噪点**。左侧栏、右侧栏、顶栏、输入区与卡片都只是这块玻璃上的内容，用极细的 hairline 轻轻分隔，**不再分别套玻璃背景、模糊、圆角边框或阴影**，所以不会出现一块块玻璃交界的接缝。整体观感对齐设置页的「整窗预览」：通透的蓝紫青渐变场 + 一整张光洁的玻璃。

它只定义**框架材质**，不定义配色：玻璃底色由当前 `--dsw-alias-bg-layer-*` 表面 token 混出，可与 [DSH-color-style](https://github.com/abuluoshuai/DSH-color-style) 的十套 Markdown 阅读配色任意组合；**没有任何 Markdown / 消息正文选择器**，不改文字、表格、代码块与语法高亮颜色。

## 设计

- **一整块玻璃**：`[class*="_frame"]`（整个应用外框）是唯一带 `backdrop-filter`、底色、柔光高光与亮边的表面；背景是与预览一致的蓝→紫→青通透色场（深色是鲜明蓝紫青，浅色是对应的粉彩色场），**不叠加颗粒噪点 / 噪点纹理**。
- **结构全部透明**：侧栏、右侧栏、顶栏、底部面板、中央会话根节点、输入区都 `background: transparent`，没有各自的模糊或玻璃边框；分隔只剩 `1px` 的 hairline。
- **轻量内嵌区**：输入卡片、`newSession` 按钮和 pane 卡片只保留极淡的同色系底色与 hairline（无模糊、无独立玻璃阴影），看起来仍属于同一块玻璃。
- **顶部 / 左下角细节**：左上角品牌区透明（不受配色方案品牌作用域的不透明底影响）；`新会话` 只对按钮本体用透明底 + hairline，不再嵌套深色框；顶部 `IDE 模式` 开关改成安静的文字 chip（hover 才轻亮）；左侧栏底部隐藏原生不透明 `scrollFade`，用 `mask-image` 让列表自然溶入整窗玻璃。
- **仅浮层更浓**：菜单、对话框、设置窗口使用同家族但更浓一档的玻璃（同一套柔光与亮边，同样无噪点），因为它们是盖在整窗之上的浮层，不属于框架分块。
- **与配色方案解耦**：不覆盖 `--dsw-alias-label-*` 等墨色 token；玻璃底色 `color-mix(in srgb, var(--dsw-alias-bg-layer-*) …, transparent)` 随 palette 改变；深色/浅色各自适配边线与高光。
- **可调**：设置 → **毛玻璃主题**（独立设置分区，配色方案之后）：
  - **启用整窗毛玻璃**开关；
  - **玻璃浓度** 24%–85%（默认 48%）；
  - **整窗模糊强度** 6–40px（默认 28px）；
  - 整窗材质预览、恢复默认；下方状态行实时显示「当前 X% / Ypx · 开启/已关闭」，不会和滑杆值不一致。
- **持久化**：偏好写入 `localStorage`（`dsh.glass-theme.prefs.v1`）并镜像 cookie（DSH 本地端口变化后仍保留）；默认开启；关闭即移除属性与样式表，恢复 DSH 原样。
- **无副作用**：不写 DSH 安装目录，不修改会话、便笺或 Markdown；Host 半边为空。

## 安装

独立安装时在 DSH 插件管理器中添加本目录/包；随 [DSH-Scher](https://github.com/abuluoshuai/DSH-Scher) 由 `glass-theme` 行自动启用（默认开启）。

要求 DSH `>=0.3.0-rc.1 <0.4.0`（在 0.3.0-rc.4 上验证）。纯客户端插件：无需 Host 服务、无外部依赖。

## 与 DSH-color-style 的组合

- `dsh-color-style` 负责**颜色**（Markdown 阅读配色、会话状态色、任务栏闪烁）；`dsh-glass-theme` 只负责**整窗框架材质**。
- 同时开启：整窗玻璃底色从 color-style 的表面 token 混出；抽查 `h2 / p / a / code / pre / th / td` 的计算样式，开启与关闭毛玻璃前后颜色、字体、字号、字重完全一致。
- 想回到纯配色：关闭「启用整窗毛玻璃」即可；配色方案不受影响。停用配色方案时，整窗毛玻璃使用当前深浅主题的 token。

## 已知边界

- 依赖 DSH 的 CSS Module 类名后缀与结构（`_frame`、`_sidebarCol`、`_rightbarCol`、`_header`、`_composerStack`、`_paneCard`、`_overlay` 等），在 DSH 0.3.0-rc.4 上核对；DSH 改结构后需跟着适配。
- 整窗 `backdrop-filter` 是一层大范围模糊，不再叠加多个模块级滤镜；低端 GPU 上如觉得开销高，可降低「整窗模糊强度」或关闭主题。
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
