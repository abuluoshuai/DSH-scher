# 更新记录

## 0.1.0

- 首个版本：便笺墙（4 列小卡，只显示标题/颜色/时间）、Markdown 详情、新建/编辑/删除（二次确认）、六种背景色、空态与错误重试。
- Host：`/api/dsh-tips` CRUD API；`$DSH_HOME/dsh-tips/notes.json` 原子持久化；同源/回环/Connection 围栏守卫。
- Client：单文件模块，纯 JS UI + React 薄挂载；主面板、better-sidebar 右侧栏与底栏共用同一份数据；窄容器自动 2 列。
- 注册：左上角「便笺」+ 主面板；better-sidebar 标签（右侧栏 `+`、底栏 `+` 均可选）；未安装 better-sidebar 时主面板仍可用。
- 默认随 DSH-Scher 启用。
