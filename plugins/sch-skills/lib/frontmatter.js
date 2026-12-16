/**
 * sch-skills — SKILL.md frontmatter reader.
 *
 * Mirrors DSH's own `skill-filesystem` parser: the file must start with a
 * line that is exactly `---`, end the YAML block with another `---` line,
 * and provide a non-empty kebab-case `name` plus a non-empty `description`.
 * This module never writes files and has no dependency on the Host.
 *
 * @module sch-skills/frontmatter
 */

import { parse as parseYaml } from 'yaml'
import { SchSkillsError } from './errors.js'

/** DSH's public skill-name grammar. */
export const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u

/** Optional fields understood by DSH; kept here for documentation/tests. */
export const INVOCATION_KEYS = Object.freeze(['disable-model-invocation', 'user-invocable'])

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Split the YAML frontmatter from a Markdown document the same way DSH does.
 * @param {string} raw
 * @returns {{ data: Record<string, unknown>, body: string } | undefined}
 */
export function parseFrontmatter(raw) {
  if (typeof raw !== 'string') return undefined
  const firstLineEnd = raw.indexOf('\n')
  if (firstLineEnd < 0) return undefined
  const firstLine = raw.slice(0, firstLineEnd).replace(/\r$/u, '')
  if (firstLine !== '---') return undefined
  const start = firstLineEnd + 1
  let lineStart = start
  let closing
  while (lineStart <= raw.length) {
    const nextNewline = raw.indexOf('\n', lineStart)
    const lineEnd = nextNewline < 0 ? raw.length : nextNewline
    const line = raw.slice(lineStart, lineEnd).replace(/\r$/u, '')
    if (line === '---') {
      closing = { start: lineStart, bodyStart: nextNewline < 0 ? raw.length : nextNewline + 1 }
      break
    }
    if (nextNewline < 0) return undefined
    lineStart = nextNewline + 1
  }
  if (closing === undefined) return undefined
  const parsed = parseYaml(raw.slice(start, closing.start))
  if (!isRecord(parsed)) return undefined
  return { data: parsed, body: raw.slice(closing.bodyStart) }
}

function firstHeading(body) {
  const match = /^#\s+(.+?)\s*#*\s*$/mu.exec(body)
  if (match === null) return undefined
  const title = match[1].replace(/[*_`~]/gu, '').trim()
  return title === '' ? undefined : title.slice(0, 200)
}

/**
 * DSH accepts booleans (and the usual textual/numeric spellings) for the two
 * invocation switches, and rejects legacy camelCase keys. Validating this
 * here means a skill accepted by the installer is not silently skipped by
 * DSH's own parser.
 */
function checkInvocationFields(data) {
  for (const [legacy, canonical] of [
    ['disableModelInvocation', 'disable-model-invocation'],
    ['modelInvocable', 'disable-model-invocation'],
    ['userInvocable', 'user-invocable'],
  ]) {
    if (Object.hasOwn(data, legacy)) {
      return `frontmatter 字段 "${legacy}" 不受支持，请改用 "${canonical}"`
    }
  }
  for (const key of INVOCATION_KEYS) {
    if (!Object.hasOwn(data, key)) continue
    const value = data[key]
    if (typeof value === 'boolean' || value === 1 || value === 0 || value === '1' || value === '0') continue
    if (typeof value === 'string' && ['true', 'yes', 'on', 'false', 'no', 'off'].includes(value.toLowerCase())) continue
    return `frontmatter 字段 "${key}" 必须是布尔值`
  }
  return undefined
}

/**
 * Inspect a full SKILL.md without throwing.
 *
 * @param {string} raw
 * @returns {{ ok: true, name: string, description: string, title?: string, whenToUse?: string, body: string, data: Record<string, unknown> }
 *   | { ok: false, code: string, message: string }}
 */
export function inspectSkillMarkdown(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, code: 'invalid-content', message: 'SKILL.md 内容必须是文本' }
  }
  let parsed
  try {
    parsed = parseFrontmatter(raw)
  } catch (error) {
    return {
      ok: false,
      code: 'invalid-frontmatter',
      message: `SKILL.md 的 YAML frontmatter 无效：${error?.message ?? String(error)}`,
    }
  }
  if (parsed === undefined) {
    return {
      ok: false,
      code: 'invalid-frontmatter',
      message: 'SKILL.md 必须以 YAML frontmatter 开头（首行 ---，并以另一行 --- 结束）',
    }
  }
  const { data, body } = parsed
  if (typeof data.name !== 'string' || data.name.length === 0) {
    return { ok: false, code: 'invalid-name', message: 'SKILL.md 的 frontmatter 缺少 name' }
  }
  if (!SKILL_NAME_RE.test(data.name)) {
    return {
      ok: false,
      code: 'invalid-name',
      message: `技能 name "${data.name}" 无效：必须为 kebab-case（仅小写字母、数字和连字符，例如 my-skill）`,
    }
  }
  if (typeof data.description !== 'string' || data.description.length === 0) {
    return { ok: false, code: 'invalid-description', message: 'SKILL.md 的 frontmatter 缺少 description' }
  }
  const invocationProblem = checkInvocationFields(data)
  if (invocationProblem !== undefined) {
    return { ok: false, code: 'invalid-frontmatter', message: `SKILL.md 的 ${invocationProblem}` }
  }
  const title = typeof data.title === 'string' && data.title.trim() !== ''
    ? data.title.trim().slice(0, 200)
    : firstHeading(body)
  const whenToUse = typeof data.whenToUse === 'string' && data.whenToUse.length > 0 ? data.whenToUse : undefined
  return {
    ok: true,
    name: data.name,
    description: data.description,
    ...(title === undefined ? {} : { title }),
    ...(whenToUse === undefined ? {} : { whenToUse }),
    body,
    data,
  }
}

/**
 * Validate and parse a SKILL.md, or throw a 400 {@link SchSkillsError}.
 * @param {string} raw
 */
export function parseSkillMarkdown(raw) {
  const result = inspectSkillMarkdown(raw)
  if (!result.ok) throw new SchSkillsError(result.code, result.message, 400)
  return result
}
