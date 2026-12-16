# 更新记录

## 0.2.0

- 内置目录新增 3 个自带技能：`ela-widget-tools`、`liquidglass`、`ppt-master`。
  - `ela-widget-tools` / `liquidglass` 的上游是 Qt/C++ 库而非 SKILL.md 仓库；在本仓库 `skills/` 提供对应 DSH 技能（使用指引 + 原项目链接），卡片新增 `homepage` 字段展示原项目 GitHub。
  - `ppt-master` 直接安装上游 `skills/ppt-master`（v7.2.0，约 1.3 万文件 / 39 MB）。内置目录可为可信条目声明 `large: true`，安装/更新使用扩展上限（20,000 文件、单文件 8 MB、总计 96 MB、下载 96 MB、解压流 160 MB）；默认安装仍保持 200 文件 / 8 MB 等严格限制。
- 目录条目新增可选 `homepage`（原项目链接）与 `large` 字段；卡片显示「原项目 GitHub」与「大型技能」标记；安装、覆盖确认与更新均保留 large 模式。
- 打开技能页面时自动刷新一次内置目录（离线回退缓存），避免一直看到旧目录。
- 自定义 GitHub 链接的同名本地技能可见性修复延续；版本升至 0.2.0。

## 0.1.0

- 首个版本：技能管理页面（已安装 / 可安装卡片、名称/简介/GitHub 链接）。
- 内置目录 `catalog.json`（预置 `sch-skills-guide` 使用指南示例）+ 本地缓存/离线回退；自定义 GitHub 链接目录。
- 两种添加方式：粘贴/选择 `SKILL.md`，或填写 GitHub 链接（安全 tar.gz 下载，整目录安装）。
- 安装 / 更新 / 删除；覆盖、更新、删除前自动备份；检测本地修改；GitHub 来源可更新。
- 同名本地技能已存在时，自定义 GitHub 链接卡片仍保留在「可安装」中（标「已安装」，可覆盖安装或移出目录），不会因重名而消失。
- 写入 `$DSH_HOME/skills`（DSH 用户技能目录）；检测 DSH skill 服务；保留名/优先级提示。
- 与 DSH-Scher 集成（`sch-skills` 模块，默认开启）。
