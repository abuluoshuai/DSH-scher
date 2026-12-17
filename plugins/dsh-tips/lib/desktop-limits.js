/**
 * dsh-tips — Shared bounds for desktop sticky-note windows.
 *
 * The Host validates every value written to `desktop.json` with these numbers;
 * the Electron Helper's pure `logic.js` mirrors them for rendering and clamping
 * (`tests/helper-logic.test.mjs` asserts both copies stay equal). Opacity is
 * stored as a fraction (0.30–0.95) and shown in the UI as 30%–95%.
 *
 * @module dsh-tips/desktop-limits
 */

/** Version of the independent desktop state document. */
export const DESKTOP_VERSION = 1

/** Opacity range of the glass surface; text itself always stays fully opaque. */
export const OPACITY_MIN = 0.3
export const OPACITY_MAX = 0.95
export const OPACITY_DEFAULT = 0.68

/** Display modes: `title` = compact title-only card (default), `full` = full Markdown view. */
export const DEFAULT_MODE = 'title'
export const MODES = Object.freeze(['title', 'full'])

/**
 * Default and allowed window sizes (outer px, including the shadow padding).
 * `WINDOW_DEFAULT_*` are the full-mode defaults. The compact/title card keeps
 * its own remembered size (`titleWidth/titleHeight`) and defaults to 340×140;
 * resizing one mode never changes the other mode's remembered size.
 */
export const WINDOW_DEFAULT_WIDTH = 380
export const WINDOW_DEFAULT_HEIGHT = 460
export const TITLE_DEFAULT_WIDTH = 340
export const TITLE_DEFAULT_HEIGHT = 140
export const WINDOW_MIN_WIDTH = 300
export const WINDOW_MIN_HEIGHT = 112
export const TITLE_MIN_HEIGHT = 124
export const FULL_MIN_HEIGHT = 240
export const WINDOW_MAX_WIDTH = 1200
export const WINDOW_MAX_HEIGHT = 1600

/** Absolute coordinate bound for stored window positions (multi-monitor safe). */
export const BOUNDS_LIMIT = 100_000

/** Longest note id accepted by the desktop state and bridge. */
export const MAX_ID_LENGTH = 200

/** At most this many notes may be pinned to the desktop at once. */
export const MAX_OPEN_WINDOWS = 24

/** Helper bootstrap poll interval (ms) and the Host's idle-stop grace (ms). */
export const HELPER_POLL_MS = 900
export const HELPER_IDLE_STOP_MS = 3000

/** How long `/desktop/open` waits for a freshly spawned Helper to report ready. */
export const HELPER_READY_TIMEOUT_MS = 20_000
