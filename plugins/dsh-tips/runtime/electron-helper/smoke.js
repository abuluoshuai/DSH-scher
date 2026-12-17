'use strict';

/**
 * dsh-tips Helper — opt-in end-to-end smoke run.
 *
 * Only loaded when the Host/test sets DSH_TIPS_SMOKE=1. It drives the REAL
 * renderer DOM (compact title card → click to expand → switch back → edit →
 * conflict → close) and records what the Host bridge reports after each step.
 * Used by tests/helper-e2e.test.mjs and for manual visual verification.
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

  async function hostWindow(predicate, label = 'host window state') {
    return waitFor(label, async () => {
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

  /** Real mouse click through Chromium's input pipeline (not element.click()). */
  async function clickAt(x, y) {
    try {
      win.show();
      win.focus();
    } catch {
      /* focus is best effort */
    }
    await sleep(160);
    win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
    await sleep(45);
    win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
  }

  async function rectCenter(selector) {
    return exec(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
    })()`);
  }

  function domSummary() {
    return exec(`(() => {
      const stage = document.getElementById('stage');
      const md = document.getElementById('markdown');
      const title = document.getElementById('noteTitle');
      const switchEl = document.getElementById('modeSwitch');
      const rect = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; };
      return {
        mode: stage.dataset.mode,
        editing: stage.dataset.editing,
        title: document.title,
        noteTitle: title.textContent,
        noteTitleColor: getComputedStyle(title).color,
        noteTitleOpacity: getComputedStyle(title).opacity,
        compactVisible: document.getElementById('compactMode').hidden === false,
        viewVisible: document.getElementById('viewMode').hidden === false,
        editVisible: document.getElementById('editMode').hidden === false,
        editHidden: document.getElementById('editMode').hidden === true,
        compactOpenText: document.getElementById('compactOpen').querySelector('.compact-open-text').textContent,
        compactTime: document.getElementById('compactTime').textContent,
        editDisplay: getComputedStyle(document.getElementById('editBtn')).display,
        pinDisplay: getComputedStyle(document.getElementById('pinBtn')).display,
        closeDisplay: getComputedStyle(document.getElementById('closeBtn')).display,
        sliderDisplay: getComputedStyle(document.getElementById('opacitySlider')).display,
        pinPressed: document.getElementById('pinBtn').getAttribute('aria-pressed'),
        switch: {
          tag: switchEl.tagName,
          role: switchEl.getAttribute('role'),
          checked: switchEl.getAttribute('aria-checked'),
          disabled: switchEl.disabled,
          tabIndex: switchEl.tabIndex,
          label: switchEl.getAttribute('aria-label'),
          text: switchEl.textContent.replace(/\\s+/g, ''),
          rect: rect(switchEl),
        },
        titleRect: rect(title),
        compactOpenRect: rect(document.getElementById('compactOpen')),
        markdown: {
          children: md.children.length,
          tables: md.querySelectorAll('table').length,
          codeBlocks: md.querySelectorAll('pre code').length,
          tasks: md.querySelectorAll('li.task').length,
          links: Array.from(md.querySelectorAll('a')).map(a => a.getAttribute('href')),
          images: md.querySelectorAll('img').length,
          scripts: md.querySelectorAll('script').length,
          iframes: md.querySelectorAll('iframe').length,
          literalRawImgText: md.textContent.includes('<img'),
        },
        innerSize: { width: innerWidth, height: innerHeight },
        devicePixelRatio,
      };
    })()`);
  }

  try {
    log(`[dsh-tips-smoke] start (note ${entry.id})`);

    // ── 1. default compact (title-only) render ────────────────────────────
    await waitFor('compact initial view', () =>
      exec(`(() => {
        const stage = document.getElementById('stage');
        return stage.dataset.mode === 'title'
          && document.getElementById('compactMode').hidden === false
          && document.getElementById('viewMode').hidden === true
          && document.getElementById('noteTitle').textContent !== '便笺'
          && document.getElementById('modeSwitch').getAttribute('aria-checked') === 'false';
      })()`),
    );
    await sleep(delayMs);
    const initial = await exec(`(() => {
      const glass = document.getElementById('glass');
      const cs = getComputedStyle(glass);
      const after = getComputedStyle(glass, '::after');
      const before = getComputedStyle(glass, '::before');
      const rootStyle = getComputedStyle(document.documentElement);
      const switchEl = document.getElementById('modeSwitch');
      return {
        title: document.getElementById('noteTitle').textContent,
        color: document.getElementById('stage').dataset.color,
        mode: document.getElementById('stage').dataset.mode,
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
        textColor: getComputedStyle(document.getElementById('noteTitle')).color,
        textOpacity: getComputedStyle(document.getElementById('noteTitle')).opacity,
        compactVisible: document.getElementById('compactMode').hidden === false,
        viewHidden: document.getElementById('viewMode').hidden === true,
        editHidden: document.getElementById('editMode').hidden === true,
        editDisplay: getComputedStyle(document.getElementById('editBtn')).display,
        pinDisplay: getComputedStyle(document.getElementById('pinBtn')).display,
        closeDisplay: getComputedStyle(document.getElementById('closeBtn')).display,
        switchDisabled: switchEl.disabled,
        compactTime: document.getElementById('compactTime').textContent,
        innerSize: { width: innerWidth, height: innerHeight },
        devicePixelRatio,
      };
    })()`);
    result.steps.initial = {
      ...initial,
      ...(await domSummary()),
      cardBackgroundImage: String(initial.cardBackgroundImage || '').slice(0, 600),
      grainBackground: String(initial.grainBackground || '').slice(0, 180),
      rimBackground: String(initial.rimBackground || '').slice(0, 260),
      cardBoxShadow: String(initial.cardBoxShadow || '').slice(0, 400),
      windowBounds: win.getBounds(),
      alwaysOnTop: win.isAlwaysOnTop(),
    };
    await capture('smoke-compact.png');

    // ── 2. pin off → on and opacity 30 → 42 while compact ─────────────────
    await exec(`document.getElementById('pinBtn').click()`);
    const pinOff = await hostWindow(state => state.pinned === false, 'pin off in compact mode');
    await sleep(delayMs);
    result.steps.pin = {
      off: {
        hostPinned: pinOff.pinned,
        alwaysOnTop: win.isAlwaysOnTop(),
        domPressed: await exec(`document.getElementById('pinBtn').getAttribute('aria-pressed')`),
      },
    };
    await exec(`document.getElementById('pinBtn').click()`);
    const pinOn = await hostWindow(state => state.pinned === true, 'pin on in compact mode');
    await sleep(delayMs);
    result.steps.pin.on = {
      hostPinned: pinOn.pinned,
      alwaysOnTop: win.isAlwaysOnTop(),
      domPressed: await exec(`document.getElementById('pinBtn').getAttribute('aria-pressed')`),
    };

    await exec(`(() => {
      const slider = document.getElementById('opacitySlider');
      slider.value = '30';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    const minHost = await hostWindow(state => Math.abs(state.opacity - 0.3) < 0.001, 'opacity 0.30 in compact');
    await sleep(delayMs);
    const minUi = await exec(`(() => ({
      alpha: getComputedStyle(document.documentElement).getPropertyValue('--glass-alpha').trim(),
      textColor: getComputedStyle(document.getElementById('noteTitle')).color,
      textOpacity: getComputedStyle(document.getElementById('noteTitle')).opacity,
      cardBackground: getComputedStyle(document.getElementById('glass')).backgroundColor,
      slider: document.getElementById('opacitySlider').value,
      text: document.getElementById('opacityValue').textContent,
      compactVisible: document.getElementById('compactMode').hidden === false,
      sliderDisplay: getComputedStyle(document.getElementById('opacitySlider')).display,
    }))()`);
    await capture('smoke-compact-30.png');

    await exec(`(() => {
      const slider = document.getElementById('opacitySlider');
      slider.value = '42';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    const midHost = await hostWindow(state => Math.abs(state.opacity - 0.42) < 0.001, 'opacity 0.42 in compact');
    await sleep(delayMs);
    const midUi = await exec(`(() => ({
      alpha: getComputedStyle(document.documentElement).getPropertyValue('--glass-alpha').trim(),
      textColor: getComputedStyle(document.getElementById('noteTitle')).color,
      textOpacity: getComputedStyle(document.getElementById('noteTitle')).opacity,
      cardBackground: getComputedStyle(document.getElementById('glass')).backgroundColor,
      slider: document.getElementById('opacitySlider').value,
      text: document.getElementById('opacityValue').textContent,
    }))()`);
    result.steps.opacity = {
      thirty: { hostOpacity: minHost.opacity, ...minUi },
      fortyTwo: { hostOpacity: midHost.opacity, ...midUi },
    };
    await capture('smoke-compact-42.png');

    // ── 3. click the title area → expands to the full view ────────────────
    const initialDom = await domSummary();
    const titlePoint = initialDom.titleRect;
    await clickAt(titlePoint.x + titlePoint.width / 2, titlePoint.y + titlePoint.height / 2);
    const expandedWindow = await hostWindow(
      state => state.mode === 'full' && state.width === 380 && state.height === 460,
      'click on the compact card to expand to full mode',
    );
    await waitFor('full view rendered', () =>
      exec(`(() => {
        const md = document.getElementById('markdown');
        return document.getElementById('stage').dataset.mode === 'full'
          && document.getElementById('viewMode').hidden === false
          && document.getElementById('compactMode').hidden === true
          && document.getElementById('modeSwitch').getAttribute('aria-checked') === 'true'
          && md.querySelectorAll('table').length > 0
          && md.querySelectorAll('pre code').length > 0;
      })()`),
    );
    await sleep(delayMs);
    result.steps.expand = {
      click: { x: Math.round(titlePoint.x + titlePoint.width / 2), y: Math.round(titlePoint.y + titlePoint.height / 2) },
      hostWindow: expandedWindow,
      dom: await domSummary(),
      windowBounds: win.getBounds(),
      alwaysOnTop: win.isAlwaysOnTop(),
    };
    await capture('smoke-full.png');

    // ── 3b. full-mode title bar also starts the custom drag ────────────────
    // A synthetic pointer gesture checks the renderer gate and drag state; the
    // real OS cursor movement is left to the OS-level smoke (it cannot be
    // simulated through webContents.sendInputEvent because main tracks the
    // physical screen cursor).
    const fullDrag = await exec(`(async () => {
      const titlebar = document.getElementById('titlebar');
      const stage = document.getElementById('stage');
      const r = titlebar.getBoundingClientRect();
      const x = Math.round(r.left + Math.min(r.width / 2, 120));
      const y = Math.round(r.top + r.height / 2);
      titlebar.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 91, pointerType: 'mouse', isPrimary: true,
        button: 0, buttons: 1, clientX: x, clientY: y, screenX: x, screenY: y,
      }));
      window.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, pointerId: 91, pointerType: 'mouse', isPrimary: true, buttons: 1,
        clientX: x + 28, clientY: y + 18, screenX: x + 28, screenY: y + 18,
      }));
      await new Promise(resolve => setTimeout(resolve, 80));
      const dragging = stage.classList.contains('is-dragging');
      const cursor = getComputedStyle(titlebar).cursor;
      window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, pointerId: 91, pointerType: 'mouse', isPrimary: true, button: 0,
        clientX: x + 28, clientY: y + 18, screenX: x + 28, screenY: y + 18,
      }));
      await new Promise(resolve => setTimeout(resolve, 80));
      return { dragging, after: stage.classList.contains('is-dragging'), cursor, mode: stage.dataset.mode };
    })()`);
    await sleep(delayMs);
    result.steps.fullDrag = fullDrag;

    // ── 4. full size 420×500, switch to title, compact size 360×150 ───────
    const fullBefore = win.getBounds();
    win.setBounds({ x: fullBefore.x, y: fullBefore.y, width: 420, height: 500 });
    const fullResized = await hostWindow(
      state => state.mode === 'full' && state.width === 420 && state.height === 500 && state.fullWidth === 420 && state.fullHeight === 500,
      'full-mode resize report',
    );
    await sleep(delayMs);
    result.steps.fullResize = { hostWindow: fullResized, windowBounds: win.getBounds() };

    const switchPoint = (await domSummary()).switch.rect;
    await clickAt(switchPoint.x + switchPoint.width / 2, switchPoint.y + switchPoint.height / 2);
    const titleAgain = await hostWindow(
      state => state.mode === 'title' && state.width === 340 && state.height === 140 && state.titleWidth === 340 && state.titleHeight === 140 && state.fullWidth === 420 && state.fullHeight === 500,
      'switch back to compact restores compact size and keeps full size',
    );
    await waitFor('compact view again', () =>
      exec(`(() => document.getElementById('stage').dataset.mode === 'title'
        && document.getElementById('compactMode').hidden === false
        && document.getElementById('viewMode').hidden === true
        && document.getElementById('modeSwitch').getAttribute('aria-checked') === 'false')()`),
    );
    await sleep(delayMs);
    result.steps.switchToTitle = {
      hostWindow: titleAgain,
      dom: await domSummary(),
      windowBounds: win.getBounds(),
    };

    const compactBefore = win.getBounds();
    win.setBounds({ x: compactBefore.x, y: compactBefore.y, width: 360, height: 150 });
    const compactResized = await hostWindow(
      state => state.mode === 'title' && state.width === 360 && state.height === 150 && state.titleWidth === 360 && state.titleHeight === 150,
      'compact-mode resize report',
    );
    await sleep(delayMs);
    result.steps.compactResize = { hostWindow: compactResized, windowBounds: win.getBounds() };

    const titlePoint2 = (await domSummary()).titleRect;
    await clickAt(titlePoint2.x + titlePoint2.width / 2, titlePoint2.y + titlePoint2.height / 2);
    const expandedAgain = await hostWindow(
      state => state.mode === 'full' && state.width === 420 && state.height === 500 && state.fullWidth === 420 && state.fullHeight === 500 && state.titleWidth === 360 && state.titleHeight === 150,
      'second click expands and restores the remembered full size',
    );
    await waitFor('full view rendered again', () =>
      exec(`(() => document.getElementById('stage').dataset.mode === 'full'
        && document.getElementById('viewMode').hidden === false
        && document.getElementById('markdown').querySelectorAll('table').length > 0)()`),
    );
    await sleep(delayMs);
    result.steps.expandAgain = {
      hostWindow: expandedAgain,
      dom: await domSummary(),
      windowBounds: win.getBounds(),
    };

    // ── 5. desktop edit → Host store; switch disabled while editing ───────
    await exec(`document.getElementById('editBtn').click()`);
    await waitFor('edit mode', () =>
      exec(`(() => {
        return document.getElementById('editMode').hidden === false
          && document.getElementById('viewMode').hidden === true
          && document.getElementById('modeSwitch').disabled === true
          && document.activeElement === document.getElementById('titleInput');
      })()`),
    );
    await sleep(delayMs);
    result.steps.edit = { switchDisabledWhileEditing: true };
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
          && document.getElementById('modeSwitch').disabled === false
          && document.getElementById('noteTitle').textContent === ${JSON.stringify(editedTitle)}
          && md.querySelectorAll('table').length > 0
          && md.querySelectorAll('pre code').length > 0;
      })()`),
    );
    await sleep(delayMs);
    result.steps.edit = {
      ...result.steps.edit,
      host: {
        title: editedHost.title,
        bodyLength: editedHost.body.length,
        updatedAt: editedHost.updatedAt,
        color: editedHost.color,
      },
      view: await domSummary(),
      toast: await exec(`document.getElementById('toast').textContent`),
    };
    await capture('smoke-edited.png');

    // ── 6. external update while editing → conflict banner, draft kept ────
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
    const preserved = await exec(`(() => ({
      title: document.getElementById('titleInput').value,
      body: document.getElementById('bodyInput').value,
      editing: document.getElementById('editMode').hidden === false,
      switchDisabled: document.getElementById('modeSwitch').disabled,
      banner: document.getElementById('banner').textContent,
    }))()`);
    result.steps.conflict = {
      externalTitle,
      externalBodyLength: externalBody.length,
      draftPreserved: preserved.title === editedTitle && preserved.body === editedBody,
      stillEditing: preserved.editing,
      switchDisabledWhileEditing: preserved.switchDisabled,
      banner: preserved.banner,
    };
    await capture('smoke-conflict.png');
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

    // ── 7. switch to the remembered compact size, then close from compact ──
    const switchPoint2 = (await domSummary()).switch.rect;
    await clickAt(switchPoint2.x + switchPoint2.width / 2, switchPoint2.y + switchPoint2.height / 2);
    const titleFinal = await hostWindow(
      state => state.mode === 'title' && state.width === 360 && state.height === 150 && state.titleWidth === 360 && state.titleHeight === 150 && state.fullWidth === 420 && state.fullHeight === 500,
      'switch to title restores the compact size remembered before editing',
    );
    await waitFor('compact view final', () =>
      exec(`(() => document.getElementById('stage').dataset.mode === 'title'
        && document.getElementById('compactMode').hidden === false
        && document.getElementById('modeSwitch').getAttribute('aria-checked') === 'false'
        && document.getElementById('editBtn').offsetParent === null)()`),
    );
    await sleep(delayMs);
    result.steps.switchToTitleAfterEdit = {
      hostWindow: titleFinal,
      dom: await domSummary(),
      windowBounds: win.getBounds(),
    };
    await capture('smoke-compact-final.png');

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
