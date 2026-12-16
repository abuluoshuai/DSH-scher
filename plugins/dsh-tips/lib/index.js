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

/** Plugin id; equals the package name and the Loader row id. */
export const name = 'dsh-tips'

/** Must equal `package.json`'s version. */
export const VERSION = '0.1.2'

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
    try {
      const dispose = registerRoutes(webCtx, store, { version: VERSION }, logger)
      logger?.info?.(`dsh-tips v${VERSION}: 接口已挂在 ${'/api/dsh-tips'}，数据文件 ${store.file}`)
      return () => {
        try {
          dispose?.()
        } catch {
          /* unloading must not throw */
        }
      }
    } catch (error) {
      logger?.error?.(`dsh-tips: 接口注册失败：${error?.stack ?? error}`)
      return () => {}
    }
  })
}

export default { name, apply }
