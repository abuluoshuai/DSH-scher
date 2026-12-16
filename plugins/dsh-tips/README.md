# DSH-Tips · 便笺

贴在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 里的便签墙：**平时只显示标题，点开看 Markdown 详情**；可新建、编辑、删除，六种背景色；可在主面板、better-sidebar 右侧栏与底栏中显示。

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

## 开发与测试

```bash
npm test
```

覆盖：Host 存储（校验、排序、并发、持久化、损坏文件、**升级备份/旧数据兼容/新版本保护**）、HTTP API（CRUD、状态码、跨站拒绝、围栏）、Markdown 安全与时间格式、Client 模块挂载/注册接缝。

## 验证记录

- `npm test`：**24 / 24** 通过（Host + API + Client + 注册契约 + 升级数据保护 + Markdown 表格 + HMR 样式刷新）。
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
client.js        Client 单文件：store / HTTP / Markdown / UI / DSH 挂载与注册
preview.html     本地预览
design/          已确认的界面示意图与原型
docs/DESIGN.md   设计与实现规格
tests/           Node 内置测试
```

## 许可

MIT
