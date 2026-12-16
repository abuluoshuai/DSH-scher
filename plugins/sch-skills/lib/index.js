/**
 * sch-skills — Host half.
 *
 * Owns the skill manager (user skills directory + state/backups under
 * `$DSH_HOME/sch-skills`) and mounts the HTTP API on the Host web server.
 * The Client half lives in `client.js`.
 *
 * @module sch-skills
 */

import { createSchSkills } from './manager.js'
import { registerRoutes } from './routes.js'

/** Plugin id; equals the package name and the Loader row id. */
export const name = 'sch-skills'

/** Must equal `package.json`'s version. */
export const VERSION = '0.2.1'

function configString(config, key) {
  return config !== null && typeof config === 'object' && typeof config[key] === 'string' ? config[key] : ''
}

/**
 * Mount the Host half.
 *
 * @param {object} ctx - Host context of this Loader row.
 * @param {unknown} rawConfig - row config; `{ home?, skillsDir?, stateDir?, catalogUrl? }`.
 */
export function apply(ctx, rawConfig) {
  const logger = ctx.logger
  const manager = createSchSkills({
    home: configString(rawConfig, 'home'),
    skillsDir: configString(rawConfig, 'skillsDir'),
    stateDir: configString(rawConfig, 'stateDir'),
    catalogUrl: configString(rawConfig, 'catalogUrl'),
  })

  ctx.inject(['webServer'], (webCtx) => {
    try {
      const dispose = registerRoutes(webCtx, manager, { version: VERSION }, logger)
      logger?.info?.(`sch-skills v${VERSION}: 接口已挂在 /api/sch-skills，技能目录 ${manager.skillsDir}，状态目录 ${manager.stateDir}`)
      return () => {
        try {
          dispose?.()
        } catch {
          /* unloading must not throw */
        }
      }
    } catch (error) {
      logger?.error?.(`sch-skills: 接口注册失败：${error?.stack ?? error}`)
      return () => {}
    }
  })
}

export default { name, apply }
