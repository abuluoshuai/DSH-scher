/**
 * sch-skills — shared error type.
 *
 * Every validation / upstream / filesystem failure that the Host should turn
 * into a meaningful HTTP status is a {@link SchSkillsError}. Route handlers do
 * not have to guess a status from an error message.
 *
 * @module sch-skills/errors
 */

/**
 * A stable, transport-aware error.
 *
 * `code` is the machine-readable name, `status` the HTTP status the route
 * layer should send, and `details` optional structured information (for
 * example `{ name, managed }` for an install conflict). Detail keys other
 * than `name`, `message`, `code`, `status`, `details` and `stack` are also
 * copied onto the error instance, so callers can read `error.managed` as well
 * as `error.details.managed`.
 */
export class SchSkillsError extends Error {
  /**
   * @param {string} code - stable machine code, e.g. `exists` or `local-modified`.
   * @param {string} message - human-readable explanation (Chinese, like the UI).
   * @param {number} [status=400] - HTTP status for this failure.
   * @param {Record<string, unknown>} [details] - structured, optional detail.
   */
  constructor(code, message, status = 400, details) {
    super(message)
    this.name = 'SchSkillsError'
    this.code = code
    this.status = Number.isInteger(status) ? status : 400
    if (details !== undefined) {
      this.details = details
      for (const [key, value] of Object.entries(details)) {
        if (key === 'name' || key === 'message' || key === 'code' || key === 'status' || key === 'details' || key === 'stack') continue
        if (!(key in this)) this[key] = value
      }
    }
  }

  /** JSON-friendly projection used by the HTTP envelope. */
  toJSON() {
    return {
      code: this.code,
      message: this.message,
      ...(this.details === undefined ? {} : { details: this.details }),
    }
  }
}

/** Whether a thrown value is one of our transport errors. */
export function isSchSkillsError(error) {
  return error instanceof SchSkillsError
    || (error !== null && typeof error === 'object' && error.name === 'SchSkillsError'
      && typeof error.code === 'string' && Number.isInteger(error.status))
}
