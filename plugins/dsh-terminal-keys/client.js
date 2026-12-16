/**
 * dsh-terminal-keys — keep Desktop application shortcuts out of terminal focus.
 *
 * DSH Desktop gives registered application shortcuts priority over terminals on
 * Windows/macOS (for example page refresh = Ctrl+R and page close = Ctrl+W, and
 * native menu accelerators can eat Cmd/Ctrl+C). A shell needs those keys: Ctrl+C
 * is SIGINT, Ctrl+R is reverse-search, Ctrl+W deletes a word, Ctrl+Z suspends.
 *
 * The Desktop keyboard bridge already has a public "recording" switch: while it
 * is on, Electron's main process stops intercepting keys and ignores native
 * menu shortcuts, delivering every key to the focused DOM element. That is what
 * the shortcut editor uses while capturing a binding. This plugin borrows the
 * same switch while an `.xterm` owns keyboard focus and releases it as soon as
 * focus moves elsewhere. It is a no-op in Web and non-Desktop runtimes, where
 * the DOM shortcut layer already leaves terminal Ctrl+W/R alone.
 */
window.__ModuleLoader__.load({
  id: 'dsh-terminal-keys',
  factory() {
    function apply(ctx) {
      const shortcuts = (() => {
        try {
          return ctx.get('shortcuts')
        } catch {
          return undefined
        }
      })()
      // The capability only exists in Desktop. Web has no native bridge and no
      // recording API; calls there would throw or have no effect.
      if (shortcuts === undefined || shortcuts === null || shortcuts.runtime !== 'desktop'
        || typeof shortcuts.recording !== 'function') {
        return
      }

      let active = false
      let disposed = false
      let timer = 0

      const inTerminal = () => {
        const element = document.activeElement
        return !!(element && typeof element.closest === 'function' && element.closest('.xterm'))
      }

      // The shortcut editor owns the recording switch while it is mounted. Do
      // not clear it underneath the editor when focus moves into its controls.
      const inShortcutEditor = () => {
        try {
          return document.querySelector('[data-shortcut-modal="shortcut-edit"]') !== null
        } catch {
          return false
        }
      }

      const setRecording = (on) => {
        if (disposed || on === active) return
        active = on
        try {
          void Promise.resolve(shortcuts.recording(on)).catch(() => {
            /* window teardown or a bridge that went away — nothing to restore */
          })
        } catch {
          /* bridge gone */
        }
      }

      const sync = () => {
        if (disposed) return
        if (inTerminal()) {
          // Re-assert on every sync: the shortcut editor (or any other consumer
          // of the recording bridge) may have cleared the native recording flag
          // while the terminal still owns focus. It is an idempotent IPC.
          active = true
          try {
            void Promise.resolve(shortcuts.recording(true)).catch(() => {})
          } catch {
            /* bridge gone */
          }
          return
        }
        // Let the editor keep its own recording state; it restores it on unmount.
        if (inShortcutEditor()) return
        setRecording(false)
      }

      const schedule = () => {
        // Focus settles after focusin/focusout/pointerdown; re-check in a task.
        window.setTimeout(sync, 0)
      }

      document.addEventListener('focusin', schedule, true)
      document.addEventListener('focusout', schedule, true)
      document.addEventListener('pointerdown', schedule, true)
      window.addEventListener('blur', schedule, true)
      // Removing a focused terminal does not always emit focusout; this bounds
      // the time native shortcuts could remain suspended to half a second.
      timer = window.setInterval(sync, 500)
      sync()

      ctx.effect(() => () => {
        disposed = true
        window.clearInterval(timer)
        document.removeEventListener('focusin', schedule, true)
        document.removeEventListener('focusout', schedule, true)
        document.removeEventListener('pointerdown', schedule, true)
        window.removeEventListener('blur', schedule, true)
        if (active) {
          active = false
          try {
            void Promise.resolve(shortcuts.recording(false)).catch(() => {})
          } catch {
            /* bridge gone */
          }
        }
      }, 'terminal-keys: focus bridge')
    }

    return { inject: ['shortcuts'], apply }
  },
})
