# DSH-Tips 便笺 · 设计与实现规格

> 状态：已确认设计（v2），进入实现。对应界面示意图见 `design/界面示意图.png`，可交互原型见 `design/ui-mockup.html` 与 `design/entries.html`。

## 1. 产品形态

- **主面板**：左上角导航「便笺」→ 全屏便笺墙；4 列小卡，只显示标题、颜色、时间；点卡片进入 Markdown 详情。
- **better-sidebar 右侧栏**：便笺注册为 better-sidebar 标签类型；右侧栏 `+` 菜单选「便笺」后显示在侧边栏（容器窄时自动 2 列小卡）。
- **better-sidebar 底栏**：底栏 `+` 菜单可选「便笺」；选中后作为底栏标签显示紧凑便笺墙（宽时 4 列）。
- 三处入口共用同一份 Host 数据与同一套 UI 逻辑；不固定占用底栏，左侧导航入口始终保留。

## 2. 数据模型

`$DSH_HOME/dsh-tips/notes.json`：

```json
{
  "version": 1,
  "notes": [
    {
      "id": "uuid",
      "title": "标题（≤120 字）",
      "body": "Markdown 原文（≤200000 字）",
      "color": "indigo | amber | mint | pink | sky | graphite",
      "createdAt": 1797433660000,
      "updatedAt": 1797433660000
    }
  ]
}
```

- 写入时 `color` 只允许六种预设：`indigo`（靛紫）、`amber`（暖黄）、`mint`（薄荷）、`pink`（樱粉）、`sky`（天蓝）、`graphite`（石墨）；默认 `indigo`。读取时保留未知色值（当前版本按默认色显示），避免未来版本新增色键后旧数据报错。
- 列表按 `updatedAt` 降序，其次 `createdAt` 降序。
- 空标题保存为 `无标题便笺`；空正文允许。
- 笔记是全局的（不按 session 隔离），主面板/右侧栏/底栏共享。

## 3. Host API（`/api/dsh-tips`）

- `GET /api/dsh-tips/notes` → `{ ok: true, value: { notes } }`
- `POST /api/dsh-tips/notes`，body `{ title?, body?, color? }` → 201 `{ ok: true, value: { note } }`
- `PATCH /api/dsh-tips/notes/:id`，body 局部 `{ title?, body?, color? }` → `{ ok: true, value: { note } }`
- `DELETE /api/dsh-tips/notes/:id` → `{ ok: true, value: { id } }`
- 错误：`{ ok: false, error: { code, message } }`，状态码 400/403/404/405/413/500。
- 路由守卫沿用系统监控插件的模式：Connection 围栏（若存在）→ 直连回环 → 同源页面；写入不开放给跨站。
- 写入串行化 + 临时文件原子替换；文件不存在视为空列表；文件损坏返回明确错误，不静默丢数据。

## 4. Client 结构

- `client.js`：单文件 Client 模块（`window.__ModuleLoader__.load`），不依赖构建/外部包。
  - 纯 JS 状态层：`createTipsStore({ api })`，共享 notes/status/error；HTTP API + 预览用 Memory API。
  - 纯 JS UI：`createApp({ variant: 'main' | 'tab', store })`，命令式 DOM；无 React 渲染依赖，便于预览与单测。
  - React 薄包装：`require('react')` 后负责挂载/卸载 UI、提供侧栏图标，并向 DSH 注册入口。
  - Markdown：内置轻量 GFM 子集渲染器，先整体 HTML 转义，再生成安全标签；链接仅允许 `http(s)`；不渲染原始 HTML。支持标题 h1–h6、列表/任务清单、**表格（外侧竖线可选、列对齐、单元格内行内格式、行内代码中的竖线、转义竖线；外框/表头底色/列间竖线/行线）**、引用、代码块（``` / ~~~）、分割线、粗体/斜体/删除线、行内代码与 http(s) 链接；表格仅在表头行与分隔行单元格数一致时识别。`ensureStyle()` 在模块加载时原地刷新 `<style id="dsh-tips-style">`，避免 HMR 后旧样式表残留。
  - 视图：列表 → 详情 → 编辑；删除二次确认；空态；加载/错误/重试；六色切换；`Esc` 返回；`Ctrl/Cmd+Enter` 保存。
- 注册（`apply(ctx)`，插件 `inject: ['slots']`）：
  - `sidebar.panellist`：`id: dsh-tips`，`order: 87`，label `便笺`；图标组件接收 `{ size, active }`；点击由 DSH 打开主面板。
  - `main`：`key: dsh-tips`。
  - `betterSidebar`：`ctx.inject(['betterSidebar'], ...)` 可选注入；`registerTab({ id: 'dsh-tips:tips', title: '便笺', description: '便笺墙：随手记下，点开看 Markdown 详情', icon, order: 41, single: true, component })`；不设 `bottomOnly`，因此同时出现在右侧栏与底栏的 `+` 菜单，可显示在两者中。未安装 better-sidebar 时主面板仍可用。
  - 清理：`slots.inject` / `slots.register` 的 effect 归插件 fiber，卸载或 HMR 时自动撤销；`registerTab` 返回的 disposer 由 `sidebarCtx.effect` 托管。因此不再额外包一层 `ctx.effect`。
- 预览：`preview.html` 使用 Memory API + 同一份 `client.js`，不需要 DSH 即可打开验证 UI。

## 5. Scher 接入

- 子插件目录：`plugins/dsh-tips/`，包名 `dsh-tips`，版本 `0.1.3`；`cordis.patch.yml` 中新增行 `id: dsh-tips`；位于 better-sidebar 行之后。
- `modules.json`：新增 `dsh-tips` 模块，`defaultSelected: true`，安装 Scher 时默认开启。
- 随 Scher 分发源码与构建产物；README / CHANGELOG / 模块数（13 个）同步；Scher 版本 `0.9.43`。
- 本仓库同时保留可独立安装的 `package.json` / `cordis.patch.yml`。

## 6. 升级与数据保护

- 数据文件 `$DSH_HOME/dsh-tips/notes.json` 独立于插件安装目录；更新 dsh-tips / DSH-Scher 不触碰数据。
- Host 进程第一次写入前，把启动时读到的文件复制为 `notes.json.bak`；本进程内不轮换。原子写入与写入串行化保持。
- 读取兼容：旧版/缺字段便笺仍可打开；未知背景色键保留原始值，由 Client 回退到默认色。
- 数据版本 `VERSION` 高于当前支持版本时，拒绝读写且不修改原文件。
- 只有手动删除 `$DSH_HOME/dsh-tips` 才会清空便笺；卸载插件不删除数据。
- 未来若修改数据模型，必须递增 `VERSION` 并提供保留旧记录的迁移；旧数据必须继续可读。
- 测试覆盖：升级前后同一文件读取、首次写入备份、未知色/缺字段兼容、新版本数据拒绝覆盖。

## 7. 验收清单

- [x] Host：增删改查、排序、验证、持久化、API 错误码、路由守卫、并发写入。
- [x] Client：列表/详情/编辑/新建/删除确认/换色/空态/加载与错误；Markdown 安全；容器宽度自适应。
- [x] 注册：左上角便笺、主面板、better-sidebar 右侧栏引导/`+` 菜单、底栏 `+` 菜单；三处数据同步。真实 DSH 中已验证（见 README 更新记录/交付说明）。
- [x] Scher：默认启用、modules/README/CHANGELOG/版本；本地安装后可加载。
- [x] 设计对照：4 列小卡、详情 Markdown、编辑/换色、删除确认；窄容器 2 列。
- [x] 推送 DSH-Tips 与 DSH-Scher 两个仓库。
- [x] 升级数据保护：更新版本不丢已有便笺；首次写入备份；旧数据/未知色兼容；新版本数据拒绝覆盖。
- [x] Markdown 表格：无外侧竖线表格（`1|2|3` + `-|-|-` + `a|b|c`）、对齐、单元格行内格式、安全转义、清晰网格线与 HMR 样式刷新；24 项测试通过。
