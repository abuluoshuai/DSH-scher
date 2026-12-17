'use strict';

/**
 * dsh-tips Helper — pure window geometry / state logic (no Electron imports).
 *
 * Shared by main.js and the Node tests. The numeric limits mirror
 * `lib/desktop-limits.js`; tests assert both copies are equal.
 */

/** Opacity range of the glass surface (text always stays opaque). */
const OPACITY_MIN = 0.3;
const OPACITY_MAX = 0.95;
const OPACITY_DEFAULT = 0.68;

const DEFAULT_MODE = 'title';
const MODES = Object.freeze(['title', 'full']);

// Full mode defaults keep the previous 380×460 size; title mode is the compact
// card (title + hint + footer) and remembers its own size.
const WINDOW_DEFAULT_WIDTH = 380;
const WINDOW_DEFAULT_HEIGHT = 460;
const TITLE_DEFAULT_WIDTH = 340;
const TITLE_DEFAULT_HEIGHT = 140;
const WINDOW_MIN_WIDTH = 300;
const WINDOW_MIN_HEIGHT = 112;
const TITLE_MIN_HEIGHT = 124;
const FULL_MIN_HEIGHT = 240;
const WINDOW_MAX_WIDTH = 1200;
const WINDOW_MAX_HEIGHT = 1600;

const BOUNDS_LIMIT = 100000;

const COLORS = Object.freeze(['indigo', 'amber', 'mint', 'pink', 'sky', 'graphite']);
const DEFAULT_COLOR = 'indigo';

const HELPER_POLL_MS = 900;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function hasGeometry(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    isNumber(value.x) &&
    isNumber(value.y) &&
    isNumber(value.width) &&
    isNumber(value.height)
  );
}

/** Clamp an opacity fraction to 0.30–0.95 (two decimals). */
function normalizeOpacity(value, fallback = OPACITY_DEFAULT) {
  const number = isNumber(value) ? value : fallback;
  return Math.round(clamp(number, OPACITY_MIN, OPACITY_MAX) * 100) / 100;
}

/** Parse a data-color value; unknown colours fall back to indigo. */
function normalizeColor(value) {
  return typeof value === 'string' && COLORS.includes(value) ? value : DEFAULT_COLOR;
}

/** Display mode: `title` (compact, default) or `full`; unknown values mean title. */
function normalizeMode(value) {
  return value === 'full' ? 'full' : DEFAULT_MODE;
}

function minHeightForMode(mode) {
  return normalizeMode(mode) === 'full' ? FULL_MIN_HEIGHT : TITLE_MIN_HEIGHT;
}

function validWorkArea(display) {
  const area = display !== null && typeof display === 'object' ? display.workArea : null;
  return (
    area !== null &&
    typeof area === 'object' &&
    isNumber(area.x) &&
    isNumber(area.y) &&
    isNumber(area.width) &&
    isNumber(area.height) &&
    area.width > 0 &&
    area.height > 0
  );
}

function usableDisplays(displays) {
  return Array.isArray(displays) ? displays.filter(validWorkArea) : [];
}

function primaryIndexFor(displays, primaryIndex) {
  const list = usableDisplays(displays);
  if (list.length === 0) return 0;
  if (Number.isInteger(primaryIndex) && primaryIndex >= 0 && primaryIndex < list.length) return primaryIndex;
  const marked = list.findIndex(display => display.primary === true);
  return marked >= 0 ? marked : 0;
}

function primaryWorkArea(displays, primaryIndex) {
  const list = usableDisplays(displays);
  if (list.length === 0) return { x: 0, y: 0, width: 1920, height: 1040 };
  const index = primaryIndexFor(list, primaryIndex);
  return list[index].workArea;
}

function intersectionArea(a, b) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

function centerDistanceSquared(a, b) {
  const dx = a.x + a.width / 2 - (b.x + b.width / 2);
  const dy = a.y + a.height / 2 - (b.y + b.height / 2);
  return dx * dx + dy * dy;
}

/**
 * Pick the display a window belongs to: the one with the largest overlap; if
 * the window is completely off-screen, the nearest work area (so a window on a
 * disconnected monitor still lands on a display that exists).
 */
function pickWorkArea(bounds, displays, primaryIndex) {
  const list = usableDisplays(displays);
  if (list.length === 0) return primaryWorkArea([], 0);
  if (!hasGeometry(bounds)) return primaryWorkArea(list, primaryIndex);
  let best = null;
  let bestArea = 0;
  for (const display of list) {
    const area = intersectionArea(bounds, display.workArea);
    if (area > bestArea) {
      best = display;
      bestArea = area;
    }
  }
  if (best !== null) return best.workArea;
  let nearest = list[0];
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const display of list) {
    const distance = centerDistanceSquared(bounds, display.workArea);
    if (distance < nearestDistance) {
      nearest = display;
      nearestDistance = distance;
    }
  }
  return nearest.workArea;
}

/**
 * Clamp a restored window fully inside one display's work area and to the
 * allowed size range. A window wider/taller than the work area is shrunk to
 * fit, so the title bar and close button always remain reachable.
 */
function clampBounds(bounds, displays, options = {}) {
  const area = pickWorkArea(bounds, displays, options.primaryIndex);
  const mode = normalizeMode(options.mode ?? 'full');
  const maxWidth = Math.max(Math.min(WINDOW_MAX_WIDTH, area.width), 160);
  const maxHeight = Math.max(Math.min(WINDOW_MAX_HEIGHT, area.height), 100);
  const minWidth = Math.min(WINDOW_MIN_WIDTH, maxWidth);
  const minHeight = Math.min(minHeightForMode(mode), maxHeight);
  const width = clamp(Math.round(bounds.width), minWidth, maxWidth);
  const height = clamp(Math.round(bounds.height), minHeight, maxHeight);
  let x;
  let y;
  if (width >= area.width) {
    x = area.x;
  } else {
    x = clamp(Math.round(bounds.x), area.x, area.x + area.width - width);
  }
  if (height >= area.height) {
    y = area.y;
  } else {
    y = clamp(Math.round(bounds.y), area.y, area.y + area.height - height);
  }
  return { x, y, width, height };
}

/** Default cascade position: right side of the primary work area, notes staggered. */
function defaultBounds(index, displays, options = {}) {
  const area = primaryWorkArea(displays, options.primaryIndex);
  const mode = normalizeMode(options.mode ?? 'full');
  const wantedWidth = isNumber(options.width)
    ? options.width
    : mode === 'title'
      ? TITLE_DEFAULT_WIDTH
      : WINDOW_DEFAULT_WIDTH;
  const wantedHeight = isNumber(options.height)
    ? options.height
    : mode === 'title'
      ? TITLE_DEFAULT_HEIGHT
      : WINDOW_DEFAULT_HEIGHT;
  const maxWidth = Math.max(Math.min(wantedWidth, area.width - 16), 160);
  const maxHeight = Math.max(Math.min(wantedHeight, area.height - 16), 100);
  const width = Math.min(maxWidth, WINDOW_MAX_WIDTH);
  const height = Math.min(maxHeight, WINDOW_MAX_HEIGHT);
  if (mode === 'title') {
    // Compact cards stack like the DSH sidebar list: same right edge, vertical
    // slots tall enough that several title cards do not cover each other.
    const gap = 10;
    const startY = area.y + 46;
    const perColumn = Math.max(1, 1 + Math.floor(Math.max(0, area.height - 56 - height) / (height + gap)));
    const slot = Math.max(0, Math.trunc(isNumber(index) ? index : 0)) % perColumn;
    const x = clamp(area.x + area.width - width - 28, area.x + 12, Math.max(area.x + 12, area.x + area.width - width - 12));
    const y = clamp(startY + slot * (height + gap), area.y + 10, Math.max(area.y + 10, area.y + area.height - height - 10));
    return { x: Math.round(x), y: Math.round(y), width, height };
  }
  const slot = Math.max(0, Math.trunc(isNumber(index) ? index : 0)) % 7;
  const rightGap = 28;
  const leftGap = 12;
  const maxX = area.x + area.width - width - rightGap;
  const minX = area.x + leftGap;
  let x = area.x + area.width - width - rightGap - slot * 22;
  let y = area.y + 46 + slot * 28;
  x = clamp(x, minX, Math.max(minX, maxX));
  y = clamp(y, area.y + 10, Math.max(area.y + 10, area.y + area.height - height - 10));
  return { x: Math.round(x), y: Math.round(y), width, height };
}

/**
 * Bounds to create/restore a window with: use the saved geometry (clamped) or
 * the default cascade slot. `clamped` tells main whether it should report the
 * corrected geometry back to the Host.
 */
function resolveWindowBounds(input = {}) {
  const displays = input.displays;
  const mode = normalizeMode(input.mode ?? 'full');
  const options = { primaryIndex: input.primaryIndex, mode };
  if (hasGeometry(input.desired)) {
    const clamped = clampBounds(input.desired, displays, options);
    const changed =
      clamped.x !== Math.round(input.desired.x) ||
      clamped.y !== Math.round(input.desired.y) ||
      clamped.width !== Math.round(input.desired.width) ||
      clamped.height !== Math.round(input.desired.height);
    return { bounds: clamped, clamped: changed };
  }
  return {
    bounds: defaultBounds(input.index, displays, {
      ...options,
      ...(isNumber(input.width) ? { width: input.width } : {}),
      ...(isNumber(input.height) ? { height: input.height } : {}),
    }),
    clamped: false,
  };
}

function sameBounds(a, b, tolerance = 1) {
  if (!hasGeometry(a) || !hasGeometry(b)) return false;
  return (
    Math.abs(a.x - b.x) <= tolerance &&
    Math.abs(a.y - b.y) <= tolerance &&
    Math.abs(a.width - b.width) <= tolerance &&
    Math.abs(a.height - b.height) <= tolerance
  );
}

/** Always-on-top level per platform (Windows/Linux screen-saver, macOS floating). */
function topmostLevel(platform) {
  return platform === 'darwin' ? 'floating' : 'screen-saver';
}

/** A note id that is safe as a window key / IPC selector. */
function safeNoteId(value) {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    value.length <= 200 &&
    value !== '__proto__' &&
    value !== 'prototype' &&
    value !== 'constructor'
  );
}

module.exports = {
  OPACITY_MIN,
  OPACITY_MAX,
  OPACITY_DEFAULT,
  DEFAULT_MODE,
  MODES,
  WINDOW_DEFAULT_WIDTH,
  WINDOW_DEFAULT_HEIGHT,
  TITLE_DEFAULT_WIDTH,
  TITLE_DEFAULT_HEIGHT,
  WINDOW_MIN_WIDTH,
  WINDOW_MIN_HEIGHT,
  TITLE_MIN_HEIGHT,
  FULL_MIN_HEIGHT,
  WINDOW_MAX_WIDTH,
  WINDOW_MAX_HEIGHT,
  BOUNDS_LIMIT,
  COLORS,
  DEFAULT_COLOR,
  HELPER_POLL_MS,
  clamp,
  hasGeometry,
  normalizeOpacity,
  normalizeColor,
  normalizeMode,
  minHeightForMode,
  pickWorkArea,
  clampBounds,
  defaultBounds,
  resolveWindowBounds,
  sameBounds,
  topmostLevel,
  safeNoteId,
};
