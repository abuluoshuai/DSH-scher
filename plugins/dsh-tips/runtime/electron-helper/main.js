'use strict';

/**
 * dsh-tips desktop sticky-note helper — Electron main process.
 *
 * One Helper process renders every pinned note (one frameless transparent
 * BrowserWindow each). It polls the Host's loopback bridge for note/window
 * state, reports moved/resized/pin/opacity/close changes back, and exits when
 * the Host goes away (host pid gone, bridge unreachable, or parent pipe gone).
 *
 * The bridge URL + per-launch token are read from the spawn environment only.
 * The renderer never receives them; it talks to this process via preload IPC.
 * Edits are saved by the Host through its note store — the Helper never writes
 * notes.json or desktop.json itself.
 */

let electronApi;
try {
  electronApi = require('electron');
} catch (error) {
  process.stderr.write(
    '[dsh-tips-helper] failed to load electron (is this process running as plain Node?): ' +
      (error && error.message ? error.message.split('\n')[0] : String(error)) +
      '\n',
  );
  process.exit(3);
}

const { app, BrowserWindow, Menu, ipcMain, screen, shell } = electronApi;
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {
  FULL_MIN_HEIGHT,
  HELPER_POLL_MS,
  TITLE_DEFAULT_HEIGHT,
  TITLE_DEFAULT_WIDTH,
  TITLE_MIN_HEIGHT,
  WINDOW_DEFAULT_HEIGHT,
  WINDOW_DEFAULT_WIDTH,
  WINDOW_MAX_HEIGHT,
  WINDOW_MAX_WIDTH,
  WINDOW_MIN_WIDTH,
  clamp,
  hasGeometry,
  minHeightForMode,
  normalizeColor,
  normalizeMode,
  normalizeOpacity,
  resolveWindowBounds,
  safeNoteId,
  sameBounds,
  topmostLevel,
} = require('./logic.js');

const ENV = process.env;
const APP_NAME = 'dsh-tips-helper';
const BRIDGE_URL = String(ENV.DSH_TIPS_BRIDGE_URL || '');
const TOKEN = String(ENV.DSH_TIPS_BRIDGE_TOKEN || '');
const HOST_PID = Number.parseInt(String(ENV.DSH_TIPS_HOST_PID || ''), 10) || 0;
const POLL_MS = clamp(Number.parseInt(String(ENV.DSH_TIPS_POLL_MS || ''), 10) || HELPER_POLL_MS, 250, 5000);
const BRIDGE_LOSS_MS = 8000;
const HOST_POLL_MS = 1500;
const BOUNDS_DEBOUNCE_MS = 320;
const DEBUG = ENV.DSH_TIPS_DEBUG === '1';
const SMOKE = ENV.DSH_TIPS_SMOKE === '1';
const SMOKE_OUT = ENV.DSH_TIPS_SMOKE_OUT || '';
const SMOKE_DELAY_MS = clamp(Number.parseInt(String(ENV.DSH_TIPS_SMOKE_DELAY_MS || ''), 10) || 450, 50, 5000);

function writeStderr(line) {
  try {
    process.stderr.write(`[dsh-tips-helper] ${String(line).replace(/\r?\n/g, ' ')}\n`);
  } catch {
    /* pipe already gone */
  }
}

function isLoopbackBridgeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port !== '';
  } catch {
    return false;
  }
}

if (!isLoopbackBridgeUrl(BRIDGE_URL) || TOKEN.length < 32) {
  writeStderr('missing/invalid DSH_TIPS_BRIDGE_URL or DSH_TIPS_BRIDGE_TOKEN; refusing to start');
  process.exit(2);
}

app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId('com.dsh.tips.helper');

// Keep every Chromium profile write under the DSH home (or the temp home used by
// tests) instead of the shared %APPDATA%/dsh-tips-helper directory.
if (typeof ENV.DSH_TIPS_USER_DATA === 'string' && ENV.DSH_TIPS_USER_DATA !== '') {
  try {
    const userData = ENV.DSH_TIPS_USER_DATA;
    fs.mkdirSync(path.join(userData, 'session'), { recursive: true });
    fs.mkdirSync(path.join(userData, 'crash-dumps'), { recursive: true });
    app.setPath('userData', userData);
    app.setPath('sessionData', path.join(userData, 'session'));
    app.setPath('crashDumps', path.join(userData, 'crash-dumps'));
  } catch (error) {
    writeStderr(`cannot use DSH_TIPS_USER_DATA: ${error && error.message ? error.message : error}`);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  writeStderr('another dsh-tips helper instance is already running for this profile; exiting');
  app.exit(0);
} else {
  startApplication();
}

/**
 * Everything below is inside a function so the single-instance early exit does
 * not fall through into window/IPC setup.
 */
function startApplication() {
  let quitting = false;
  let pollTimer = null;
  let lastReachableAt = Date.now();
  let consecutiveFailures = 0;
  let lastBootstrapErrorLogAt = 0;
  let lastReportErrorLogAt = 0;
  let smokeStarted = false;
  let hostTimer = null;

  /** noteId → entry; entry.win may be destroyed momentarily during close. */
  const windows = new Map();
  /** webContents.id → entry (safe to use after the window is destroyed). */
  const byWebContents = new Map();
  const createFailures = new Map();

  function sleep(ms) {
    return new Promise(resolve => {
      const timer = setTimeout(resolve, ms);
      timer.unref?.();
    });
  }

  function quit(reason, code = 0) {
    if (quitting) return;
    quitting = true;
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (hostTimer !== null) clearInterval(hostTimer);
    if (code !== 0) {
      writeStderr(`exiting (${reason}), code=${code}`);
      try {
        app.exit(code);
      } catch {
        process.exit(code);
      }
      return;
    }
    writeStderr(`exiting (${reason})`);
    if (app.isReady()) {
      try {
        app.quit();
      } catch {
        try {
          app.exit(0);
        } catch {
          /* ignore */
        }
      }
    } else {
      try {
        app.exit(0);
      } catch {
        /* ignore */
      }
    }
  }

  // Broken parent pipes mean the Host is gone: never let EPIPE become an
  // uncaught exception (Electron would show a blocking dialog instead of exit).
  for (const stream of [process.stdout, process.stderr]) {
    stream.on('error', error => {
      if (error && (error.code === 'EPIPE' || error.code === 'ERR_STREAM_DESTROYED')) quit('pipe-closed');
    });
  }
  process.on('uncaughtException', error => {
    writeStderr(`uncaught exception: ${error && error.stack ? error.stack.split('\n')[0] : error}`);
    quit('uncaught-exception');
  });
  process.on('unhandledRejection', error => {
    writeStderr(`unhandled rejection: ${error && error.message ? error.message : error}`);
  });
  process.on('SIGTERM', () => quit('sigterm'));
  process.on('SIGINT', () => quit('sigint'));

  app.on('before-quit', () => {
    quitting = true;
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    for (const entry of windows.values()) {
      if (entry.boundsTimer !== null) clearTimeout(entry.boundsTimer);
      if (entry.visibilityTimer !== null) clearTimeout(entry.visibilityTimer);
      if (entry.resizing !== null) stopResize(entry, false);
      if (entry.moving !== null) stopMove(entry, false);
    }
  });

  // The Host stops us explicitly when no note is pinned; never auto-quit just
  // because a window closed (the Host may still be about to report state).
  app.on('window-all-closed', () => {});

  // ── bridge HTTP client (main process only; token never leaves this process) ──

  function request(method, pathname, body, timeoutMs = 4500) {
    return new Promise((resolve, reject) => {
      let payload = null;
      if (body !== undefined) payload = Buffer.from(JSON.stringify(body), 'utf8');
      const port = Number(new URL(BRIDGE_URL).port);
      const headers = { authorization: `Bearer ${TOKEN}` };
      if (payload !== null) {
        headers['content-type'] = 'application/json';
        headers['content-length'] = String(payload.length);
      }
      const req = http.request(
        { hostname: '127.0.0.1', port, path: pathname, method, headers },
        response => {
          const chunks = [];
          response.on('data', chunk => chunks.push(chunk));
          response.on('end', () => {
            let parsed = null;
            try {
              parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            } catch {
              parsed = null;
            }
            resolve({ status: response.statusCode || 0, body: parsed });
          });
          response.on('error', reject);
        },
      );
      req.on('error', reject);
      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error('request timed out'));
      });
      if (payload !== null) req.write(payload);
      req.end();
    });
  }

  function describeRequestError(error) {
    if (error && typeof error.message === 'string') return error.message;
    return String(error);
  }

  // ── per-window state helpers ──────────────────────────────────────────────

  function windowStateForRenderer(entry) {
    let bounds = null;
    try {
      if (!entry.win.isDestroyed()) bounds = entry.win.getBounds();
    } catch {
      bounds = null;
    }
    return {
      pinned: entry.window.pinned,
      opacity: entry.window.opacity,
      mode: entry.mode,
      titleWidth: entry.sizes.title.width,
      titleHeight: entry.sizes.title.height,
      fullWidth: entry.sizes.full.width,
      fullHeight: entry.sizes.full.height,
      ...(bounds === null ? {} : { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }),
    };
  }

  function statePayload(entry) {
    return { note: entry.note, window: windowStateForRenderer(entry) };
  }

  function markSent(entry, force = false) {
    if (entry.win.isDestroyed()) return false;
    const note = entry.note;
    const pinned = entry.window.pinned;
    const opacity = entry.window.opacity;
    const mode = entry.mode;
    const sent = entry.sent;
    const changed =
      force ||
      sent === null ||
      sent.updatedAt !== note.updatedAt ||
      sent.title !== note.title ||
      sent.body !== note.body ||
      sent.color !== note.color ||
      sent.pinned !== pinned ||
      sent.opacity !== opacity ||
      sent.mode !== mode;
    if (!changed) return false;
    entry.sent = {
      updatedAt: note.updatedAt,
      title: note.title,
      body: note.body,
      color: note.color,
      pinned,
      opacity,
      mode,
    };
    return true;
  }

  function pushStateIfChanged(entry, force = false) {
    if (entry.win.isDestroyed()) return;
    if (entry.rendererLoaded !== true) return;
    if (!markSent(entry, force)) return;
    try {
      entry.win.webContents.send('tips:state', statePayload(entry));
    } catch (error) {
      writeStderr(`push state failed: ${error && error.message ? error.message : error}`);
    }
  }

  function reportWindow(entry, patch) {
    return request('POST', '/window', { id: entry.id, ...patch })
      .then(result => {
        if (result.body && result.body.ok) {
          return { ok: true, window: result.body.value ? result.body.value.window : undefined };
        }
        const error = (result.body && result.body.error) || { code: 'http', message: `请求失败（${result.status}）` };
        if (result.status !== 409 && !quitting) {
          const now = Date.now();
          if (now - lastReportErrorLogAt > 4000) {
            lastReportErrorLogAt = now;
            writeStderr(`window report rejected (${result.status} ${error.code || ''}): ${error.message || ''}`);
          }
        }
        return { ok: false, error, status: result.status };
      })
      .catch(error => {
        if (!quitting) {
          const now = Date.now();
          if (now - lastReportErrorLogAt > 4000) {
            lastReportErrorLogAt = now;
            writeStderr(`window report failed: ${describeRequestError(error)}`);
          }
        }
        return { ok: false, error: { code: 'bridge', message: '无法连接 DSH' } };
      });
  }

  function enqueueReport(entry, task) {
    const run = entry.reportChain.then(task, task);
    entry.reportChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function reportClosedWithRetry(entry) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await enqueueReport(entry, () => reportWindow(entry, { closed: true }));
      if (result.ok || result.status === 409) return result;
      if (quitting) return result;
      await sleep(250);
    }
    return { ok: false };
  }

  // ── BrowserWindow lifecycle ───────────────────────────────────────────────

  function applyPin(entry, pinned) {
    entry.window.pinned = Boolean(pinned);
    if (entry.win.isDestroyed()) return;
    const level = topmostLevel(process.platform);
    try {
      entry.win.setAlwaysOnTop(entry.window.pinned, level);
    } catch (error) {
      writeStderr(`setAlwaysOnTop failed: ${error && error.message ? error.message : error}`);
    }
    try {
      entry.win.setSkipTaskbar(entry.window.pinned);
    } catch (error) {
      writeStderr(`setSkipTaskbar failed: ${error && error.message ? error.message : error}`);
    }
    try {
      if (entry.window.pinned) entry.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      else entry.win.setVisibleOnAllWorkspaces(false);
    } catch {
      /* not supported on Windows — harmless */
    }
    if (entry.window.pinned && !entry.win.isDestroyed()) {
      try {
        entry.win.setAlwaysOnTop(true, level);
      } catch {
        /* ignore */
      }
    }
  }

  function showEntry(entry, focus) {
    if (entry.win.isDestroyed()) return;
    try {
      if (focus) {
        if (entry.win.isMinimized()) entry.win.restore();
        entry.win.show();
        entry.win.focus();
      } else if (!entry.win.isVisible()) {
        entry.win.showInactive();
      }
    } catch (error) {
      writeStderr(`show window failed: ${error && error.message ? error.message : error}`);
    }
    entry.visible = !entry.win.isDestroyed() && entry.win.isVisible();
    if (entry.window.pinned && !entry.win.isDestroyed()) {
      // Re-assert after show: Windows may rebuild the taskbar button on show.
      try {
        entry.win.setSkipTaskbar(true);
      } catch {
        /* ignore */
      }
      try {
        entry.win.setAlwaysOnTop(true, topmostLevel(process.platform));
      } catch {
        /* ignore */
      }
    }
  }

  function focusEntry(entry) {
    showEntry(entry, true);
  }

  function scheduleBoundsReport(entry) {
    if (entry.closedByHost || entry.closing || entry.resizing !== null || entry.moving !== null) return;
    if (entry.boundsTimer !== null) clearTimeout(entry.boundsTimer);
    entry.boundsTimer = setTimeout(() => {
      entry.boundsTimer = null;
      if (entry.closedByHost || entry.closing || entry.win.isDestroyed()) return;
      const bounds = entry.win.getBounds();
      if (sameBounds(bounds, entry.lastReportedBounds, 2)) return;
      entry.lastReportedBounds = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
      entry.window.x = bounds.x;
      entry.window.y = bounds.y;
      entry.window.width = bounds.width;
      entry.window.height = bounds.height;
      entry.sizes[entry.mode] = { width: bounds.width, height: bounds.height };
      const mode = entry.mode;
      markAwaitingEcho(entry);
      void enqueueReport(entry, () => reportWindow(entry, { mode, ...bounds }));
    }, BOUNDS_DEBOUNCE_MS);
    entry.boundsTimer.unref?.();
  }

  function handleClosed(entry) {
    if (entry.visibilityTimer !== null) {
      clearTimeout(entry.visibilityTimer);
      entry.visibilityTimer = null;
    }
    if (entry.boundsTimer !== null) {
      clearTimeout(entry.boundsTimer);
      entry.boundsTimer = null;
    }
    if (entry.resizing !== null) stopResize(entry, false);
    if (entry.moving !== null) stopMove(entry, false);
    byWebContents.delete(entry.webContentsId);
    if (windows.get(entry.id) === entry) windows.delete(entry.id);
    if (!entry.closedByHost && !entry.closeReported && !quitting) {
      entry.closeReported = true;
      void reportClosedWithRetry(entry);
    }
    if (DEBUG) writeStderr(`window closed (${entry.id})`);
  }

  function wireWindow(entry) {
    const win = entry.win;
    const contents = win.webContents;

    win.once('ready-to-show', () => {
      if (!entry.visible) showEntry(entry, false);
    });
    entry.visibilityTimer = setTimeout(() => {
      entry.visibilityTimer = null;
      if (!win.isDestroyed() && !entry.visible) showEntry(entry, false);
    }, 900);
    entry.visibilityTimer.unref?.();

    contents.once('did-finish-load', () => {
      pushStateIfChanged(entry);
    });
    contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
      writeStderr(`window load failed (${errorCode} ${errorDescription}) ${validatedURL || ''}`);
    });
    contents.on('render-process-gone', (_event, details) => {
      writeStderr(`renderer gone: ${details && details.reason ? details.reason : 'unknown'}`);
    });
    contents.on('will-navigate', (event, url) => {
      event.preventDefault();
      if (DEBUG) writeStderr(`navigation blocked: ${String(url).slice(0, 120)}`);
    });
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));

    contents.on('console-message', (...args) => {
      let level;
      let message;
      const first = args[0];
      if (first !== null && typeof first === 'object' && typeof first.message === 'string') {
        level = first.level;
        message = first.message;
      } else {
        level = args[1];
        message = args[2];
      }
      const isError = level === 3 || level === 'error';
      const isWarn = level === 2 || level === 'warning' || level === 'warn';
      if ((isError || isWarn || DEBUG) && typeof message === 'string') {
        writeStderr(`renderer console${isError ? ' [error]' : isWarn ? ' [warn]' : ''}: ${message.slice(0, 600)}`);
      }
    });

    contents.on('context-menu', (_event, params) => {
      const template = [];
      if (params.isEditable) {
        const flags = params.editFlags || {};
        template.push(
          { role: 'undo', enabled: flags.canUndo !== false },
          { role: 'redo', enabled: flags.canRedo !== false },
          { type: 'separator' },
          { role: 'cut', enabled: flags.canCut !== false },
          { role: 'copy', enabled: flags.canCopy !== false },
          { role: 'paste', enabled: flags.canPaste !== false },
          { type: 'separator' },
          { role: 'selectAll', enabled: flags.canSelectAll !== false },
        );
      } else if (typeof params.selectionText === 'string' && params.selectionText.trim() !== '') {
        template.push({ role: 'copy' }, { type: 'separator' }, { role: 'selectAll' });
      } else {
        return;
      }
      try {
        Menu.buildFromTemplate(template).popup({ window: win });
      } catch {
        /* the window may have closed between the event and the menu */
      }
    });

    win.on('move', () => scheduleBoundsReport(entry));
    win.on('resize', () => scheduleBoundsReport(entry));
    win.on('moved', () => scheduleBoundsReport(entry));
    win.on('resized', () => scheduleBoundsReport(entry));
    win.on('unresponsive', () => writeStderr(`window unresponsive (${entry.id})`));
    win.on('closed', () => handleClosed(entry));
  }

  function browserWindowOptions(note, bounds, pinned, mode) {
    const options = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: WINDOW_MIN_WIDTH,
      minHeight: minHeightForMode(mode),
      maxWidth: WINDOW_MAX_WIDTH,
      maxHeight: WINDOW_MAX_HEIGHT,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: Boolean(pinned),
      alwaysOnTop: Boolean(pinned),
      hasShadow: false,
      show: false,
      title: note.title || '便笺',
      icon: path.join(__dirname, 'icon.png'),
      roundedCorners: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        spellcheck: false,
        webSecurity: true,
        devTools: DEBUG,
        backgroundThrottling: false,
      },
    };
    return options;
  }

  function primaryDisplayInfo() {
    const displays = screen.getAllDisplays();
    let primaryIndex = 0;
    try {
      const primary = screen.getPrimaryDisplay();
      const index = displays.findIndex(display => display.id === primary.id);
      if (index >= 0) primaryIndex = index;
    } catch {
      primaryIndex = 0;
    }
    return {
      displays: displays.map(display => ({ id: display.id, workArea: display.workArea })),
      primaryIndex,
    };
  }

  /** Mark that a local change is on its way to the Host; ignore stale polls until the echo. */
  function markAwaitingEcho(entry) {
    entry.awaitingEcho = { since: Date.now() };
  }

  /** Remember the current window size as the active mode's size before switching. */
  function captureCurrentBounds(entry) {
    if (entry.boundsTimer !== null) {
      clearTimeout(entry.boundsTimer);
      entry.boundsTimer = null;
    }
    try {
      const bounds = entry.win.getBounds();
      entry.sizes[entry.mode] = { width: bounds.width, height: bounds.height };
      return bounds;
    } catch {
      return null;
    }
  }

  /**
   * Apply a mode switch from this window's own UI: keep x/y, use the target
   * mode's remembered size, clamp to the current work area and report back.
   */
  function applyModeLocally(entry, targetMode, at) {
    let current = at;
    if (current === undefined || current === null) current = captureCurrentBounds(entry);
    if (current === null || current === undefined) {
      try {
        current = entry.win.getBounds();
      } catch {
        current = null;
      }
    }
    if (current === null) return null;
    const target = entry.sizes[targetMode];
    const { displays, primaryIndex } = primaryDisplayInfo();
    const resolved = resolveWindowBounds({
      desired: { x: current.x, y: current.y, width: target.width, height: target.height },
      displays,
      primaryIndex,
      mode: targetMode,
    });
    entry.mode = targetMode;
    try {
      entry.win.setMinimumSize(WINDOW_MIN_WIDTH, minHeightForMode(targetMode));
      if (!sameBounds(entry.win.getBounds(), resolved.bounds, 2)) entry.win.setBounds(resolved.bounds);
    } catch (error) {
      writeStderr(`switch mode failed: ${error && error.message ? error.message : error}`);
    }
    let actual = resolved.bounds;
    try {
      if (!entry.win.isDestroyed()) actual = entry.win.getBounds();
    } catch {
      /* keep resolved bounds */
    }
    entry.lastReportedBounds = { x: actual.x, y: actual.y, width: actual.width, height: actual.height };
    entry.window.x = actual.x;
    entry.window.y = actual.y;
    entry.window.width = actual.width;
    entry.window.height = actual.height;
    entry.sizes[targetMode] = { width: actual.width, height: actual.height };
    return actual;
  }

  /** Apply a mode change that came from the Host state (not from this window's switch). */
  function applyModeFromRemote(entry, remote, index) {
    const targetMode = remote.mode;
    const size = remote.sizes[targetMode];
    let current = null;
    try {
      current = entry.win.getBounds();
    } catch {
      current = null;
    }
    const x = Number.isFinite(remote.x) ? remote.x : current ? current.x : 100;
    const y = Number.isFinite(remote.y) ? remote.y : current ? current.y : 100;
    const { displays, primaryIndex } = primaryDisplayInfo();
    const resolved = resolveWindowBounds({
      desired: { x, y, width: size.width, height: size.height },
      displays,
      primaryIndex,
      index,
      mode: targetMode,
    });
    entry.mode = targetMode;
    entry.sizes = {
      title: { width: remote.sizes.title.width, height: remote.sizes.title.height },
      full: { width: remote.sizes.full.width, height: remote.sizes.full.height },
    };
    try {
      entry.win.setMinimumSize(WINDOW_MIN_WIDTH, minHeightForMode(targetMode));
      if (!sameBounds(entry.win.getBounds(), resolved.bounds, 2)) entry.win.setBounds(resolved.bounds);
    } catch (error) {
      writeStderr(`apply remote mode failed: ${error && error.message ? error.message : error}`);
    }
    let actual = resolved.bounds;
    try {
      if (!entry.win.isDestroyed()) actual = entry.win.getBounds();
    } catch {
      /* keep resolved bounds */
    }
    entry.lastReportedBounds = { x: actual.x, y: actual.y, width: actual.width, height: actual.height };
    entry.window.x = actual.x;
    entry.window.y = actual.y;
    entry.window.width = actual.width;
    entry.window.height = actual.height;
    entry.sizes[targetMode] = { width: actual.width, height: actual.height };
    if (resolved.clamped || !sameBounds(actual, { x, y, width: size.width, height: size.height }, 2)) {
      markAwaitingEcho(entry);
      const mode = targetMode;
      void enqueueReport(entry, () => reportWindow(entry, { mode, ...actual }));
    }
    if (DEBUG) writeStderr(`window mode changed from host (${entry.id} -> ${targetMode})`);
  }

  function createEntry(note, remote, index) {
    const { displays, primaryIndex } = primaryDisplayInfo();
    const active = remote.mode === 'full' ? remote.sizes.full : remote.sizes.title;
    const desired =
      Number.isFinite(remote.x) && Number.isFinite(remote.y)
        ? { x: remote.x, y: remote.y, width: active.width, height: active.height }
        : undefined;
    const resolved = resolveWindowBounds({
      desired,
      displays,
      primaryIndex,
      index,
      mode: remote.mode,
      width: active.width,
      height: active.height,
    });
    const bounds = resolved.bounds;
    const win = new BrowserWindow(browserWindowOptions(note, bounds, remote.pinned, remote.mode));
    const entry = {
      id: note.id,
      note,
      win,
      webContentsId: win.webContents.id,
      window: { pinned: remote.pinned, opacity: remote.opacity },
      mode: remote.mode,
      sizes: {
        title: { width: remote.sizes.title.width, height: remote.sizes.title.height },
        full: { width: remote.sizes.full.width, height: remote.sizes.full.height },
      },
      visible: false,
      rendererLoaded: false,
      lastFocusAt: typeof remote.focusAt === 'number' ? remote.focusAt : 0,
      lastReportedBounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      reportChain: Promise.resolve(),
      boundsTimer: null,
      visibilityTimer: null,
      resizing: null,
      moving: null,
      awaitingEcho: null,
      closedByHost: false,
      closeReported: false,
      closing: false,
      sent: null,
    };
    windows.set(note.id, entry);
    byWebContents.set(entry.webContentsId, entry);
    applyPin(entry, remote.pinned);
    wireWindow(entry);

    win.loadFile(path.join(__dirname, 'index.html')).catch(error => {
      writeStderr(`loadFile failed: ${error && error.message ? error.message : error}`);
    });

    let actual = bounds;
    try {
      actual = win.getBounds();
    } catch {
      actual = bounds;
    }
    entry.lastReportedBounds = { x: actual.x, y: actual.y, width: actual.width, height: actual.height };
    entry.window.x = actual.x;
    entry.window.y = actual.y;
    entry.window.width = actual.width;
    entry.window.height = actual.height;

    const shouldReport = desired === undefined || resolved.clamped || !sameBounds(actual, desired, 2);
    if (shouldReport) {
      entry.sizes[entry.mode] = { width: actual.width, height: actual.height };
      markAwaitingEcho(entry);
      const mode = entry.mode;
      void enqueueReport(entry, () => reportWindow(entry, { mode, ...actual }));
    }
    if (DEBUG) {
      writeStderr(`window created (${note.id}) bounds=${JSON.stringify(actual)} pinned=${remote.pinned} mode=${remote.mode}`);
    }
    return entry;
  }

  function updateEntry(entry, note, remote, index) {
    if (entry.win.isDestroyed()) {
      handleClosed(entry);
      return;
    }
    if (note.updatedAt >= entry.note.updatedAt) entry.note = note;

    if (typeof remote.focusAt === 'number' && remote.focusAt > entry.lastFocusAt) {
      entry.lastFocusAt = remote.focusAt;
      focusEntry(entry);
    }

    // A local change (pin/opacity/mode/move/resize) may still be in flight to
    // the Host. Ignore stale polls until the Host echoes our new local state.
    if (entry.awaitingEcho !== null) {
      const echo =
        remote.mode === entry.mode &&
        remote.pinned === entry.window.pinned &&
        Math.abs(remote.opacity - entry.window.opacity) < 0.001 &&
        (!hasGeometry(remote) || sameBounds(remote, entry.lastReportedBounds, 2));
      if (echo || Date.now() - entry.awaitingEcho.since > 5000) entry.awaitingEcho = null;
    }
    const echoPending = entry.awaitingEcho !== null;
    const busy = entry.resizing !== null || entry.moving !== null;

    if (!echoPending && !busy) {
      if (remote.pinned !== entry.window.pinned) applyPin(entry, remote.pinned);
      if (Math.abs(remote.opacity - entry.window.opacity) > 0.0005) entry.window.opacity = remote.opacity;

      // Remember both modes' sizes as reported by the Host before applying
      // geometry; the active mode's actual bounds are written back below.
      entry.sizes.title = { width: remote.sizes.title.width, height: remote.sizes.title.height };
      entry.sizes.full = { width: remote.sizes.full.width, height: remote.sizes.full.height };

      if (remote.mode !== entry.mode) {
        applyModeFromRemote(entry, remote, index);
      } else if (hasGeometry(remote) && !sameBounds(remote, entry.lastReportedBounds, 2)) {
        const { displays, primaryIndex } = primaryDisplayInfo();
        const mode = entry.mode;
        const resolved = resolveWindowBounds({
          desired: { x: remote.x, y: remote.y, width: remote.width, height: remote.height },
          displays,
          primaryIndex,
          index,
          mode,
        });
        try {
          const current = entry.win.getBounds();
          if (!sameBounds(current, resolved.bounds, 2)) entry.win.setBounds(resolved.bounds);
          const actual = entry.win.getBounds();
          entry.lastReportedBounds = { x: actual.x, y: actual.y, width: actual.width, height: actual.height };
          entry.window.x = actual.x;
          entry.window.y = actual.y;
          entry.window.width = actual.width;
          entry.window.height = actual.height;
          entry.sizes[mode] = { width: actual.width, height: actual.height };
          if (resolved.clamped || !sameBounds(actual, remote, 2)) {
            markAwaitingEcho(entry);
            const expectedMode = mode;
            void enqueueReport(entry, () => reportWindow(entry, { mode: expectedMode, ...actual }));
          }
        } catch (error) {
          writeStderr(`apply bounds failed: ${error && error.message ? error.message : error}`);
        }
      }
    }

    pushStateIfChanged(entry);
  }

  function closeEntry(entry, byHost) {
    if (entry.win.isDestroyed()) return;
    if (byHost) {
      entry.closedByHost = true;
      entry.closeReported = true;
    }
    if (entry.boundsTimer !== null) {
      clearTimeout(entry.boundsTimer);
      entry.boundsTimer = null;
    }
    try {
      entry.win.destroy();
    } catch {
      /* already gone */
    }
  }

  function normalizeRemoteNote(raw) {
    if (raw === null || typeof raw !== 'object') return null;
    if (!safeNoteId(raw.id)) return null;
    return {
      id: raw.id,
      title: typeof raw.title === 'string' ? raw.title : '无标题便笺',
      body: typeof raw.body === 'string' ? raw.body : '',
      color: normalizeColor(raw.color),
      updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
    };
  }

  function normalizeRemoteWindow(raw) {
    const source = raw !== null && typeof raw === 'object' ? raw : {};
    const number = key => (typeof source[key] === 'number' && Number.isFinite(source[key]) ? source[key] : undefined);
    const mode = normalizeMode(source.mode);
    const title = {
      width: clamp(Math.round(number('titleWidth') ?? TITLE_DEFAULT_WIDTH), WINDOW_MIN_WIDTH, WINDOW_MAX_WIDTH),
      height: clamp(Math.round(number('titleHeight') ?? TITLE_DEFAULT_HEIGHT), TITLE_MIN_HEIGHT, WINDOW_MAX_HEIGHT),
    };
    const full = {
      width: clamp(Math.round(number('fullWidth') ?? number('width') ?? WINDOW_DEFAULT_WIDTH), WINDOW_MIN_WIDTH, WINDOW_MAX_WIDTH),
      height: clamp(Math.round(number('fullHeight') ?? number('height') ?? WINDOW_DEFAULT_HEIGHT), FULL_MIN_HEIGHT, WINDOW_MAX_HEIGHT),
    };
    const result = {
      mode,
      sizes: { title, full },
      pinned: typeof source.pinned === 'boolean' ? source.pinned : true,
      opacity: normalizeOpacity(source.opacity),
    };
    if (number('focusAt') !== undefined) result.focusAt = source.focusAt;
    if (number('x') !== undefined && number('y') !== undefined) {
      result.x = Math.round(source.x);
      result.y = Math.round(source.y);
      result.width = mode === 'full' ? full.width : title.width;
      result.height = mode === 'full' ? full.height : title.height;
    }
    return result;
  }

  function applyBootstrap(value) {
    if (value === null || typeof value !== 'object') return;
    const openRaw = Array.isArray(value.open) ? value.open : [];
    const notesRaw = Array.isArray(value.notes) ? value.notes : [];
    const windowsRaw = value.windows !== null && typeof value.windows === 'object' ? value.windows : {};

    const notes = new Map();
    for (const raw of notesRaw) {
      const note = normalizeRemoteNote(raw);
      if (note !== null) notes.set(note.id, note);
    }
    const open = [];
    for (const id of openRaw) {
      if (typeof id === 'string' && safeNoteId(id) && notes.has(id) && !open.includes(id)) open.push(id);
    }
    const openSet = new Set(open);

    for (const entry of [...windows.values()]) {
      if (!openSet.has(entry.id)) closeEntry(entry, true);
    }

    let index = 0;
    for (const id of open) {
      const note = notes.get(id);
      const rawWindow = windowsRaw[id] !== null && typeof windowsRaw[id] === 'object' ? windowsRaw[id] : {};
      const remote = normalizeRemoteWindow(rawWindow);
      const existing = windows.get(id);
      try {
        if (existing === undefined) {
          const failedAt = createFailures.get(id);
          if (failedAt !== undefined && Date.now() - failedAt < 5000) {
            index += 1;
            continue;
          }
          try {
            createEntry(note, remote, index);
            createFailures.delete(id);
          } catch (error) {
            createFailures.set(id, Date.now());
            writeStderr(`create window failed: ${error && error.message ? error.message : error}`);
          }
        } else {
          updateEntry(existing, note, remote, index);
        }
      } catch (error) {
        writeStderr(`reconcile failed: ${error && error.message ? error.message : error}`);
      }
      index += 1;
    }
  }

  async function pollOnce() {
    try {
      const result = await request('GET', '/bootstrap', undefined, 4000);
      if (!result.body || !result.body.ok) {
        const error = new Error(`bootstrap HTTP ${result.status}`);
        error.status = result.status;
        throw error;
      }
      lastReachableAt = Date.now();
      consecutiveFailures = 0;
      applyBootstrap(result.body.value);
    } catch (error) {
      consecutiveFailures += 1;
      const now = Date.now();
      if (now - lastBootstrapErrorLogAt > 5000) {
        lastBootstrapErrorLogAt = now;
        writeStderr(
          `bootstrap failed (${consecutiveFailures}x${error && error.status ? `, HTTP ${error.status}` : ''}): ${describeRequestError(error)}`,
        );
      }
      if (now - lastReachableAt > BRIDGE_LOSS_MS) quit('bridge-lost');
    }
  }

  async function pollLoop() {
    if (quitting) return;
    await pollOnce();
    if (quitting) return;
    pollTimer = setTimeout(() => {
      pollTimer = null;
      void pollLoop();
    }, POLL_MS);
  }

  async function announceReady() {
    try {
      const result = await request('POST', '/ready', { pid: process.pid }, 3000);
      if (!result.body || !result.body.ok) writeStderr(`ready rejected (HTTP ${result.status})`);
      else if (DEBUG) writeStderr('ready acknowledged');
    } catch (error) {
      writeStderr(`ready request failed: ${describeRequestError(error)}`);
    }
  }

  // ── local resize grip (works even where native transparent-window resize does not) ──

  function startResize(entry) {
    if (entry.resizing !== null || entry.closedByHost || entry.win.isDestroyed() || quitting) return;
    const startCursor = screen.getCursorScreenPoint();
    const startBounds = entry.win.getBounds();
    const resize = { startCursor, startBounds, timer: null, safetyTimer: null };
    resize.timer = setInterval(() => {
      if (entry.resizing !== resize || entry.win.isDestroyed() || quitting) return;
      try {
        const cursor = screen.getCursorScreenPoint();
        const width = clamp(startBounds.width + (cursor.x - startCursor.x), WINDOW_MIN_WIDTH, WINDOW_MAX_WIDTH);
        const height = clamp(startBounds.height + (cursor.y - startCursor.y), minHeightForMode(entry.mode), WINDOW_MAX_HEIGHT);
        const current = entry.win.getBounds();
        if (current.width !== width || current.height !== height) {
          entry.win.setBounds({ x: startBounds.x, y: startBounds.y, width, height });
        }
      } catch (error) {
        writeStderr(`resize failed: ${error && error.message ? error.message : error}`);
        stopResize(entry, true);
      }
    }, 16);
    resize.timer.unref?.();
    resize.safetyTimer = setTimeout(() => stopResize(entry, true), 30000);
    resize.safetyTimer.unref?.();
    entry.resizing = resize;
  }

  function stopResize(entry, report = true) {
    const resize = entry.resizing;
    if (resize === null) return;
    entry.resizing = null;
    clearInterval(resize.timer);
    clearTimeout(resize.safetyTimer);
    if (entry.win.isDestroyed() || !report || entry.closedByHost || entry.closing) return;
    try {
      const bounds = entry.win.getBounds();
      entry.lastReportedBounds = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
      entry.window.x = bounds.x;
      entry.window.y = bounds.y;
      entry.window.width = bounds.width;
      entry.window.height = bounds.height;
      entry.sizes[entry.mode] = { width: bounds.width, height: bounds.height };
      markAwaitingEcho(entry);
      const mode = entry.mode;
      void enqueueReport(entry, () => reportWindow(entry, { mode, ...bounds }));
    } catch {
      /* window closed mid-resize */
    }
  }

  // ── local title-bar drag (compact mode needs click-to-expand on the title) ──

  function startMove(entry) {
    if (entry.moving !== null || entry.resizing !== null || entry.closedByHost || entry.win.isDestroyed() || quitting) return;
    const startCursor = screen.getCursorScreenPoint();
    const startBounds = entry.win.getBounds();
    const move = { startCursor, startBounds, timer: null, safetyTimer: null };
    move.timer = setInterval(() => {
      if (entry.moving !== move || entry.win.isDestroyed() || quitting) return;
      try {
        const cursor = screen.getCursorScreenPoint();
        const x = startBounds.x + (cursor.x - startCursor.x);
        const y = startBounds.y + (cursor.y - startCursor.y);
        const current = entry.win.getBounds();
        if (current.x !== x || current.y !== y) {
          entry.win.setBounds({ x: Math.round(x), y: Math.round(y), width: startBounds.width, height: startBounds.height });
        }
      } catch (error) {
        writeStderr(`move failed: ${error && error.message ? error.message : error}`);
        stopMove(entry, true);
      }
    }, 16);
    move.timer.unref?.();
    move.safetyTimer = setTimeout(() => stopMove(entry, true), 30000);
    move.safetyTimer.unref?.();
    entry.moving = move;
  }

  function stopMove(entry, report = true) {
    const move = entry.moving;
    if (move === null) return;
    entry.moving = null;
    clearInterval(move.timer);
    clearTimeout(move.safetyTimer);
    if (entry.win.isDestroyed() || !report || entry.closedByHost || entry.closing) return;
    try {
      const bounds = entry.win.getBounds();
      entry.lastReportedBounds = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
      entry.window.x = bounds.x;
      entry.window.y = bounds.y;
      entry.window.width = bounds.width;
      entry.window.height = bounds.height;
      entry.sizes[entry.mode] = { width: bounds.width, height: bounds.height };
      markAwaitingEcho(entry);
      const mode = entry.mode;
      void enqueueReport(entry, () => reportWindow(entry, { mode, ...bounds }));
    } catch {
      /* window closed mid-move */
    }
  }

  // ── IPC ───────────────────────────────────────────────────────────────────

  function entryForWebContents(contents) {
    if (!contents) return null;
    const entry = byWebContents.get(contents.id);
    if (!entry || entry.closedByHost || entry.win.isDestroyed()) return null;
    return entry;
  }

  function entryForEvent(event) {
    return entryForWebContents(event ? event.sender : null);
  }

  async function updateWindowFromRenderer(entry, patch) {
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
      return { ok: false, error: { code: 'invalid-window', message: '窗口更新无效' } };
    }
    const allowed = {};
    let any = false;
    if (patch.pinned !== undefined) {
      if (typeof patch.pinned !== 'boolean') return { ok: false, error: { code: 'invalid-window', message: 'pinned 必须是布尔值' } };
      allowed.pinned = patch.pinned;
      any = true;
    }
    if (patch.opacity !== undefined) {
      if (typeof patch.opacity !== 'number' || !Number.isFinite(patch.opacity)) {
        return { ok: false, error: { code: 'invalid-window', message: 'opacity 必须是数字' } };
      }
      allowed.opacity = normalizeOpacity(patch.opacity);
      any = true;
    }
    let requestedMode = null;
    if (patch.mode !== undefined) {
      if (patch.mode !== 'title' && patch.mode !== 'full') {
        return { ok: false, error: { code: 'invalid-window', message: "mode 只能是 'title' 或 'full'" } };
      }
      requestedMode = patch.mode;
      any = true;
    }
    if (!any) return { ok: false, error: { code: 'invalid-window', message: '没有可更新的窗口设置' } };
    if (entry.closedByHost || entry.win.isDestroyed()) {
      return { ok: false, error: { code: 'gone', message: '该便笺窗口已关闭' } };
    }

    const previous = {
      pinned: entry.window.pinned,
      opacity: entry.window.opacity,
      mode: entry.mode,
      sizes: { title: { ...entry.sizes.title }, full: { ...entry.sizes.full } },
      bounds: null,
    };
    try {
      previous.bounds = entry.win.getBounds();
    } catch {
      previous.bounds = null;
    }
    if (allowed.pinned !== undefined) applyPin(entry, allowed.pinned);
    if (allowed.opacity !== undefined) entry.window.opacity = allowed.opacity;

    const sent = {};
    if (allowed.pinned !== undefined) sent.pinned = allowed.pinned;
    if (allowed.opacity !== undefined) sent.opacity = allowed.opacity;
    if (requestedMode !== null && requestedMode !== entry.mode) {
      // Flush any pending resize into the old mode's remembered size first.
      const at = captureCurrentBounds(entry);
      const actual = applyModeLocally(entry, requestedMode, at);
      if (actual === null) return { ok: false, error: { code: 'gone', message: '窗口不可用' } };
      sent.mode = requestedMode;
      sent.x = actual.x;
      sent.y = actual.y;
      sent.width = actual.width;
      sent.height = actual.height;
    } else {
      requestedMode = null;
    }
    if (Object.keys(sent).length === 0) return { ok: true, window: windowStateForRenderer(entry) };

    markAwaitingEcho(entry);
    const result = await enqueueReport(entry, () => reportWindow(entry, sent));
    if (!result.ok) {
      if (allowed.pinned !== undefined) applyPin(entry, previous.pinned);
      if (allowed.opacity !== undefined) entry.window.opacity = previous.opacity;
      if (requestedMode !== null) {
        entry.mode = previous.mode;
        entry.sizes = previous.sizes;
        try {
          entry.win.setMinimumSize(WINDOW_MIN_WIDTH, minHeightForMode(entry.mode));
          if (previous.bounds !== null) entry.win.setBounds(previous.bounds);
          const back = entry.win.getBounds();
          entry.lastReportedBounds = { x: back.x, y: back.y, width: back.width, height: back.height };
          entry.window.x = back.x;
          entry.window.y = back.y;
          entry.window.width = back.width;
          entry.window.height = back.height;
        } catch {
          /* best effort revert */
        }
      }
      entry.awaitingEcho = null;
      if (!entry.win.isDestroyed()) pushStateIfChanged(entry);
      return { ok: false, error: result.error || { code: 'bridge', message: '无法保存窗口设置' } };
    }
    if (result.window !== undefined && result.window !== null) {
      if (typeof result.window.pinned === 'boolean' && result.window.pinned !== entry.window.pinned) {
        applyPin(entry, result.window.pinned);
      }
      if (typeof result.window.opacity === 'number') entry.window.opacity = normalizeOpacity(result.window.opacity);
      if (requestedMode !== null) {
        // The Host accepted the switch; adopt its canonical mode/sizes and keep
        // awaiting the echo until the next bootstrap confirms it.
        if (typeof result.window.mode === 'string') entry.mode = normalizeMode(result.window.mode);
        for (const key of ['titleWidth', 'titleHeight', 'fullWidth', 'fullHeight']) {
          if (typeof result.window[key] === 'number' && Number.isFinite(result.window[key])) {
            if (key === 'titleWidth') entry.sizes.title.width = result.window[key];
            if (key === 'titleHeight') entry.sizes.title.height = result.window[key];
            if (key === 'fullWidth') entry.sizes.full.width = result.window[key];
            if (key === 'fullHeight') entry.sizes.full.height = result.window[key];
          }
        }
        if (['x', 'y', 'width', 'height'].every(key => typeof result.window[key] === 'number' && Number.isFinite(result.window[key]))) {
          entry.lastReportedBounds = { x: result.window.x, y: result.window.y, width: result.window.width, height: result.window.height };
          entry.sizes[entry.mode] = { width: result.window.width, height: result.window.height };
          entry.window.x = result.window.x;
          entry.window.y = result.window.y;
          entry.window.width = result.window.width;
          entry.window.height = result.window.height;
        }
      }
    }
    if (!entry.win.isDestroyed()) pushStateIfChanged(entry);
    return { ok: true, window: windowStateForRenderer(entry) };
  }

  async function saveNoteFromRenderer(entry, payload) {
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, error: { code: 'invalid-body', message: '保存内容无效' } };
    }
    const body = {};
    if (payload.title !== undefined) {
      if (typeof payload.title !== 'string') return { ok: false, error: { code: 'invalid-title', message: '标题必须是文本' } };
      if (payload.title.length > 500) return { ok: false, error: { code: 'invalid-title', message: '标题过长' } };
      body.title = payload.title;
    }
    if (payload.body !== undefined) {
      if (typeof payload.body !== 'string') return { ok: false, error: { code: 'invalid-body', message: '正文必须是文本' } };
      if (payload.body.length > 200000) return { ok: false, error: { code: 'invalid-body', message: '正文不能超过 200000 个字符' } };
      body.body = payload.body;
    }
    if (body.title === undefined && body.body === undefined) {
      return { ok: false, error: { code: 'invalid-body', message: '没有可保存的内容' } };
    }
    if (payload.baseUpdatedAt !== undefined && payload.baseUpdatedAt !== null) {
      if (typeof payload.baseUpdatedAt !== 'number' || !Number.isFinite(payload.baseUpdatedAt)) {
        return { ok: false, error: { code: 'invalid-body', message: 'baseUpdatedAt 必须是数字' } };
      }
      body.baseUpdatedAt = payload.baseUpdatedAt;
    }
    try {
      const result = await request('POST', '/note', { id: entry.id, ...body }, 8000);
      if (result.body && result.body.ok) {
        const note = result.body.value ? result.body.value.note : null;
        const normalized = normalizeRemoteNote(note);
        if (normalized !== null && (entry.win.isDestroyed() || normalized.updatedAt >= entry.note.updatedAt)) {
          entry.note = normalized;
        }
        if (!entry.win.isDestroyed()) pushStateIfChanged(entry);
        return { ok: true, note };
      }
      const error = (result.body && result.body.error) || { code: 'http', message: `请求失败（${result.status}）` };
      return {
        ok: false,
        error,
        ...(result.body && result.body.latest !== undefined ? { latest: result.body.latest } : {}),
      };
    } catch (error) {
      if (DEBUG) writeStderr(`save note failed: ${describeRequestError(error)}`);
      return { ok: false, error: { code: 'bridge', message: '无法连接 DSH，请稍后重试' } };
    }
  }

  async function closeWindowFromRenderer(entry) {
    entry.closing = true;
    entry.closeReported = true;
    if (entry.boundsTimer !== null) {
      clearTimeout(entry.boundsTimer);
      entry.boundsTimer = null;
    }
    if (entry.resizing !== null) stopResize(entry, false);
    if (entry.moving !== null) stopMove(entry, false);
    // Ask the Host to unpin first (with a couple of retries); even if the
    // bridge is temporarily unavailable the window still closes.
    // Don't keep the user staring at a dead window for many seconds when the
    // Host is unreachable: stop waiting after a short grace period.
    await Promise.race([reportClosedWithRetry(entry), sleep(1200)]);
    entry.closedByHost = true;
    if (!entry.win.isDestroyed()) {
      try {
        entry.win.destroy();
      } catch {
        /* already gone */
      }
    }
    return { ok: true };
  }

  function registerIpc() {
    ipcMain.handle('tips:ready', event => {
      const entry = entryForEvent(event);
      if (entry === null) return { ok: false, error: { code: 'gone', message: '该便笺窗口已关闭' } };
      entry.rendererLoaded = true;
      pushStateIfChanged(entry, true);
      scheduleSmoke(entry);
      return { ok: true, state: statePayload(entry) };
    });

    ipcMain.handle('tips:update-window', async (event, patch) => {
      const entry = entryForEvent(event);
      if (entry === null) return { ok: false, error: { code: 'gone', message: '该便笺窗口已关闭' } };
      try {
        return await updateWindowFromRenderer(entry, patch);
      } catch (error) {
        return { ok: false, error: { code: 'internal', message: error && error.message ? error.message : '更新窗口设置失败' } };
      }
    });

    ipcMain.handle('tips:save-note', async (event, payload) => {
      const entry = entryForEvent(event);
      if (entry === null) return { ok: false, error: { code: 'gone', message: '该便笺窗口已关闭' } };
      try {
        return await saveNoteFromRenderer(entry, payload);
      } catch (error) {
        return { ok: false, error: { code: 'internal', message: error && error.message ? error.message : '保存失败' } };
      }
    });

    ipcMain.handle('tips:close-window', async event => {
      const entry = entryForEvent(event);
      if (entry === null) return { ok: true };
      try {
        return await closeWindowFromRenderer(entry);
      } catch {
        return { ok: true };
      }
    });

    ipcMain.handle('tips:open-external', async (_event, rawUrl) => {
      if (typeof rawUrl !== 'string' || rawUrl.length > 2048) {
        return { ok: false, error: { code: 'invalid-url', message: '链接无效' } };
      }
      let url;
      try {
        url = new URL(rawUrl);
      } catch {
        return { ok: false, error: { code: 'invalid-url', message: '链接无效' } };
      }
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        return { ok: false, error: { code: 'invalid-url', message: '只允许打开 http(s) 链接' } };
      }
      try {
        await shell.openExternal(url.href);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: { code: 'open-failed', message: error && error.message ? error.message : '无法打开链接' } };
      }
    });

    ipcMain.on('tips:resize-start', event => {
      const entry = entryForEvent(event);
      if (entry !== null) startResize(entry);
    });
    ipcMain.on('tips:resize-end', event => {
      const entry = entryForEvent(event);
      if (entry !== null) stopResize(entry, true);
    });
    ipcMain.on('tips:move-start', event => {
      const entry = entryForEvent(event);
      if (entry !== null) startMove(entry);
    });
    ipcMain.on('tips:move-end', event => {
      const entry = entryForEvent(event);
      if (entry !== null) stopMove(entry, true);
    });
  }

  // ── smoke mode (only when the Host/test explicitly sets DSH_TIPS_SMOKE=1) ──

  function scheduleSmoke(entry) {
    if (!SMOKE || smokeStarted || quitting) return;
    smokeStarted = true;
    const timer = setTimeout(async () => {
      if (quitting) return;
      try {
        const { runSmoke } = require('./smoke.js');
        const outDir = SMOKE_OUT || path.join(ENV.DSH_TIPS_HOME || app.getPath('temp'), 'dsh-tips-smoke');
        const result = await runSmoke({
          entry,
          request: (method, pathname, body) => request(method, pathname, body, 6000),
          log: writeStderr,
          outDir,
          delayMs: SMOKE_DELAY_MS,
          getWindows: () => windows,
        });
        if (!result || result.ok !== true) quit('smoke-failed', 1);
      } catch (error) {
        writeStderr(`[dsh-tips-smoke] crashed: ${error && error.message ? error.message : error}`);
        quit('smoke-crashed', 1);
      }
    }, 700);
    timer.unref?.();
  }

  // ── app startup ───────────────────────────────────────────────────────────

  app.whenReady().then(
    async () => {
      if (process.platform !== 'darwin') {
        try {
          Menu.setApplicationMenu(null);
        } catch {
          /* ignore */
        }
      }
      registerIpc();

      if (HOST_PID > 0) {
        hostTimer = setInterval(() => {
          if (quitting) return;
          try {
            process.kill(HOST_PID, 0);
          } catch (error) {
            if (error && error.code === 'ESRCH') quit('host-exited');
          }
        }, HOST_POLL_MS);
        hostTimer.unref?.();
      }

      writeStderr(`ready (pid=${process.pid}, poll=${POLL_MS}ms, platform=${process.platform})`);
      await announceReady();
      if (!quitting) void pollLoop();
    },
    error => {
      writeStderr(`app.whenReady failed: ${error && error.message ? error.message : error}`);
      quit('ready-failed', 1);
    },
  );
}
