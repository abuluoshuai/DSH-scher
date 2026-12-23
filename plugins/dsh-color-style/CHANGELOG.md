# 更新记录

## 0.8.7 — 2026-12-24

- **左侧工作区名称与顶部当前会话标题跟随方案的 H1 标题色**：
  - 左侧边栏 `_projectRow` 的工作区名称 `_projectText` / `_title`（全部 24 个工作区，含置顶/展开分组）使用 `palette.heading`；
  - 顶部 `_titleCluster` 的当前会话标题 `_crumbCurrent` 同样使用 `palette.heading`；
  - 两处都是宿主硬编码颜色的区域，使用 `!important` 钉色并放在作用域规则之后，因此在品牌/其余界面开关的任一组合下都保持 H1 色；会话行、「创造模式」等其它头部标签不受影响；
  - 切换配色方案时随 `compileSheet` 自动换色。实测 Dracula 为 `#ff79c6`、Paper 为 `#2a1f16`，与对应方案 H2/H1 标题色一致。

## 0.8.6 — 2026-12-23

- **修复新版 DSH 主窗口文字全部变白**：DSH 的 markdown 容器类名已从 `_markdown_…` 变为 `GRA1Wq_markdown`（无尾下划线），`compileSheet` 里 `[class*="_markdown_"]` 的标题/链接/引用/行内代码/表格配色规则全部匹配不到，只剩正文继承的浅色文字。
  - 统一的 `mdScope` 与代码块规则改为 `[class*="markdown" i]`（同时兼容旧 `_markdown_` 和新 `GRA1Wq_markdown`）。
  - Dracula 等配色下标题恢复主题色（如 `#ff79c6`）、链接/引用/行内代码恢复各自 ink 色；单色 / 浅色主题同样跟随 palette。
- 实测：用 dracula / paper / sakura / forest 标题、链接、正文颜色均跟随 palette（Dracula 标题 `#ff79c6`，Paper 正文 `#3d3329`）。

## 0.8.5 — 主面板期间完成的会话保持完成未读

- 修复停留在「插件」「待办」等主面板时，正在运行的会话结束后背景色直接消失的问题：主面板会保留原会话的 mainView 绑定，宿主据此认为仍在查看该会话并自动写入已读；现在检测到回合在主面板打开期间结束，会将该会话重新标记为完成未读（Host 阅读记录 `manualUnread`），背景显示绿色；
- 关闭主面板回到该会话时再清除未读；点击会话行、右键标记已读同样有效；
- 实现使用 `layout.panelInfo.activePanelId` 判断主面板，并沿用 `uiSession.sessionStatus` 的 running 过渡。

## 0.8.2 — 当前会话加 1px 主题色边框

- 侧栏当前会话行增加 1px 边框，颜色取左上角主题强调色（`--dsw-alias-brand-primary`）；
- 该边框与“工作/完成/异常”等会话状态底色并存，用轮廓而不是纯背景色区分当前窗口。

## 0.8.1 — 修复异常会话红色不恢复

- 修复「异常」状态背景：对话区出现过 `_turnErrorRow` 的会话行会一直保持红色，打开会话也不消失
  （重新挂载历史错误时又被标红）。
- 现在「打开会话」即视为已读并清除该会话的红色；同一段历史错误按错误行文本签名记录，重开 /
  重挂载不会再把同一错误标红，只有出现新的错误行或内容变化才重新标红。签名在切换会话、点击
  会话行与 `markRead` 时写入。

## 0.8.0 — 需要用户交互时也闪烁任务栏

- 任务栏闪烁不再只在「根会话跑完一轮」时触发：需要你处理时也会闪——
  - 工具审批请求（`approval/request`）；
  - 结构化提问 / `ask_user_question`（`user-questions/request`）。
- 新增 `config.taskbarFlash.onInteraction`（默认 `true`）单独控制交互闪烁；子代理发出的
  请求同样受 `ignoreSubagents` 约束；一次提问里的多个问题用 250ms 防抖合并成一次闪烁。
- 只观察事件、不替用户作答；不配置时完成闪烁的行为与 0.7.0 一致。

## 0.7.0 — 用户消息区域自定义颜色

- 设置 → 配色方案 页新增「用户消息区域」：可单独指定对话里历史用户消息气泡的背景色和
  文字颜色，「跟随主题」恢复默认（跟随当前方案）；颜色保存本机 localStorage
  （`dsh.color-style.userMessages.v1`），选色即时生效；取色器旁另有十六进制输入框，
  方便直接粘贴 `#rrggbb`（也接受省略 # 与三位简写），与取色器双向同步。
- 实现为插件自有样式表，直接作用于宿主渲染用户消息的 `[data-message-bubble]` 气泡
  元素，不修改宿主 DOM 结构；不影响输入框与助手消息。

## 0.6.0 — 完成时闪烁任务栏

- Host 半边新增能力：根会话跑完一轮、而 DSH 桌面窗口不在前台时，闪烁 Windows 任务栏上的
  DSH 图标提醒用户；窗口被激活即停，子代理完成默认忽略，冷却窗口内的多次完成合并为一次。
  - 实现：监听 `agent/status` 的 `running → idle`，用随包 PowerShell 脚本按 `process.ppid`
    找到 Electron 主进程的任务栏窗口，调用 Win32 `FlashWindowEx`；不修改 DSH 安装目录、
    不依赖 Electron 内部 IPC。
  - 配置在 `config.taskbarFlash`（`enabled` / `ignoreSubagents` / `onlyWhenUnfocused` /
    `flashCount` / `cooldownMs` / `processName` / `powerShellCommand` / `log`）；
    排查日志 `$DSH_HOME/taskbar-flash/attention.log`。
  - 新增 10 项单元测试（事件、子代理过滤、合并、释放、平台与开关）。
  - 修正 `FlashWindowEx` 的返回值语义：它报告调用前窗口是否活动，不是调用成败；JSON 输出改为
    `ok: true` + `wasActive`，不影响实际闪烁。

## 0.5.0 — 文档版本

- README 全面修订：作用域开关、会话状态背景、Tinta 渲染对齐、持久化键位、开发与测试说明。
- 新增本更新记录。

## 0.4.2

- 完成未读的绿色改为更亮的 `#4ade80`（参考 Markdown 语法绿的亮度），浓度略增。
- 「正在工作」扫光周期从 1.8 秒放宽到 3 秒，并在设置页新增「扫光速度」滑杆（1–6 秒，0.5 秒步进）。

## 0.4.1

- 修复右键「标记为未读」无效：宿主以无参方式激活菜单项（`run?.()`），改为在 `resolve` 闭包中捕获会话 id。
- 修复重启后菜单消失：模块 `inject` 声明 `contextMenus` / `uiSession` 服务，等待就绪后再执行；`package.json` 同步补模块加载顺序。

## 0.4.0

- 会话状态背景（通用，与配色方案无关）：工作中黄色扫光、完成未读绿色、等待选择橙色闪烁、异常红色、已读无底色。
- 右键菜单「标记为未读」；打开会话即视为已读。
- 设置页新增状态调色盘（四色 + 背景浓度）。

## 0.3.3

- 表格对齐 Tinta：完整 1px 网格（18% 文字色）、`codeBackground` 表头底色、6/13 对称内边距（覆盖宿主首列清零样式）。

## 0.3.2

- Markdown 逐元素对齐 Tinta：行内代码与代码块正文用 `code` 墨色、行内 chip 底色 = `codeBackground`、引用块 65% 文字 + 4px 边线、h1 accent 下划线、行间规则 18% 文字色；补齐十套方案的 `code` 色字段。
- Shiki 语法色逐令牌 `!important` 恢复（紧凑视图强制继承会被压回）。

## 0.3.1

- 品牌标识行墨水跟随方案的标题色（H1），补齐内层钩子钉色。

## 0.3.0

- 表面组（背景/边框/滚动条/填充）默认全局跟随，不再分区域；两个开关改为只控制墨水组（文字与图标）。

## 0.2.0

- 设置页双列排布：左列浅色、右列按色系对应的深色。
- 两个作用域开关（品牌标识 / 其余界面），默认关闭；`#root` 与 `body`（`!important`）样式表兜底，不依赖主题服务折叠。

## 0.1.0

- 首个版本：十种 Tinta 阅读配色、全套 `--dsw-*` 令牌层、Markdown 兜底样式表、独立设置页、旧 tinta-themes 选中记录迁移、冒烟测试。
