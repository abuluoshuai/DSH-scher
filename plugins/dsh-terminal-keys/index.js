/**
 * dsh-terminal-keys — Host half is intentionally empty.
 *
 * The behaviour lives entirely in the browser half: while keyboard focus is
 * inside an xterm terminal, temporarily stop Desktop native shortcuts from
 * intercepting keys. A Host row is still required so DSH loads the package and
 * serves its client module.
 */
export const name = 'dsh-terminal-keys'

export function apply() {}

export default { name, apply }
