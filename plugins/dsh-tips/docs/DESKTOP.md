# 桌面置顶便笺（dsh-tips 0.2.0）

## 组成

- **Host**（`lib/desktop.js` + `lib/bridge.js` + `lib/electron-runtime.js`）：管理 `desktop.json`、按需定位/下载 Electron、启动与停止一个 Helper、开一个仅 127.0.0.1 的随机端口 token bridge。
- **Helper**（`runtime/electron-helper/`）：独立 Electron 进程；轮询 bridge 的 notes/desktop 状态，为每条 `open` 的便笺建一个无边框透明 `BrowserWindow`；用户操作（拖动/缩放/pin/透明度/编辑/关闭）回写 bridge。一个 Helper 承载多条便笺；没有打开的便笺或 Host 退出后自动结束。
- **Client**（`client.js`）：便笺卡片右上角与详情页的「钉到桌面」按钮；每 2.5 秒同步一次 `GET /api/dsh-tips/desktop` 的 open 集合，卡片图钉高亮。

## Host API（同源/回环/Connection 围栏与 notes 相同）

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/api/dsh-tips/desktop` | `{ open: string[], available: boolean, error?: string }` |
| POST | `/api/dsh-tips/desktop/open` | 请求 `{id}`；打开/聚焦桌面窗；首次可能下载 Electron 并等待；404/503 带可读 message |
| POST | `/api/dsh-tips/desktop/close` | 请求 `{id}`；取消钉在桌面（幂等），不删便笺 |

`DELETE /api/dsh-tips/notes/:id` 成功后 Host 同时清理桌面状态；`GET desktop` 会过滤已不存在的便笺。

## 状态

`$DSH_HOME/dsh-tips/desktop.json`（原子写；独立于 notes.json）：

```json
{
  "version": 1,
  "open": ["note-id"],
  "windows": {
    "note-id": {
      "x": 100, "y": 100, "width": 340, "height": 140,
      "mode": "title", "titleWidth": 340, "titleHeight": 140,
      "fullWidth": 380, "fullHeight": 460,
      "pinned": true, "opacity": 0.68, "focusAt": 0
    }
  }
}
```

- `mode` 默认 `"title"`：新窗口/旧 state 都是小卡片（340×140，最小 300×124）；点卡片或开关到 `"full"` 时恢复 full 尺寸（默认 380×460，最小 300×240）。最大 1200×1600。`width/height` 始终是当前模式尺寸；`titleWidth/titleHeight`、`fullWidth/fullHeight` 分别记住两种模式尺寸；旧 state 的 `width/height` 迁移为 full 尺寸。坐标/尺寸为 Electron DIP；`x/y` 两模式共享；Helper 恢复时用 `screen`/`workArea` 做基本可见区夹回。
- `pinned` 默认 `true`（alwaysOnTop），`opacity` 默认 0.68，范围 0.30–0.95；两种模式 footer 都保留磨砂透明度滑杆。
- Helper Chromium profile 位于 `$DSH_HOME/dsh-tips/helper-profile`；不要手动删正在运行的 profile。

## Helper 行为

- Electron：优先 `DSH_TIPS_ELECTRON_PATH`，其次 `$DSH_HOME/electron`（与 dsh-pet 共用，默认 45.5.0）；缺失时用 `@electron/get` + `@electron-internal/extract-zip` 按需下载到该目录（可用 `DSH_TIPS_ELECTRON_DIR` / `DSH_TIPS_ELECTRON_MIRROR` / `DSH_TIPS_ELECTRON_VERSION` / `DSH_TIPS_ELECTRON_DOWNLOAD_TIMEOUT_MS` 调整；`DSH_TIPS_ELECTRON_NO_SANDBOX=1` 可在部分 Linux 环境加 `--no-sandbox`）。
- 窗口：`transparent:true`、`frame:false`、`resizable:true`；默认 `setAlwaysOnTop(true, level)`、`setSkipTaskbar(true)`、`setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true})`；pin 关闭后取消置顶并允许任务栏显示。**两种模式的标题栏都用 5px 阈值的自定义拖动**（标题栏 `-webkit-app-region:no-drag`，renderer 指针手势 → `beginMove` → main 跟光标移窗）：紧凑模式整张非交互卡片可拖且不吞点击，全文模式只有标题栏可拖（正文可正常选择/操作）；拖动中光标 grabbing，松手写回 x/y。不要改回原生 `drag` region（它嵌在 no-drag 玻璃卡片里时全文模式会拖不动）。
- 显示模式：紧凑标题模式只显示标题/时间/色点与底部控件（含 pin、关闭、透明度与 `标题 ⇄ 全文` 开关，编辑隐藏）；点卡片主体/标题或拨到全文展开；开关是 `role="switch" aria-checked`，可键盘操作；编辑时禁用开关；切换持久化 `mode`。全文模式点正文不收起。
- 玻璃：`glass.css` 用六色 CSS 变量 + 多层半透明渐变、SVG 噪点、高光、边框与阴影；`--glass-alpha` 由底部滑杆实时控制（0.30–0.95）。Win10 没有原生背景模糊；不依赖 Win11 acrylic。
- 编辑：标题/正文保存走 bridge 的 `/note` → Host `store.update`；Helper 对比 `updatedAt` 检测外部修改并让用户选「载入最新 / 仍然保存」。磁盘上 `notes.json` 只由 Host 写。
- 安全：bridge 每次启动生成随机 32 字节 token，只经 spawn env 给 Helper main；renderer 不接触 token；`contextIsolation:true`、`nodeIntegration:false`；CSP 禁止外连与内联脚本；笔记 HTML 转义后再生成受控 Markdown 标签。
- 无图形环境（Linux 无 DISPLAY/WAYLAND_DISPLAY）不启动；`DSH_TIPS_DESKTOP_FORCE=1` 可强制（测试用）。

## 测试

- `npm test`：65 项（62 通过 + 3 个真实 Electron 测试默认跳过；CI 无图形）。
- 本机真实 Electron：`DSH_TIPS_E2E=1 npm run test:e2e`。
- 排查：查看 DSH 日志里的 `dsh-tips`/Helper 输出；`$DSH_HOME/electron` 缓存是否完整；设置 `DSH_TIPS_ELECTRON_PATH` 指向可执行文件；Linux Wayland 可参考 dsh-pet 的 XWayland 说明。
