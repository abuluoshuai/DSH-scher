# dsh-terminal-keys

在 DSH Desktop 中，当键盘焦点位于终端的 xterm 区域（`.xterm`）时，暂停 Electron 主进程的全局快捷键拦截，让 `Ctrl+C`（SIGINT）、`Ctrl+R`（反向搜索）、`Ctrl+W`、`Ctrl+Z` 等按键回到终端 PTY。

实现使用 DSH 的公开 `ctx.shortcuts.recording(active)` 能力：快捷键录制界面也用它临时关闭原生拦截和菜单快捷键。焦点离开终端后立即恢复；焦点切换到 `remote ssh`、本机 shell、底部工作台和多平台远程终端都同样生效。

只影响 Desktop；Web/Linux Web 本身不会拦截终端的 `Ctrl+R/W`。快捷键录制编辑器打开时不会覆盖它自己的录制状态。
