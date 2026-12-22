/**
 * dsh-glass-theme — Host half.
 *
 * The frosted-glass frame material, its settings page and the persisted
 * preferences are all browser-side presentation code (client.js). This Host
 * entry is intentionally inert: the plugin contributes one Loader row and no
 * Host services, tools, Remote methods or configuration.
 *
 * @module dsh-glass-theme
 */

/** Plugin id; equals the package name and the Loader row id. */
export const name = 'dsh-glass-theme'

/** Mount the inert Host half. */
export function apply() {}

export default { name, apply }
