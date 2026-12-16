---
name: liquidglass
description: 使用 dilmurod3037729-max/liquidglass 在 Web、Qt/PySide6 或 Windows 桌面上实现实时液态玻璃（折射、色散、菲涅尔、磨砂）效果。当用户提到 liquidglass、液态玻璃/玻璃拟态折射、WebGL2 玻璃效果、PySide6/Windows 原生玻璃面板或需要集成该库时使用。
metadata:
  upstream: "https://github.com/dilmurod3037729-max/liquidglass"
  license: "MIT"
---

# liquidglass

[liquidglass](https://github.com/dilmurod3037729-max/liquidglass) 用物理光学方式计算真实的液态玻璃效果：边缘折射、色散、菲涅尔反射、全内反射、磨砂与实时形状融合，覆盖 Web、C++/Qt、Windows 原生与 PySide6。该仓库本身是跨平台图形库（WebGL2 / OpenGL / Direct3D 11），**不是**自带 `SKILL.md` 的技能仓库；本文件是 sch-skills 提供的使用技能，上游代码不随技能打包。

- 原项目：https://github.com/dilmurod3037729-max/liquidglass
- 演示：https://dilmurod3037729-max.github.io/liquidglass/web/demo/
- 许可证：MIT；不隶属于 Apple，也不受其背书。

## 选平台（先看用户目标）

| 目标 | 技术 | 上游目录 | 说明 |
| --- | --- | --- | --- |
| 浏览器 / Electron | WebGL2 | `web/` | 已上 npm：`@dilmurod3037729/liquidglass-web` |
| C++17 / Qt 6 / OpenGL 3.3 | OpenGL | `core/` | C++ 核心与 Qt 6 后端 |
| Windows 11 任意窗口/弹窗 | Direct3D 11 | `win-native/` | 预构建 `lgwin.dll` 在 releases；Windows 10 未验证 |
| PySide6 应用 | Direct3D 11 / OpenGL | `python/` | 从源码运行；可把现有按钮变成玻璃 |

## 工作流程

1. **先读上游当前 README 与对应平台目录的 README**，不要凭记忆写 API：
   ```bash
   git clone --depth 1 https://github.com/dilmurod3037729-max/liquidglass.git third_party/liquidglass
   ```
   主要看 `README.md`、`web/README.md`、`python/README.md`、`core/`、`win-native/`。
2. **Web 场景**（最常见）：
   ```bash
   npm install @dilmurod3037729/liquidglass-web
   ```
   ```js
   import { createLiquidGlass } from '@dilmurod3037729/liquidglass-web'

   const glass = createLiquidGlass(canvas, { mode: 'glass', source: sceneCanvas })
   glass.add({ w: 220, h: 58, radius: 29 }, { x: 300, y: 200 }, labelElement)
   glass.params.bevel = 18
   ```
   关键限制：WebGL 读不到页面 DOM，`source` 必须是用户提供的 canvas / 图片 / 视频；若要折射真实页面 DOM，需要换原生 Windows 后端。本地 demo：`node web/scripts/serve.mjs`，打开 `http://localhost:5173/demo/`。
3. **PySide6 / Windows 原生**：按 `python/README.md` 的示例，把 `lgwin.dll`（从 [releases](https://github.com/dilmurod3037729-max/liquidglass/releases/latest) 下载或 `win-native\build_dll.bat` 构建，需要 VS C++ 工作负载）放到 `win-native/` 后运行 `python python\popup_demo.py` 或集成到用户应用。原生后端只支持 Windows 11，需要硬件 D3D11 GPU；受保护窗口（DRM 视频）与窗口阴影不可见；DLL 未签名，SmartScreen 可能提示。
4. **C++ / Qt 6**：查看 `core/` 的构建说明与 Qt 6 后端示例，先确认 OpenGL 3.3 与 Qt 版本。
5. **验证**：Web 可运行 `cd web && npm test`；原生/Python 运行对应 demo；如果环境缺少 GPU/Windows 11，如实说明限制，不要假装效果已验证。

## 注意

- 该技能只提供上游项目的路由/集成指引，**不包含** liquidglass 源码或 `lgwin.dll`；需要时按上述方式拉取依赖，并告知用户来源与许可证。
- 不要修改 DSH 自己的安装目录；只在用户项目/工作区内操作。
- 成本提醒：多个原生玻璃弹窗各自有全桌面透明覆盖层与捕获开销；先按上游 README 评估再建议。
