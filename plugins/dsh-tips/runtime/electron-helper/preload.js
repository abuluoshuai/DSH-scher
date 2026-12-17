'use strict';

/**
 * dsh-tips Helper — preload bridge.
 *
 * Exposes a narrow, validated-ish API to the sandboxed-ish renderer. The bridge
 * token and bridge URL live ONLY in the main process; the renderer can just ask
 * the main process to save edits / report window changes, and the main process
 * attaches the token on the way out.
 */
const { contextBridge, ipcRenderer } = require('electron');

const api = {
  platform: process.platform,

  /** Subscribe to state pushes from main: `{ note, window }`. */
  onState(listener) {
    if (typeof listener !== 'function') return;
    ipcRenderer.on('tips:state', (_event, payload) => {
      try {
        listener(payload);
      } catch (error) {
        // Never let a renderer exception bubble into the IPC event loop.
        console.error('[dsh-tips] state listener failed:', error && error.message ? error.message : error);
      }
    });
  },

  /** Ask for the current state (also used after the page finishes loading). */
  ready() {
    return ipcRenderer.invoke('tips:ready');
  },

  /** Report pin/opacity changes; main validates, applies and forwards to Host. */
  updateWindow(patch) {
    return ipcRenderer.invoke('tips:update-window', patch);
  },

  /** Save title/body edits through main → Host bridge → note store. */
  saveNote(payload) {
    return ipcRenderer.invoke('tips:save-note', payload);
  },

  /** Close this sticky-note window (unpins it; the note itself is NOT deleted). */
  closeWindow() {
    return ipcRenderer.invoke('tips:close-window');
  },

  /** Start/end the custom resize grip (main tracks the cursor while resizing). */
  beginResize() {
    ipcRenderer.send('tips:resize-start');
  },
  endResize() {
    ipcRenderer.send('tips:resize-end');
  },
  /** Start/end a compact-card drag (click without movement expands instead). */
  beginMove() {
    ipcRenderer.send('tips:move-start');
  },
  endMove() {
    ipcRenderer.send('tips:move-end');
  },

  /** Open an http(s) link from note Markdown in the system browser. */
  openExternal(url) {
    return ipcRenderer.invoke('tips:open-external', url);
  },
};

contextBridge.exposeInMainWorld('dshTipsDesktop', Object.freeze(api));
