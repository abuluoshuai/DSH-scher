'use strict';

/**
 * dsh-tips Helper — opt-in end-to-end smoke run.
 *
 * Only loaded when the Host/test sets DSH_TIPS_SMOKE=1. It drives the REAL
 * renderer DOM (click pin, move the opacity slider, edit + save, load an
 * external update to exercise the conflict banner, close) and records what the
 * Host bridge reports after each step. Used by tests/helper-e2e.test.mjs and
 * for manual visual verification (page screenshots via capturePage).
 *
 * This module never runs in normal use and never writes to the Host's data
 * files; it only talks to the same loopback bridge the Helper normally uses.
 */

const fs = require('node:fs');
const path = require('node:path');

async function runSmoke(ctx) {
  const { entry, request, log, outDir, delayMs = 400, getWindows } = ctx;
  const result = {
    ok: false,
    startedAt: new Date().toISOString(),
    noteId: entry.id,
    steps: {},
    screenshots: [],
    errors: [],
  };
  fs.mkdirSync(outDir, { recursive: true });
  const win = entry.win;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const exec = code => win.webContents.executeJavaScript(code, true);

  async function waitFor(label, check, timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    let lastError = null;
    while (Date.now() < deadline) {
      try {
        const value = await check();
        if (value) return value;
      } catch (error) {
        lastError = error;
      }
      await sleep(120);
    }
    throw new Error(`timeout waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
  }

  async function bootstrap() {
    const res = await request('GET', '/bootstrap');
    if (!res.body || !res.body.ok) throw new Error(`bootstrap failed (HTTP ${res.status})`);
    return res.body.value;
  }

  async function hostWindow(predicate) {
    return waitFor('host window state', async () => {
      const snapshot = await bootstrap();
      const state = snapshot.windows ? snapshot.windows[entry.id] : null;
      return state && predicate(state) ? state : null;
    });
  }

  async function capture(name) {
    try {
      const image = await win.webContents.capturePage();
      const file = path.join(outDir, name);
      fs.writeFileSync(file, image.toPNG());
      result.screenshots.push(file);
      return file;
    } catch (error) {
      log(`[dsh-tips-smoke] screenshot ${name} failed: ${error && error.message ? error.message : error}`);
      return null;
    }
  }

  try {
    log(`[dsh-tips-smoke] start (note ${entry.id})`);

    // ── 1. initial render + computed glass styles ─────────────────────────
    await waitFor('initial view', () =>
      exec(`(() => {
        const md = document.getElementById('markdown');
        return document.getElementById('stage').dataset.mode === 'view'
          && document.getElementById('noteTitle').textContent !== '便笺'
          && (md.children.length > 0 || document.getElementById('emptyState').hidden === false);
      })()`),
    );
    await sleep(delayMs);
    const initial = await exec(`(() => {
      const glass = document.getElementById('glass');
      const cs = getComputedStyle(glass);
      const after = getComputedStyle(glass, '::after');
      const before = getComputedStyle(glass, '::before');
      const md = document.getElementById('markdown');
      const mdStyle = getComputedStyle(md);
      const rootStyle = getComputedStyle(document.documentElement);
      return {
        title: document.getElementById('noteTitle').textContent,
        color: document.getElementById('stage').dataset.color,
        pinPressed: document.getElementById('pinBtn').getAttribute('aria-pressed'),
        opacityText: document.getElementById('opacityValue').textContent,
        opacitySlider: document.getElementById('opacitySlider').value,
        alpha: rootStyle.getPropertyValue('--glass-alpha').trim(),
        bodyBackground: getComputedStyle(document.body).backgroundColor,
        htmlBackground: getComputedStyle(document.documentElement).backgroundColor,
        cardBackgroundColor: cs.backgroundColor,
        cardBackgroundImage: cs.backgroundImage,
        cardBackdropFilter: cs.backdropFilter || cs.webkitBackdropFilter || null,
        cardBorderRadius: cs.borderRadius,
        cardBoxShadow: cs.boxShadow,
        grainBackground: after.backgroundImage,
        grainOpacity: after.opacity,
        grainBlend: after.mixBlendMode,
        rimBackground: before.backgroundImage,
        textColor: mdStyle.color,
        textOpacity: mdStyle.opacity,
        markdown: {
          tables: md.querySelectorAll('table').length,
          codeBlocks: md.querySelectorAll('pre code').length,
          tasks: md.querySelectorAll('li.task').length,
          links: Array.from(md.querySelectorAll('a')).map(a => a.getAttribute('href')),
          images: md.querySelectorAll('img').length,
          scripts: md.querySelectorAll('script').length,
          iframes: md.querySelectorAll('iframe').length,
          literalRawImgText: md.textContent.includes('<img'),
          textPreview: md.textContent.slice(0, 100),
        },
        innerSize: { width: innerWidth, height: innerHeight },
        devicePixelRatio,
      };
    })()`);
    result.steps.initial = {
      ...initial,
      cardBackgroundImage: String(initial.cardBackgroundImage || '').slice(0, 600),
      grainBackground: String(initial.grainBackground || '').slice(0, 180),
      rimBackground: String(initial.rimBackground || '').slice(0, 260),
      cardBoxShadow: String(initial.cardBoxShadow || '').slice(0, 400),
      windowBounds: win.getBounds(),
      alwaysOnTop: win.isAlwaysOnTop(),
    };
    await capture('smoke-initial.png');

    // ── 2. pin off → on, persisted through the Host ──────────────────────
    await exec(`document.getElementById('pinBtn').click()`);
    const pinOff = await hostWindow(state => state.pinned === false);
    await sleep(delayMs);
    result.steps.pin = {
      off: {
        hostPinned: pinOff.pinned,
        alwaysOnTop: win.isAlwaysOnTop(),
        domPressed: await exec(`document.getElementById('pinBtn').getAttribute('aria-pressed')`),
      },
    };
    await exec(`document.getElementById('pinBtn').click()`);
    const pinOn = await hostWindow(state => state.pinned === true);
    await sleep(delayMs);
    result.steps.pin.on = {
      hostPinned: pinOn.pinned,
      alwaysOnTop: win.isAlwaysOnTop(),
      domPressed: await exec(`document.getElementById('pinBtn').getAttribute('aria-pressed')`),
    };

    // ── 3. opacity 30% (CSS only) then 42% (persisted) ────────────────────
    await exec(`(() => {
      const slider = document.getElementById('opacitySlider');
      slider.value = '30';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    const minHost = await hostWindow(state => Math.abs(state.opacity - 0.3) < 0.001);
    await sleep(delayMs);
    const minUi = await exec(`(() => ({
      alpha: getComputedStyle(document.documentElement).getPropertyValue('--glass-alpha').trim(),
      textColor: getComputedStyle(document.getElementById('markdown')).color,
      textOpacity: getComputedStyle(document.getElementById('markdown')).opacity,
      cardBackground: getComputedStyle(document.getElementById('glass')).backgroundColor,
      slider: document.getElementById('opacitySlider').value,
      text: document.getElementById('opacityValue').textContent,
    }))()`);
    await capture('smoke-opacity-30.png');

    await exec(`(() => {
      const slider = document.getElementById('opacitySlider');
      slider.value = '42';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    const midHost = await hostWindow(state => Math.abs(state.opacity - 0.42) < 0.001);
    await sleep(delayMs);
    const midUi = await exec(`(() => ({
      alpha: getComputedStyle(document.documentElement).getPropertyValue('--glass-alpha').trim(),
      textColor: getComputedStyle(document.getElementById('markdown')).color,
      textOpacity: getComputedStyle(document.getElementById('markdown')).opacity,
      cardBackground: getComputedStyle(document.getElementById('glass')).backgroundColor,
      slider: document.getElementById('opacitySlider').value,
      text: document.getElementById('opacityValue').textContent,
    }))()`);
    result.steps.opacity = {
      thirty: { hostOpacity: minHost.opacity, ...minUi },
      fortyTwo: { hostOpacity: midHost.opacity, ...midUi },
    };
    await capture('smoke-opacity-42.png');

    // ── 4. desktop edit → Host store ──────────────────────────────────────
    await exec(`document.getElementById('editBtn').click()`);
    await waitFor('edit mode', () =>
      exec(`(() => {
        return document.getElementById('editMode').hidden === false
          && document.getElementById('viewMode').hidden === true
          && document.activeElement === document.getElementById('titleInput');
      })()`),
    );
    await sleep(delayMs);
    await capture('smoke-editing.png');
    const editedTitle = '桌面编辑 · 来自窗口';
    const editedBody = [
      '## 桌面窗口也能编辑',
      '',
      '这段内容由**桌面窗口**保存，经 Helper → Host bridge → `store.update` 写入。',
      '',
      '- 保留 Markdown 渲染',
      '- 保留原子写与备份语义',
      '- [x] 编辑后回到阅读态',
      '',
      '| 步骤 | 结果 |',
      '|:---|:---:|',
      '| 保存 | 成功 |',
      '',
      '> 桌面编辑成功。',
      '',
      '```json',
      '{"from":"desktop-window"}',
      '```',
    ].join('\n');
    await exec(`(() => {
      const title = document.getElementById('titleInput');
      title.value = ${JSON.stringify(editedTitle)};
      title.dispatchEvent(new Event('input', { bubbles: true }));
      const body = document.getElementById('bodyInput');
      body.value = ${JSON.stringify(editedBody)};
      body.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('saveBtn').click();
    })()`);
    const editedHost = await waitFor(
      'edit saved to host',
      async () => {
        const snapshot = await bootstrap();
        const note = snapshot.notes.find(item => item.id === entry.id);
        return note && note.title === editedTitle && note.body === editedBody ? note : null;
      },
      12000,
    );
    await waitFor('view restored after save', () =>
      exec(`(() => {
        const md = document.getElementById('markdown');
        return document.getElementById('editMode').hidden === true
          && document.getElementById('viewMode').hidden === false
          && document.getElementById('noteTitle').textContent === ${JSON.stringify(editedTitle)}
          && md.querySelectorAll('table').length > 0
          && md.querySelectorAll('pre code').length > 0;
      })()`),
    );
    await sleep(delayMs);
    const editedView = await exec(`(() => {
      const md = document.getElementById('markdown');
      return {
        title: document.getElementById('noteTitle').textContent,
        tables: md.querySelectorAll('table').length,
        codeBlocks: md.querySelectorAll('pre code').length,
        strong: md.querySelectorAll('strong').length,
        toast: document.getElementById('toast').textContent,
      };
    })()`);
    result.steps.edit = {
      host: {
        title: editedHost.title,
        bodyLength: editedHost.body.length,
        updatedAt: editedHost.updatedAt,
        color: editedHost.color,
      },
      view: editedView,
    };
    await capture('smoke-edited.png');

    // ── 5. external update while editing → conflict banner, draft kept ────
    await exec(`document.getElementById('editBtn').click()`);
    await waitFor('edit mode again', () => exec(`document.getElementById('editMode').hidden === false`));
    const externalTitle = 'DSH 主界面更新';
    const externalBody = '### 来自 DSH 的更新\n\n- 桌面编辑态不会被粗暴覆盖\n- 保存前会提示冲突';
    const externalResult = await request('POST', '/note', {
      id: entry.id,
      title: externalTitle,
      body: externalBody,
      baseUpdatedAt: editedHost.updatedAt,
    });
    if (!externalResult.body || !externalResult.body.ok) throw new Error('external note update failed');
    await waitFor('conflict banner', () =>
      exec(`(() => {
        const banner = document.getElementById('banner');
        return banner.hidden === false && banner.textContent.includes('已在 DSH 中更新');
      })()`),
      12000,
    );
    await sleep(delayMs);
    await capture('smoke-conflict.png');
    const preserved = await exec(`(() => ({
      title: document.getElementById('titleInput').value,
      body: document.getElementById('bodyInput').value,
      editing: document.getElementById('editMode').hidden === false,
      banner: document.getElementById('banner').textContent,
    }))()`);
    result.steps.conflict = {
      externalTitle,
      externalBodyLength: externalBody.length,
      draftPreserved: preserved.title === editedTitle && preserved.body === editedBody,
      stillEditing: preserved.editing,
      banner: preserved.banner,
    };
    // Clicking the explicit "仍然保存" action would overwrite; here we choose
    // "载入最新" (primary) and then cancel back to the view.
    await exec(`document.querySelector('#banner .banner-btn.primary').click()`);
    await waitFor('latest loaded into draft', () =>
      exec(`document.getElementById('titleInput').value === ${JSON.stringify(externalTitle)} && document.getElementById('bodyInput').value === ${JSON.stringify(externalBody)}`),
    );
    await exec(`document.getElementById('cancelBtn').click()`);
    await waitFor('view shows external update', () =>
      exec(`(() => {
        const md = document.getElementById('markdown');
        return document.getElementById('editMode').hidden === true
          && document.getElementById('noteTitle').textContent === ${JSON.stringify(externalTitle)}
          && md.textContent.includes('桌面编辑态不会被粗暴覆盖');
      })()`),
    );
    await sleep(delayMs);
    result.steps.conflict.viewTitle = await exec(`document.getElementById('noteTitle').textContent`);
    await capture('smoke-external-update.png');

    // ── 6. close button → unpin only, note stays in the store ─────────────
    const beforeClose = await bootstrap();
    result.steps.close = {
      noteVisibleBeforeClose: beforeClose.notes.some(note => note.id === entry.id),
    };
    await exec(`document.getElementById('closeBtn').click()`);
    const afterClose = await waitFor('close persisted to host', async () => {
      const snapshot = await bootstrap();
      return Array.isArray(snapshot.open) && !snapshot.open.includes(entry.id) ? snapshot : null;
    });
    await waitFor('window destroyed', () => win.isDestroyed() || getWindows().size === 0, 10000);
    result.steps.close.openAfter = afterClose.open;
    result.steps.close.windowDestroyed = win.isDestroyed() || getWindows().size === 0;

    result.ok = true;
    result.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(outDir, 'smoke-result.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    log('[dsh-tips-smoke] ok');
    return result;
  } catch (error) {
    result.ok = false;
    result.error = error && error.message ? error.message : String(error);
    result.errors.push(result.error);
    result.finishedAt = new Date().toISOString();
    try {
      await capture('smoke-error.png');
    } catch {
      /* ignore */
    }
    try {
      fs.writeFileSync(path.join(outDir, 'smoke-result.json'), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    } catch {
      /* ignore */
    }
    log(`[dsh-tips-smoke] failed: ${result.error}`);
    return result;
  }
}

module.exports = { runSmoke };
