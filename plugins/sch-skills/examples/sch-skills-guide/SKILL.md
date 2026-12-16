---
name: sch-skills-guide
description: 使用 DSH-Scher 的「技能」页面管理 DSH 技能：浏览内置目录、安装/更新/删除、添加自己的 GitHub 链接或 skill.md，并理解技能目录、优先级与生效范围。当用户问「怎么安装技能」「sch-skills 怎么用」「技能不生效/优先级」时使用。
---

# sch-skills 使用指南

DSH-Scher 的 `sch-skills` 子插件把技能管理集中到左上角的「技能」页面。

## 安装与生效

1. 打开左上角「技能」；页面分为「已安装」和「可安装」。
2. 在「可安装」卡片上点「安装」；或在页面上点：
   - **＋ 添加 GitHub 链接**：粘贴公开 GitHub 仓库、`/tree/<ref>/<子目录>` 或 `/blob/<ref>/.../SKILL.md` 链接；多个 skill 的仓库要带子目录。
   - **＋ 添加 skill.md**：粘贴或选择本地 `SKILL.md`。
3. 技能会安装到 `$DSH_HOME/skills/<name>/`（用户技能根），由 DSH 自带的 `skill`、`skill-filesystem`、`tool-skill`、`ui-skill` 发现和调用。
4. 技能在 `standard`（默认）、创造（cordis）或 PTC 会话中可用；`chat` / `minimal` 不加载 skill。
5. 刚安装/更新后若当前会话看不到：新开一个会话，或刷新页面；`/` 菜单可能缓存上一份技能目录。

## 更新与删除

- GitHub 来源的技能有「更新」按钮；内容有变化才替换，安装时记录的摘要用于判断本地是否被改过。
- 本地改过的技能更新前会要求确认（`force`）；覆盖、更新、删除前都会备份到 `$DSH_HOME/sch-skills/backups/`。
- 页面也能看到未托管的本地技能（徽标「本地」），删除同样会先备份。

## 优先级：同名时谁生效

DSH 按 rank 小者优先：

| 来源 | 位置 | rank |
| --- | --- | --- |
| 项目技能 | `<项目>/.dsh/skills` | 100 |
| 项目技能 | `<项目>/.agents/skills` | 200 |
| 运行时/内置 | 如 `computer-use` | 250 |
| 自定义技能目录 | 如 `dsh-doc`、`dsh-upgrade-plugin` | 300 |
| **sch-skills 安装位置** | `$DSH_HOME/skills` | 400 |
| 用户 skills | `~/.agents/skills` | 500 |
| 打包技能 | bundled | 600 |

因此：同名情况下，项目内的技能和内置 `computer-use` / `dsh-doc` / `dsh-upgrade-plugin` 会优先于用户目录里的版本；页面会给出警告。想确保自己的同名技能生效，可把它放到项目的 `.dsh/skills/`（项目技能优先）。普通的不同名技能不受影响。

## 内置目录

内置目录来自 https://github.com/abuluoshuai/sch-skills 的 `catalog.json`，内容可包含：

```json
{
  "version": 1,
  "skills": [
    {
      "id": "my-skill",
      "name": "显示名",
      "description": "一句话简介",
      "github": "https://github.com/owner/repo/tree/main/path/to/skill"
    }
  ]
}
```

用户自己添加的 GitHub 链接与 skill.md 安装记录保存在本机 `$DSH_HOME/sch-skills/state.json`，不会写回仓库。
