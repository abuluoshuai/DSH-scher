/* global DshTipsMarkdown, dshTipsDesktop */
/**
 * dsh-tips Helper — sticky-note window renderer.
 *
 * View/edit a single note, toggle pin, adjust the glass opacity, and close the
 * window. All note/window state arrives from the main process (which polls the
 * Host bridge); this page never sees the bridge URL/token and has no network
 * access (CSP connect-src 'none').
 */
(function () {
  'use strict';

  const api = window.dshTipsDesktop;
  const markdownLib = window.DshTipsMarkdown;
  const params = new URLSearchParams(window.location.search);
  const DEMO = params.has('demo');

  const COLORS = ['indigo', 'amber', 'mint', 'pink', 'sky', 'graphite'];
  const OPACITY_MIN = 0.3;
  const OPACITY_MAX = 0.95;
  const OPACITY_DEFAULT = 0.68;

  const byId = id => document.getElementById(id);
  const els = {
    stage: byId('stage'),
    glass: byId('glass'),
    noteTitle: byId('noteTitle'),
    markdown: byId('markdown'),
    emptyState: byId('emptyState'),
    compactMode: byId('compactMode'),
    compactOpen: byId('compactOpen'),
    compactTime: byId('compactTime'),
    viewMode: byId('viewMode'),
    editMode: byId('editMode'),
    titleInput: byId('titleInput'),
    bodyInput: byId('bodyInput'),
    saveBtn: byId('saveBtn'),
    cancelBtn: byId('cancelBtn'),
    pinBtn: byId('pinBtn'),
    editBtn: byId('editBtn'),
    closeBtn: byId('closeBtn'),
    resizeGrip: byId('resizeGrip'),
    modeSwitch: byId('modeSwitch'),
    opacitySlider: byId('opacitySlider'),
    opacityValue: byId('opacityValue'),
    banner: byId('banner'),
    toast: byId('toast'),
  };

  const state = {
    note: null,
    window: { pinned: true, opacity: OPACITY_DEFAULT, mode: 'title' },
    editing: false,
    draft: null, // { title, body, baseUpdatedAt }
    latestRemote: null,
    saving: false,
    closing: false,
    pinPending: false,
    modePending: false,
  };

  let lastRendered = { id: null, updatedAt: NaN, body: '' };
  let opacityDirtyUntil = 0;
  let opacitySaveTimer = null;
  let opacityRevision = 0;
  let toastTimer = null;
  let toastHideTimer = null;

  function errorMessage(error) {
    if (error && typeof error.message === 'string' && error.message !== '') return error.message
    return String(error || '未知错误')
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value))
  }

  function normalizeNote(raw) {
    if (raw === null || typeof raw !== 'object') return null
    if (typeof raw.id !== 'string' || raw.id === '') return null
    return {
      id: raw.id,
      title: typeof raw.title === 'string' ? raw.title : '无标题便笺',
      body: typeof raw.body === 'string' ? raw.body : '',
      color: typeof raw.color === 'string' && COLORS.includes(raw.color) ? raw.color : 'indigo',
      updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
    }
  }

  function normalizeOpacity(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return OPACITY_DEFAULT
    return Math.round(clamp(value, OPACITY_MIN, OPACITY_MAX) * 100) / 100
  }

  function normalizeMode(value) {
    return value === 'full' ? 'full' : 'title'
  }

  function formatCompactTime(value) {
    const stamp = Number(value)
    if (!Number.isFinite(stamp) || stamp < 1_000_000_000_000) return ''
    const date = new Date(stamp)
    const now = new Date()
    const hh = String(date.getHours()).padStart(2, '0')
    const mm = String(date.getMinutes()).padStart(2, '0')
    if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) {
      return `今天 ${hh}:${mm}`
    }
    if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日 ${hh}:${mm}`
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  }

  // ── toast & banner ───────────────────────────────────────────────────────

  function showToast(text) {
    if (!els.toast) return
    els.toast.textContent = text
    els.toast.hidden = false
    window.requestAnimationFrame(() => {
      if (els.toast) els.toast.classList.add('show')
    })
    window.clearTimeout(toastTimer)
    window.clearTimeout(toastHideTimer)
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove('show')
      toastHideTimer = window.setTimeout(() => {
        els.toast.hidden = true
      }, 220)
    }, 1700)
  }

  function hideToast() {
    window.clearTimeout(toastTimer)
    window.clearTimeout(toastHideTimer)
    if (!els.toast) return
    els.toast.classList.remove('show')
    els.toast.hidden = true
  }

  /** Render a banner; buttons are real DOM nodes (never innerHTML with note text). */
  function showBanner(options) {
    const banner = els.banner
    banner.textContent = ''
    banner.dataset.tone = options.tone || 'info'
    const text = document.createElement('span')
    text.className = 'banner-text'
    text.textContent = options.text
    banner.appendChild(text)
    for (const action of options.actions || []) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'banner-btn' + (action.primary ? ' primary' : '')
      button.textContent = action.label
      button.addEventListener('click', () => {
        try {
          action.onClick()
        } catch (error) {
          console.error('[dsh-tips] banner action failed:', error)
        }
      })
      banner.appendChild(button)
    }
    banner.hidden = false
  }

  function hideBanner() {
    els.banner.hidden = true
    els.banner.textContent = ''
  }

  // ── view rendering ───────────────────────────────────────────────────────

  function applyColor(color) {
    els.stage.dataset.color = COLORS.includes(color) ? color : 'indigo'
  }

  function setPinnedUi(pinned) {
    state.window.pinned = Boolean(pinned)
    els.pinBtn.setAttribute('aria-pressed', String(Boolean(pinned)))
    els.pinBtn.setAttribute('aria-label', pinned ? '取消置顶' : '置顶窗口')
    els.pinBtn.title = pinned ? '已置顶（点击取消置顶）' : '置顶（固定在最上层）'
  }

  function setOpacityUi(value) {
    const opacity = normalizeOpacity(value)
    state.window.opacity = opacity
    const percent = Math.round(opacity * 100)
    els.opacitySlider.value = String(percent)
    els.opacityValue.textContent = `${percent}%`
    els.opacitySlider.style.setProperty('--fill', `${((percent - 30) / 65) * 100}%`)
    els.opacitySlider.setAttribute('aria-valuetext', `${percent}%`)
    document.documentElement.style.setProperty('--glass-alpha', String(percent / 100))
  }

  function renderMarkdownIfNeeded(note) {
    const unchanged =
      lastRendered.id === note.id &&
      lastRendered.updatedAt === note.updatedAt &&
      lastRendered.body === note.body
    if (unchanged) return
    lastRendered = { id: note.id, updatedAt: note.updatedAt, body: note.body }
    const empty = note.body.trim() === ''
    if (empty) {
      els.markdown.textContent = ''
      els.markdown.hidden = true
      els.emptyState.hidden = false
      return
    }
    try {
      els.markdown.innerHTML = markdownLib ? markdownLib.renderMarkdown(note.body) : ''
    } catch (error) {
      console.error('[dsh-tips] markdown render failed:', error)
      els.markdown.textContent = note.body
    }
    els.markdown.hidden = false
    els.emptyState.hidden = true
  }

  /** Keep the 标题/全文 sliding switch in sync with mode, editing and pending state. */
  function syncModeSwitch() {
    const full = state.window.mode === 'full'
    els.modeSwitch.setAttribute('aria-checked', String(full))
    els.modeSwitch.disabled = state.editing || state.saving || state.modePending
    let label
    if (state.editing) label = '编辑时不能切换显示模式，请先保存或取消'
    else if (state.modePending) label = '正在切换显示模式…'
    else label = full ? '当前显示全文；点击切换到只显示标题' : '当前只显示标题；点击切换到全文'
    els.modeSwitch.title = label
    els.modeSwitch.setAttribute('aria-label', label)
  }

  function renderView() {
    const note = state.note
    const mode = normalizeMode(state.window.mode)
    els.stage.dataset.mode = mode
    els.stage.dataset.editing = state.editing ? 'true' : 'false'
    els.viewMode.hidden = state.editing || mode !== 'full'
    els.editMode.hidden = !state.editing
    els.compactMode.hidden = state.editing || mode !== 'title'
    syncModeSwitch()
    if (state.editing) {
      els.noteTitle.textContent = '编辑便笺'
      els.editBtn.disabled = true
      return
    }
    els.editBtn.disabled = mode !== 'full'
    if (note === null) {
      els.noteTitle.textContent = '便笺'
      return
    }
    els.noteTitle.textContent = note.title || '无标题便笺'
    document.title = note.title || '便笺'
    els.compactTime.textContent = formatCompactTime(note.updatedAt)
    if (mode === 'full') renderMarkdownIfNeeded(note)
  }

  /**
   * Switch between the compact title card and the full Markdown view. The
   * main process resizes the window and persists `mode` + per-mode sizes.
   */
  async function requestMode(targetMode) {
    if (!api || state.modePending || state.closing) return
    const target = normalizeMode(targetMode)
    if (state.editing) {
      if (target === 'title') showToast('编辑时请先保存或取消')
      return
    }
    if (target === state.window.mode) return
    const previous = state.window.mode
    state.modePending = true
    state.window.mode = target
    hideBanner()
    hideToast()
    renderView()
    let result = null
    try {
      result = await api.updateWindow({ mode: target })
    } catch (error) {
      result = { ok: false, error: { message: errorMessage(error) } }
    }
    state.modePending = false
    if (result && result.ok && result.window) {
      if (typeof result.window.mode === 'string') state.window.mode = normalizeMode(result.window.mode)
      applyRemoteWindow(result.window)
      renderView()
    } else {
      state.window.mode = previous
      renderView()
      const message = result && result.error && result.error.message ? result.error.message : '请稍后重试'
      showBanner({ tone: 'error', text: `切换显示模式失败：${message}` })
    }
  }

  // ── state from main ──────────────────────────────────────────────────────

  function showConflictBanner() {
    const remote = state.latestRemote
    if (remote === null) return
    hideToast()
    showBanner({
      tone: 'warning',
      text: '便笺已在 DSH 中更新。',
      actions: [
        {
          label: '载入最新',
          primary: true,
          onClick: () => loadLatestIntoDraft(),
        },
        {
          label: '仍然保存',
          onClick: () => {
            if (state.latestRemote === null || state.draft === null) return
            state.draft.baseUpdatedAt = state.latestRemote.updatedAt
            state.latestRemote = null
            hideBanner()
            void saveDraft()
          },
        },
      ],
    })
  }

  function loadLatestIntoDraft() {
    const remote = state.latestRemote
    if (remote === null || state.draft === null) return
    state.draft.title = remote.title
    state.draft.body = remote.body
    state.draft.baseUpdatedAt = remote.updatedAt
    state.note = remote
    state.latestRemote = null
    els.titleInput.value = remote.title
    els.bodyInput.value = remote.body
    hideBanner()
    showToast('已载入最新内容')
    els.bodyInput.focus()
  }

  function applyNote(raw) {
    const note = normalizeNote(raw)
    if (note === null) return
    state.note = note
    applyColor(note.color)
    if (state.editing) {
      // Never overwrite what the user is typing. Remember the remote version so
      // saving can be guarded by baseUpdatedAt and conflicts are explicit.
      if (state.draft !== null && note.updatedAt !== state.draft.baseUpdatedAt) {
        if (state.latestRemote === null || state.latestRemote.updatedAt !== note.updatedAt) {
          state.latestRemote = note
          if (!state.saving) showConflictBanner()
        }
      }
      renderView()
      return
    }
    renderView()
  }

  function applyRemoteWindow(raw) {
    if (raw === null || typeof raw !== 'object') return
    if (typeof raw.pinned === 'boolean' && !state.pinPending) setPinnedUi(raw.pinned)
    if (typeof raw.opacity === 'number' && Number.isFinite(raw.opacity) && Date.now() >= opacityDirtyUntil) {
      setOpacityUi(raw.opacity)
    }
    if (typeof raw.mode === 'string' && !state.modePending && !state.editing) {
      const mode = normalizeMode(raw.mode)
      if (mode !== state.window.mode) {
        state.window.mode = mode
        renderView()
      }
    }
  }

  function applyState(payload) {
    if (payload === null || typeof payload !== 'object') return
    if (payload.note !== undefined && payload.note !== null) applyNote(payload.note)
    if (payload.window !== undefined && payload.window !== null) applyRemoteWindow(payload.window)
  }

  async function refreshFromHost() {
    if (!api) return
    try {
      const response = await api.ready()
      if (response && response.ok && response.state) {
        state.editing = false
        state.draft = null
        state.latestRemote = null
        hideBanner()
        applyState(response.state)
      }
    } catch (error) {
      console.error('[dsh-tips] refresh failed:', error)
    }
  }

  // ── editing ──────────────────────────────────────────────────────────────

  function beginEdit() {
    if (!api || state.editing || state.note === null || state.saving || state.modePending) return
    if (state.window.mode !== 'full') return
    state.editing = true
    state.draft = {
      title: state.note.title,
      body: state.note.body,
      baseUpdatedAt: state.note.updatedAt,
    }
    state.latestRemote = null
    els.titleInput.value = state.draft.title
    els.bodyInput.value = state.draft.body
    hideBanner()
    hideToast()
    renderView()
    window.requestAnimationFrame(() => {
      els.titleInput.focus()
      const end = els.titleInput.value.length
      try {
        els.titleInput.setSelectionRange(end, end)
      } catch {
        /* ignore */
      }
    })
  }

  function cancelEdit() {
    if (state.saving) return
    state.editing = false
    state.draft = null
    state.latestRemote = null
    hideBanner()
    renderView()
  }

  async function saveDraft() {
    if (!api || state.saving || !state.editing || state.draft === null) return
    if (state.latestRemote !== null) {
      // Unresolved remote change: require an explicit choice from the banner.
      showConflictBanner()
      return
    }
    const title = els.titleInput.value
    const body = els.bodyInput.value
    state.draft.title = title
    state.draft.body = body
    if (state.note !== null && title === state.note.title && body === state.note.body) {
      cancelEdit()
      return
    }
    state.saving = true
    syncModeSwitch()
    els.saveBtn.disabled = true
    els.cancelBtn.disabled = true
    els.saveBtn.textContent = '保存中…'
    try {
      const result = await api.saveNote({ title, body, baseUpdatedAt: state.draft.baseUpdatedAt })
      if (result && result.ok && result.note) {
        state.saving = false
        state.editing = false
        state.draft = null
        state.latestRemote = null
        hideBanner()
        applyNote(result.note)
        showToast('已保存')
        return
      }
      state.saving = false
      if (result && result.error && result.error.code === 'conflict') {
        if (result.latest) {
          state.latestRemote = normalizeNote(result.latest)
          if (state.latestRemote !== null) state.note = state.latestRemote
          showConflictBanner()
        } else {
          showBanner({
            tone: 'warning',
            text: '便笺已在别处更新，请重新载入后再编辑。',
            actions: [{ label: '重新载入', primary: true, onClick: () => void refreshFromHost() }],
          })
        }
      } else {
        const message = result && result.error && result.error.message ? result.error.message : '请稍后重试'
        showBanner({
          tone: 'error',
          text: `保存失败：${message}`,
          actions: [{ label: '重试', primary: true, onClick: () => { hideBanner(); void saveDraft() } }],
        })
      }
    } catch (error) {
      state.saving = false
      showBanner({
        tone: 'error',
        text: `保存失败：${errorMessage(error)}`,
        actions: [{ label: '重试', primary: true, onClick: () => { hideBanner(); void saveDraft() } }],
      })
    } finally {
      state.saving = false
      els.saveBtn.disabled = false
      els.cancelBtn.disabled = false
      els.saveBtn.textContent = '保存'
      syncModeSwitch()
    }
  }

  // ── pin & opacity ────────────────────────────────────────────────────────

  async function togglePin() {
    if (!api || state.editing || state.pinPending) return
    const previous = state.window.pinned
    const next = !previous
    state.pinPending = true
    setPinnedUi(next)
    try {
      const result = await api.updateWindow({ pinned: next })
      if (result && result.ok && result.window) {
        if (typeof result.window.pinned === 'boolean') setPinnedUi(result.window.pinned)
      } else {
        setPinnedUi(previous)
        const message = result && result.error && result.error.message ? result.error.message : '请稍后重试'
        showBanner({ tone: 'error', text: `置顶设置失败：${message}` })
      }
    } catch (error) {
      setPinnedUi(previous)
      showBanner({ tone: 'error', text: `置顶设置失败：${errorMessage(error)}` })
    } finally {
      state.pinPending = false
    }
  }

  function markOpacityDirty(ms) {
    opacityDirtyUntil = Math.max(opacityDirtyUntil, Date.now() + ms)
  }

  function onOpacityInput() {
    const percent = Number(els.opacitySlider.value)
    if (!Number.isFinite(percent)) return
    opacityRevision += 1;
    setOpacityUi(percent / 100)
    markOpacityDirty(1000)
    window.clearTimeout(opacitySaveTimer)
    opacitySaveTimer = window.setTimeout(() => {
      opacitySaveTimer = null
      void commitOpacity()
    }, 200)
  }

  function onOpacityChange() {
    window.clearTimeout(opacitySaveTimer)
    opacitySaveTimer = null
    void commitOpacity()
  }

  async function commitOpacity() {
    if (!api || state.closing) return
    const opacity = state.window.opacity
    const revision = opacityRevision
    markOpacityDirty(1200)
    try {
      const result = await api.updateWindow({ opacity })
      if (revision !== opacityRevision) return // a newer slider value is already on its way
      if (result && result.ok && result.window) {
        if (typeof result.window.opacity === 'number') {
          setOpacityUi(result.window.opacity)
        }
      } else {
        const message = result && result.error && result.error.message ? result.error.message : '请稍后重试'
        showBanner({ tone: 'error', text: `透明度保存失败：${message}` })
      }
    } catch (error) {
      if (revision === opacityRevision) showBanner({ tone: 'error', text: `透明度保存失败：${errorMessage(error)}` })
    }
  }

  // ── closing ──────────────────────────────────────────────────────────────

  async function doClose() {
    if (!api || state.closing) return
    state.closing = true
    els.closeBtn.disabled = true
    try {
      await api.closeWindow()
    } catch (error) {
      console.error('[dsh-tips] close failed:', error)
    }
  }

  function requestClose() {
    if (state.closing) return
    if (state.editing && state.draft !== null) {
      const dirty =
        state.note === null ||
        els.titleInput.value !== state.note.title ||
        els.bodyInput.value !== state.note.body
      if (dirty) {
        showBanner({
          tone: 'warning',
          text: '正在编辑，未保存的修改会丢失。',
          actions: [
            { label: '继续编辑', primary: true, onClick: () => hideBanner() },
            { label: '丢弃并关闭', onClick: () => { hideBanner(); void doClose() } },
          ],
        })
        return
      }
      state.editing = false
      state.draft = null
      state.latestRemote = null
      hideBanner()
    }
    void doClose()
  }

  // ── events ───────────────────────────────────────────────────────────────

  function onMarkdownClick(event) {
    const target = event.target
    const anchor = target && typeof target.closest === 'function' ? target.closest('a') : null
    if (!anchor) return
    event.preventDefault()
    const href = anchor.getAttribute('href') || ''
    if (api && /^https?:\/\//i.test(href)) {
      void api.openExternal(href).catch(() => {})
    }
  }

  function onKeydown(event) {
    if (event.key === 'Escape' && state.editing && !state.saving) {
      event.preventDefault()
      cancelEdit()
      return
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && state.editing) {
      event.preventDefault()
      void saveDraft()
      return
    }
    if (event.key === 'Enter' && event.target === els.titleInput) {
      event.preventDefault()
      els.bodyInput.focus()
    }
  }

  function beginGripResize(event) {
    if (!api || state.closing || typeof api.beginResize !== 'function') return
    if (event.button !== undefined && event.button !== 0) return
    event.preventDefault()
    const pointerId = event.pointerId
    try {
      els.resizeGrip.setPointerCapture(pointerId)
    } catch {
      /* capture is best-effort */
    }
    let ended = false
    const end = () => {
      if (ended) return
      ended = true
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
      try {
        if (typeof els.resizeGrip.hasPointerCapture === 'function' && els.resizeGrip.hasPointerCapture(pointerId)) {
          els.resizeGrip.releasePointerCapture(pointerId)
        }
      } catch {
        /* ignore */
      }
      api.endResize()
    }
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
    window.addEventListener('blur', end)
    api.beginResize()
  }

  // ── title-bar drag in BOTH modes (compact card: click expands, a drag moves;
  //    full mode: drag the title bar). Movement is tracked in main so it also
  //    works with the compact card's click-to-expand gesture. ──

  const INTERACTIVE_SELECTOR = 'button, input, textarea, select, a, label, [role="switch"], .resize-grip, .banner'

  let cardGesture = null
  const TITLEBAR_SELECTOR = '.titlebar'

  function isTitlebarTarget(target) {
    return target !== null && target !== undefined
      && typeof target.closest === 'function'
      && target.closest(TITLEBAR_SELECTOR) !== null
  }

  function beginCardPointer(event) {
    if (state.editing || state.modePending || state.closing) return
    if (event.button !== undefined && event.button !== 0) return
    const target = event.target
    if (target && typeof target.closest === 'function' && target.closest(INTERACTIVE_SELECTOR)) return
    // Compact: the whole non-interactive card is a drag/expand surface.
    // Full: only the title bar is a drag surface (body text stays selectable).
    if (state.window.mode !== 'title' && !isTitlebarTarget(target)) return
    if (cardGesture !== null) return
    cardGesture = {
      pointerId: event.pointerId,
      startX: event.screenX,
      startY: event.screenY,
      dragging: false,
    }
    try {
      els.glass.setPointerCapture(event.pointerId)
    } catch {
      /* capture is best-effort */
    }
    window.addEventListener('pointermove', onCardPointerMove, true)
    window.addEventListener('pointerup', onCardPointerUp, true)
    window.addEventListener('pointercancel', onCardPointerCancel, true)
    window.addEventListener('blur', onCardPointerCancel)
  }

  function onCardPointerMove(event) {
    const gesture = cardGesture
    if (gesture === null || event.pointerId !== gesture.pointerId || gesture.dragging) return
    const dx = event.screenX - gesture.startX
    const dy = event.screenY - gesture.startY
    if (Math.hypot(dx, dy) > 5) {
      gesture.dragging = true
      els.stage.classList.add('is-dragging')
      try {
        if (api && typeof api.beginMove === 'function') api.beginMove()
      } catch {
        /* ignore */
      }
    }
  }

  function finishCardPointer(event, cancelled) {
    const gesture = cardGesture
    if (gesture === null) return
    if (event && event.pointerId !== undefined && event.pointerId !== gesture.pointerId) return
    cardGesture = null
    window.removeEventListener('pointermove', onCardPointerMove, true)
    window.removeEventListener('pointerup', onCardPointerUp, true)
    window.removeEventListener('pointercancel', onCardPointerCancel, true)
    window.removeEventListener('blur', onCardPointerCancel)
    els.stage.classList.remove('is-dragging')
    try {
      if (typeof els.glass.hasPointerCapture === 'function' && els.glass.hasPointerCapture(gesture.pointerId)) {
        els.glass.releasePointerCapture(gesture.pointerId)
      }
    } catch {
      /* ignore */
    }
    if (gesture.dragging) {
      try {
        if (api && typeof api.endMove === 'function') api.endMove()
      } catch {
        /* ignore */
      }
      return
    }
    if (!cancelled && state.window.mode === 'title') void requestMode('full')
  }

  function onCardPointerUp(event) {
    finishCardPointer(event, false)
  }

  function onCardPointerCancel(event) {
    finishCardPointer(event, true)
  }

  function bindEvents() {
    els.pinBtn.addEventListener('click', () => void togglePin())
    els.editBtn.addEventListener('click', beginEdit)
    els.closeBtn.addEventListener('click', requestClose)
    els.cancelBtn.addEventListener('click', cancelEdit)
    els.saveBtn.addEventListener('click', () => void saveDraft())
    els.modeSwitch.addEventListener('click', () => {
      void requestMode(state.window.mode === 'full' ? 'title' : 'full')
    })
    els.compactOpen.addEventListener('click', () => void requestMode('full'))
    els.opacitySlider.addEventListener('input', onOpacityInput)
    els.opacitySlider.addEventListener('change', onOpacityChange)
    els.markdown.addEventListener('click', onMarkdownClick)
    els.resizeGrip.addEventListener('pointerdown', beginGripResize)
    els.glass.addEventListener('pointerdown', beginCardPointer)
    document.addEventListener('keydown', onKeydown)
  }

  // ── demo mode (design preview only; never used by the Helper) ───────────

  function bootstrapDemo() {
    const color = params.get('color')
    const opacity = Number(params.get('opacity'))
    const demoBody = [
      '把想法钉在桌面上，**抬眼就能看到**。',
      '',
      '## 今天要做的',
      '- [x] 整理本周的读书笔记',
      '- [ ] 给设计稿补上磨砂玻璃质感',
      '- [ ] 18:30 去取快递',
      '',
      '## 小表格',
      '| 项目 | 状态 | 备注 |',
      '|:---|:---:|---|',
      '| 桌面便笺 | 进行中 | 半透明磨砂玻璃 |',
      '| 透明度 | 30%–95% | 文字始终清晰 |',
      '',
      '> 慢一点，也是在前进。',
      '',
      '```js',
      "const note = { title: '周五 · 桌面便笺' }",
      '```',
      '',
      '更多见 [DeepSeek Harness](https://github.com/deepseek-ai)。',
    ].join('\n')
    setPinnedUi(true)
    setOpacityUi(Number.isFinite(opacity) && params.get('opacity') !== null ? opacity : OPACITY_DEFAULT)
    applyState({
      note: {
        id: 'demo-note',
        title: '周五 · 桌面便笺',
        body: demoBody,
        color: color || 'indigo',
        updatedAt: Date.now(),
      },
      window: {
        pinned: true,
        opacity: state.window.opacity,
        mode: normalizeMode(params.get('mode') || 'full'),
      },
    })
  }

  // ── boot ─────────────────────────────────────────────────────────────────

  function boot() {
    bindEvents()
    renderView()
    if (api && typeof api.onState === 'function') {
      api.onState(applyState)
      Promise.resolve(api.ready())
        .then(response => {
          if (response && response.ok && response.state) applyState(response.state)
          else if (response && response.error) {
            showBanner({ tone: 'error', text: `无法读取便笺：${response.error.message || response.error}` })
          }
        })
        .catch(error => {
          showBanner({ tone: 'error', text: `无法读取便笺：${errorMessage(error)}` })
        })
    } else if (DEMO) {
      bootstrapDemo()
    } else {
      showBanner({ tone: 'error', text: '桌面桥接不可用：请关闭此窗口后重新从 DSH 钉到桌面。' })
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
  else boot()
})();
