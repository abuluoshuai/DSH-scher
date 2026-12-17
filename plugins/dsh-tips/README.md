# DSH-Tips · 便笺

贴在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 里的便签墙：**平时只显示标题，点开看 Markdown 详情**；可新建、编辑、删除，六种背景色；可在主面板、better-sidebar 右侧栏与底栏中显示。0.2.0 起还可以**钉到桌面**：置顶、可拖动/缩放、半透明磨砂玻璃、透明度 30–95% 可调；0.2.1 起默认是**只显示标题的小卡片**，卡片底部有「标题 ⇄ 全文」开关，点击卡片展开详情。

![DSH-Tips 界面示意图](design/界面示意图.png)

> 设计稿与可交互原型在 `design/`；界面示意为 v2（4 列小卡、底栏 `+` 菜单选择、better-sidebar 注册）。

## 功能

- **便笺墙**：4 列小卡（窄容器自动 2 列），只显示标题、颜色、时间；点击进入详情。
- **Markdown 详情**：标题（h1–h6）、列表/任务清单、**表格**（支持列对齐、可省略外侧竖线、单元格内格式与行内代码；带外框、表头底色、列间竖线与行线）、引用、代码块、分割线、加粗/斜体/删除线/行内代码、http(s) 链接；原始 HTML 会被转义，不执行。
- **新建 / 编辑 / 删除**：编辑页支持 Markdown 工具栏；删除前二次确认；删完显示空态。
- **六种背景色**：靛紫、暖黄、薄荷、樱粉、天蓝、石墨；详情页可快捷换色，编辑页有完整色板。
- **三处入口，同一份数据**：
  - 左上角导航「便笺」→ 全屏主面板；
  - better-sidebar 右侧栏：空白时点引导卡片「便笺」，已有标签时从 `+` 菜单选择；在侧边栏内显示（窄栏 2 列）；
  - better-sidebar 底栏：点 `+` 菜单选择「便笺」，作为底栏标签显示（宽栏 4 列紧凑卡）。
- **持久化**：Host 写入 `$DSH_HOME/dsh-tips/notes.json`（原子写入、串行化、首次写入前保留 `notes.json.bak`），跨 DSH 重启与插件升级保留。
- **桌面置顶便笺（0.2.0–0.2.2）**：卡片右上角 📌 或详情页「钉到桌面」→ 独立无边框小窗；**默认只显示标题的 340×140 小卡片（标题模式）**，卡片底部「标题 ⇄ 全文」左右开关切换全文（380×460）；点击紧凑卡片/标题也可展开详情；磨砂玻璃半透明、底部滑杆调透明度；pin 置顶、拖动/缩放；全文模式可编辑；关闭只撤下桌面、不删便笺。

## 安装

### 作为 DSH-Scher 子插件

默认已包含在 [DSH-Scher](https://github.com/abuluoshuai/DSH-scher) 中，安装 Scher 时默认开启。

### 单独安装

在 DSH 的插件管理器中安装本目录（本地绝对路径）；本机用 `plugin_manager install_bundle` 指向 `E:\DSH\插件开发\DSH-Tips` 实测可直接加载。也可把本目录作为 profile 依赖；`cordis.patch.yml` 已包含 `dsh-tips` 行（`config.home` 可覆盖数据目录）。

> 如果同时启用了 DSH-Scher（其中已内置 dsh-tips 行），请先停用单独安装的 dsh-tips，避免同一插件双挂。

## 使用

- 点击左上角「便笺」打开全屏便笺墙；右上角「新建便笺」。
- 点击卡片 → 详情；右上角色点直接换色、「编辑」「删除」；`Esc` 或「全部便笺」返回。
- 编辑页：标题、Markdown 工具栏、正文、背景色；`Ctrl/Cmd + Enter` 保存；顶部「删除便笺」。
- better-sidebar：右侧栏空白时点引导卡片「便笺」；已有标签时点标签栏的 `+` 选择「便笺」；底栏点 `+` 选择「便笺」。关闭标签后可从 `+` / 引导卡片再次打开。
- 钉到桌面：鼠标移到便笺卡片右上角点 📌，或在详情页点「钉到桌面」。新窗口默认是**只显示标题的小卡片（340×140）**：点卡片主体/标题 → 展开全文（380×460）；底部左侧「标题 ⇄ 全文」滑动开关随时切换（左=只标题、右=全文）；底部「磨砂」滑杆实时调透明度（30–95%，默认 68%）；右上角 📌 切换置顶、× 取消桌面显示；全文模式右上角笔进入编辑。再次点 DSH 卡片上的图钉可重新聚焦/移除；卡片图标高亮表示当前在桌面。

## 桌面置顶便笺（0.2.0）

- **窗口与两种显示模式**：无边框透明 `BrowserWindow`（每条便笺一个窗口，共用一个 Electron Helper 进程）；默认 `alwaysOnTop` + `skipTaskbar` + 全虚拟桌面可见；标题栏拖动，边缘/右下角可缩放。新窗口默认 **340×140 的标题模式（mode: 'title'）**：只显示标题/时间/色点与底部控件，编辑按钮隐藏；点卡片主体或标题即切换并持久化为 **全文模式（mode: 'full'，默认 380×460）**，显示完整 Markdown、编辑与透明度；全文模式点正文不会收起，用底部「标题 ⇄ 全文」开关切回。两种模式分别记住尺寸（`titleWidth/titleHeight`、`fullWidth/fullHeight`），`x/y` 共享；位置、pin、透明度、模式按便笺保存在 `$DSH_HOME/dsh-tips/desktop.json`，DSH 重启后恢复上次仍打开的桌面便笺（旧 state 的 width/height 迁移为 full 尺寸，mode 缺省 title）。
- **磨砂玻璃与透明度**：六色（靛紫/暖黄/薄荷/樱粉/天蓝/石墨）半透明 tint，叠加噪点、高光、亮边、阴影、圆角；**标题/全文两种模式底部都保留「磨砂」滑杆**，调 **30%–95%** 透明度（默认 68%，文字保持不透明）。Windows 10 上桌面背景**不做原生高斯模糊**，为 CSS 磨砂质感 + 半透明透视；不依赖 Win11 才有的原生 acrylic。
- **pin**：置顶 pin 默认开启，点标题栏 📌 切换 `alwaysOnTop`；取消后是普通窗口（不占任务栏）；关闭 × 只移出桌面，不删便笺；删除便笺时 Host 自动关闭对应窗口。**标题/全文两种模式都用带 5px 阈值的自定义标题栏拖动**（紧凑模式不吞点击；全文模式仅标题栏可拖，正文仍可选中/操作；光标 grab→grabbing），不再依赖 Electron 原生 drag region。
- **编辑**：全文模式点笔可改标题/正文（Markdown 可继续用）；标题模式先点击展开（或拨到全文）再编辑；编辑时模式开关禁用，避免未保存内容被收起丢弃。保存通过 Host 的 notes store（原子写、备份、`updatedAt` 同步）；若 DSH 主界面同时改过，会提示选择载入最新或仍然保存。DSH 主界面编辑后会同步到桌面窗。
- **运行前提**：需要本机图形桌面。桌面窗按需复用 `$DSH_HOME/electron`（与 dsh-pet 共用的 Electron 45.5.0 缓存）；缺失时会按需下载（首次可能要等一会儿，约 100MB 级），也可设置 `DSH_TIPS_ELECTRON_PATH` / `DSH_TIPS_ELECTRON_DIR` 等环境变量（见 `lib/electron-runtime.js`）。DSH Web 远程/无头服务器没有图形桌面时不会显示钉按钮；已有笔记仍可正常用。
- **数据安全**：`notes.json` 格式与备份逻辑不变；桌面状态单独放 `desktop.json`，Helper 的 Chromium profile 在 `$DSH_HOME/dsh-tips/helper-profile`；Helper 不直接写 notes 文件，只经带随机 token 的本机 bridge 走 Host 的 store。DSH 退出或 Host 被杀后 Helper 自动退出。
- **已知边界**：Win11/macOS 原生材质未在本机 Windows 10 上验证；Linux 原生 Wayland 的置顶行为取决于桌面环境（与 pet 同源限制）；暂不做“锁定位置/点击穿透”；不支持从 DSH 卡片直接拖到桌面（用图钉按钮弹出后拖动窗口）。

## 本地预览

不启动 DSH 也可以看界面与交互：

```bash
# 用浏览器直接打开 preview.html（使用 localStorage 的示例便笺）
# 或起一个静态服务器
python -m http.server 8080
# http://127.0.0.1:8080/preview.html
# 窄侧栏：preview.html?variant=tab
# 宽底栏：preview.html?variant=tab&width=wide
```

`design/` 目录保留了界面示意图、可交互原型与单页 PNG。

### 表格写法

标准写法与省略外侧竖线的写法都支持：

```markdown
| 名称 | 数量 | 备注 |
| :--- | ---: | :---: |
| 苹果 | 3 | 现买 |

1|2|3
-|-|-
a|b|c
```

## 升级与数据保护

升级 dsh-tips 或 DSH-Scher **不会影响已有便笺**：

- 便笺数据固定在 `$DSH_HOME/dsh-tips/notes.json`，位于插件安装目录之外；更新、重装、换版本只替换程序文件，不删除/不改写这份数据。
- 每次 Host 启动后的第一次写入，会先把启动时读到的文件复制为 `notes.json.bak`；之后本进程内不再覆盖它。升级或误操作后可用该备份恢复。
- 读取兼容旧数据：缺少正文/标题/时间戳的便笺仍能显示；未来版本新增的背景色键会原样保留（当前版本按默认色显示），不会让整面便笺墙报错。
- 如果数据文件来自**更新版本**的 DSH-Tips，旧版会明确拒绝读写并保持原文件不变，避免覆盖新版数据。
- 数据版本升级规则：`lib/store.js` 的 `VERSION` 只在提供迁移时递增；旧版本数据必须继续可读，第一次写入前由 `.bak` 保护。卸载插件也不会删除 `$DSH_HOME/dsh-tips`，只有手动删除该目录才会清空便笺。
- 桌面状态在 `$DSH_HOME/dsh-tips/desktop.json`，与 `notes.json` 相互独立；窗口记录含 `mode`（title/full）、当前 `width/height`、`titleWidth/titleHeight`、`fullWidth/fullHeight`、`x/y`、`pinned`、`opacity`、`focusAt`；删掉它只会重置窗口位置/置顶/透明度/显示模式/恢复列表，不会丢便笺内容。

## 开发与测试

```bash
npm test
```

覆盖：Host 存储（校验、排序、并发、持久化、损坏文件、**升级备份/旧数据兼容/新版本保护**）、HTTP API（CRUD、状态码、跨站拒绝、围栏）、Markdown 安全与时间格式、Client 模块挂载/注册接缝、桌面状态/desktop API/bridge 令牌/窗口逻辑与 Helper 逻辑。

桌面窗口的真实 Electron 端到端测试默认跳过（CI 无图形环境）；本机可用：

```bash
DSH_TIPS_E2E=1 npm run test:e2e
```

## 验证记录

- `npm test`：**64 项**（61 通过 + 3 个真实 Electron E2E 默认跳过）；`DSH_TIPS_E2E=1 npm run test:e2e` 时真实 Electron 3/3 通过（默认 compact/点击展开/开关切回/两模式尺寸记忆/编辑/pin/透明度/关闭/重启恢复/Host 生命周期）。原 24 项（Host + API + Client + 注册契约 + 升级数据保护 + Markdown 表格 + HMR 样式刷新）继续通过。
- 真实 DSH（Desktop 0.3.0-rc.2）独立安装 dsh-tips 0.1.0 后实测：
  - 左上角「便笺」→ 主面板；新建 → 详情 Markdown → 返回 → 换色 → 删除二次确认 → 空态；
  - 右侧栏引导卡片「便笺」→ 侧栏内显示（793px 宽容器自动 2 列）并可在侧栏内新建；
  - 底栏 `+` 菜单 →「便笺」→ 底栏标签（宽容器 4 列紧凑卡），与右侧栏共享同一份便笺数据；
  - `GET /api/dsh-tips/notes` 与 `$DSH_HOME/dsh-tips/notes.json` 同步。
  - 表格笔记（`1|2|3` / `-|-|-` / `a|b|c`）在预览与真实渲染器中均显示为 3 列表格；原便笺正文不改写。
  - 表格样式带清晰外框、表头底色与列间竖线；旧页面残留的样式表会在模块加载时原地刷新（HMR 安全）。
- DSH-Scher 0.9.43：`node --test` 18/18 通过；`select-modules.mjs` 默认选中 dsh-tips；本地 profile 已刷新到 0.9.43，重启 DSH 后由 Scher 行加载（与独立安装二选一）。

## 结构

```
lib/index.js     Host 插件入口
lib/store.js     笔记模型 + JSON 原子持久化
lib/routes.js    /api/dsh-tips HTTP API + 同源/回环守卫
lib/desktop.js   桌面便笺管理器（状态、窗口恢复、Helper 生命周期）
lib/electron-runtime.js  Electron 定位/下载/启动参数
lib/bridge.js    Helper 用的本机 token bridge（仅 127.0.0.1）
client.js        Client 单文件：store / HTTP / Markdown / UI / DSH 挂载与注册
runtime/electron-helper/  桌面临时窗：main/preload/renderer/glass.css/markdown.js
preview.html     本地预览
design/          已确认的界面示意图与原型
docs/DESIGN.md   设计与实现规格
tests/           Node 内置测试
```

## 许可

MIT
