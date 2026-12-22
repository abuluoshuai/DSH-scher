# dsh-glass-theme · 毛玻璃主题

为 DeepSeek Harness 的**框架**加一层半透明磨砂玻璃材质：左侧栏、右侧栏、顶栏、输入区、面板卡片、菜单、弹层与设置窗口。它**只定义材质，不定义配色**；所有玻璃底色由当前 `--dsw-*` 表面 token 混出，因此可以和 [DSH-color-style](https://github.com/abuluoshuai/DSH-color-style) 的十套 Markdown 配色任意组合，**不改 Markdown 的文字、表格、代码块与语法高亮颜色**。

## 功能

- **毛玻璃框架材质**：侧栏 / 右侧栏 / 顶栏 / 输入卡片 / 控件卡片 / 菜单与弹层采用半透明玻璃底、背景模糊、细噪点、斜向高光、亮边和内阴影；窗口画布叠加柔和的蓝紫青环境光。
- **与配色方案解耦**：不覆盖 `--dsw-alias-label-*`、不写 Markdown 选择器；玻璃的 `background-color` 用 `color-mix(in srgb, var(--dsw-alias-bg-layer-*) …, transparent)` 从当前配色表面混出，所以换配色方案时玻璃底色跟着变，Markdown 阅读配色保持原样。深色与浅色方案分别有独立的边线/高光强度。
- **可调**：设置 → **毛玻璃主题**（独立设置分区）：
  - **启用毛玻璃框架**开关；
  - **玻璃不透明度** 30%–95%（默认 62%，只调玻璃底色，文字保持不透明）；
  - **模糊强度** 6–40px（默认 22px）；
  - 实时材质预览、恢复默认。
- **持久化**：偏好写入 `localStorage`（`dsh.glass-theme.prefs.v1`）并镜像到 cookie，DSH 本地端口变化后仍保留；默认开启。
- **无副作用**：不写 DSH 安装目录，不修改会话、便笺或 Markdown；关闭开关即移除属性与样式表，恢复原样。Host 半边为空。

## 安装

独立安装时在 DSH 插件管理器中添加本目录/包；随 [DSH-Scher](https://github.com/abuluoshuai/DSH-Scher) 由 `glass-theme` 行自动启用（默认开启）。

要求 DSH `>=0.3.0-rc.1 <0.4.0`（在 0.3.0-rc.4 上验证）。纯客户端插件：无需 Host 服务、无外部依赖。

## 与 DSH-color-style 的组合

- 两者独立：`dsh-color-style` 负责**颜色**（十套 Markdown 阅读配色、会话状态色、任务栏闪烁）；`dsh-glass-theme` 只负责**框架材质**（半透明、模糊、高光、边线、圆角/阴影）。
- 同时开启时实际顺序由样式层叠决定；`dsh-glass-theme` 用 `!important` 固定框架层的材质，并仅对结构容器（`_sidebarCol`、`_rightbarCol`、`_header`、`_composerStack`、`_paneCard`、`_overlay`、`role=menu/dialog` 等）生效，**没有** Markdown / 消息正文选择器。
- 想回到纯配色：关闭「启用毛玻璃框架」即可，配色方案不受影响；反之停用配色方案，毛玻璃仍使用当前默认深浅主题的 token。

## 已知边界

- 依赖 DSH 的 CSS Module 类名后缀与结构（如 `_sidebarCol`、`_rightbarCol`、`_composerStack`、`_paneCard`、`_overlay`），这些在 DSH 0.3.0-rc.4 上核对；DSH 改结构后需跟着适配。
- 只支持 Web/Electron 客户端的 Chromium（`backdrop-filter`、`color-mix`）；终端等纯 Xterm 内容不会被改色。
- 模糊是客户端的背景模糊，不是系统级桌面透明；大量 `backdrop-filter` 在低端 GPU 上可能略增开销，可降低「模糊强度」或关闭主题。
- 仅框架材质，不改变字体、字号、间距或 Markdown 排版；配色、字体大小仍由 DSH 与 DSH-color-style 控制。

## 文件

```
client.js          主题 CSS、设置分区页面、偏好存储与开关（唯一运行逻辑）
lib/index.js       Host 空入口（插件行仍需要）
icon.svg           主题图标
cordis.patch.yml   独立安装时的 Loader patch
```

## 许可

MIT
