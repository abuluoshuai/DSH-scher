# 给 Agent 的约定

- **安装 / 升级 DSH-Scher 前先读 [`INSTALL.md`](INSTALL.md)**。除了逐模块询问与依赖提醒，必须遵守「进度播报协议」：
  - 用 `scripts/install-progress.mjs` 生成带进度条的短消息；
  - 开始装依赖前发 `begin`，依赖完成后发 `prepared`，**每成功启用一个模块就立刻发一条 `next`**，最后发 `finish`；
  - 不能一直静默到最后才汇报，也不能把每个模块的消息合并成一条；长耗时步骤开始前要说明预计等待时间。
- 进度播报是给 **Agent 代装** 用的；用户在 Plugins 页手动 Add plugin 时由 DSH 自己的界面负责进度。
- 还没有本仓库本地副本时，`begin` 只需先下载单个 `scripts/install-progress.mjs` 到临时目录；本地没有 `modules.json` 时脚本使用内置模块快照（详见 INSTALL.md 第 0 节），不必先 clone 整个仓库。
- 修改本仓库后：运行 `node scripts/verify-install.mjs` 与 `npm run verify`（包含便笺、sch-skills 与安装进度助手测试），并确保运行入口已纳入 git。
- 不要修改 DSH 安装目录；只改本仓库与 profile 配置。
