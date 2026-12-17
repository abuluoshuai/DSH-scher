/**
 * dsh-tips — Host half.
 *
 * Owns the JSON note store under `$DSH_HOME/dsh-tips/notes.json` and mounts
 * the HTTP API on the Host web server. The Client half is a single module
 * (`client.js`) that renders the main panel and registers the better-sidebar
 * tab; notes are shared by every view.
 *
 * @module dsh-tips
 */

import { createTipsStore } from './store.js'
import { registerRoutes } from './routes.js'
import { createDesktopManager } from './desktop.js'

/** Plugin id; equals the package name and the Loader row id. */
export const name = 'dsh-tips'

/** Must equal `package.json`'s version. */
export const VERSION = '0.2.0'

/**
 * Mount the Host half.
 *
 * @param {object} ctx - Host context of this Loader row.
 * @param {unknown} rawConfig - row config; `{ home?: string }` overrides the notes directory.
 */
export function apply(ctx, rawConfig) {
  const logger = ctx.logger
  const home = rawConfig !== null && typeof rawConfig === 'object' && typeof rawConfig.home === 'string'
    ? rawConfig.home
    : ''
  const store = createTipsStore({ home })

  ctx.inject(['webServer'], (webCtx) => {
    let manager
    try {
      manager = createDesktopManager({ store, home, logger })
      const dispose = registerRoutes(webCtx, store, { version: VERSION }, logger, { desktop: manager })
      // Restoring desktop sticky notes happens asynchronously and must never
      // block DSH startup. Failure is logged/kept in GET /desktop's error field.
      void manager.restore().catch(error => {
        logger?.warn?.(`dsh-tips: 恢复桌面便笺失败（不影响 DSH）：${error?.message ?? error}`)
      })
      logger?.info?.(
        `dsh-tips v${VERSION}: 接口已挂在 ${'/api/dsh-tips'}，数据文件 ${store.file}，桌面状态 ${manager.file}`,
      )
      return () => {
        try {
          dispose?.()
        } catch {
          /* unloading must not throw */
        }
        try {
          return manager.dispose()
        } catch {
          return undefined
        }
      }
    } catch (error) {
      logger?.error?.(`dsh-tips: 接口注册失败：${error?.stack ?? error}`)
      try {
        void manager?.dispose()
      } catch {
        /* ignore */
      }
      return () => {}
    }
  })
}

export default { name, apply }
