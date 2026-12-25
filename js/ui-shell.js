/**
 * LiveSeal — Chunk 6: App Shell, Header, 4-Tab Router, Toast, Settings,
 *                     Isolated 5-Status Guide & Universal Dialogs
 * Target path in repository: liveseal/js/ui-shell.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Manages persistent header (brand, Online/Offline pill, Settings button),
 *   4-tab bottom navigation, view router with history stack, recording lock guard,
 *   top non-overlapping toast queue, stacked modal sheets (always resetting
 *   scrollTop = 0 on open), Settings panel, isolated 5-status Guide with sample
 *   preview, universal confirm/alert/prompt dialogs, and safe clipboard helper.
 * - Never resets live camera, video playback, or form inputs on language switch
 *   (uses non-destructive LiveSealI18n.applyDOM in-place).
 * - Strictly enforces recording lock: Settings & Guide cannot open while camera
 *   recording is active; only essential confirmation dialogs are permitted.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealShell = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS & VIEW / SHEET CONTRACTS
   * ========================================================================= */

  var VIEWS = Object.freeze(['home', 'result', 'request', 'folders', 'folder-detail', 'check']);
  var PRIMARY_TABS = Object.freeze(['home', 'request', 'folders', 'check']);
  var SHEETS = Object.freeze([
    'settings',
    'guide',
    'share',
    'report',
    'zoom',
    'compare',
    'pin-gate',
    'folder-picker',
    'dialog'
  ]);
  var SAMPLE_STATUSES = Object.freeze(['live', 'incomplete', 'offline', 'changed', 'decided']);

  var THEME_COLORS = Object.freeze({
    light: '#F6F7F9',
    dark: '#0E1116'
  });

  var VIEW_VOICE_DEFAULTS = Object.freeze({
    home: 'home_welcome',
    request: 'request_create_guide',
    folders: 'folder_list_guide',
    check: 'tool_check_copy_guide'
  });

  var MAX_VISIBLE_TOASTS = 2;
  var DEFAULT_TOAST_MS = 2800;
  var ERROR_TOAST_MS = 3800;

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _currentView = 'home';
  var _currentViewParams = null;
  var _activeNavTab = 'home';
  var _history = [];
  var _sheetStack = [];      /* Array of { name, dismissible, onClose } */
  var _cameraOpen = false;
  var _recordingLocked = false;
  var _activeGuideSample = 'live';
  var _pendingDialog = null; /* { mode, resolve } */

  var _elements = null;
  var _listeners = Object.create(null);
  var _unsubs = [];
  var _globalListenersAttached = false;

  /* =========================================================================
   * 3. BRIDGES & SAFE HELPERS
   * ========================================================================= */

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function getStore() {
    return root && root.LiveSealStore ? root.LiveSealStore : null;
  }

  function getI18n() {
    return root && root.LiveSealI18n ? root.LiveSealI18n : null;
  }

  function getVoice() {
    return root && root.LiveSealVoice ? root.LiveSealVoice : null;
  }

  function tr(key, vars) {
    var i18n = getI18n();
    if (i18n && typeof i18n.t === 'function') {
      return i18n.t(key, vars);
    }
    return key;
  }

  function emit(eventName, payload) {
    var list = _listeners[eventName];
    if (!list || list.length === 0) return;
    var snap = list.slice();
    for (var i = 0; i < snap.length; i++) {
      try {
        snap[i](payload);
      } catch (_err) {
        /* Isolate subscriber errors */
      }
    }
  }

  function subscribe(eventName, fn) {
    if (typeof eventName !== 'string' || typeof fn !== 'function') {
      return function () {};
    }
    if (!hasOwn(_listeners, eventName)) {
      _listeners[eventName] = [];
    }
    _listeners[eventName].push(fn);
    return function unsubscribeShell() {
      var list = _listeners[eventName];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  function queryElements() {
    var doc = root && root.document ? root.document : null;
    if (!doc || typeof doc.getElementById !== 'function') return null;

    var views = {};
    var i;
    for (i = 0; i < VIEWS.length; i++) {
      views[VIEWS[i]] = doc.getElementById('view-' + VIEWS[i]);
    }

    var sheets = {};
    for (i = 0; i < SHEETS.length; i++) {
      sheets[SHEETS[i]] = doc.getElementById('ls-sheet-' + SHEETS[i]);
    }

    return {
      doc: doc,
      themeColorMeta: doc.getElementById('ls-theme-color'),
      splash: doc.getElementById('ls-splash'),
      brandBtn: doc.getElementById('ls-brand-btn'),
      connPill: doc.getElementById('ls-conn-pill'),
      connLabel: doc.getElementById('ls-conn-label'),
      settingsBtn: doc.getElementById('ls-settings-btn'),
      toastRegion: doc.getElementById('ls-toast-region'),
      bottomNav: doc.getElementById('ls-bottom-nav'),
      cameraOverlay: doc.getElementById('ls-camera-overlay'),
      modalBackdrop: doc.getElementById('ls-modal-backdrop'),
      views: views,
      sheets: sheets,

      /* Settings controls */
      setLangGroup: doc.getElementById('ls-set-lang-group'),
      setThemeGroup: doc.getElementById('ls-set-theme-group'),
      setVoicePerm: doc.getElementById('ls-set-voice-perm'),
      setVoiceSpeed: doc.getElementById('ls-set-voice-speed'),
      setVoiceEarphone: doc.getElementById('ls-set-voice-earphone'),
      setVoiceClips: doc.getElementById('ls-set-voice-clips'),
      setQualityGroup: doc.getElementById('ls-set-quality-group'),
      setStorageFill: doc.getElementById('ls-set-storage-fill'),
      setStorageText: doc.getElementById('ls-set-storage-text'),
      setModeText: doc.getElementById('ls-set-mode-text'),
      setOpenGuide: doc.getElementById('ls-set-open-guide'),
      setResetBtn: doc.getElementById('ls-set-reset-btn'),

      /* Isolated Guide controls */
      guideBody: doc.getElementById('ls-guide-body'),
      guideSampleTabs: doc.getElementById('ls-guide-sample-tabs'),
      guideSampleCard: doc.getElementById('ls-guide-sample-card'),
      guideSampleTag: doc.getElementById('ls-guide-sample-tag'),
      guideSampleHeadline: doc.getElementById('ls-guide-sample-headline'),
      guideSampleExplain: doc.getElementById('ls-guide-sample-explain'),

      /* Universal Dialog controls */
      dialogTitle: doc.getElementById('ls-dialog-title'),
      dialogMessage: doc.getElementById('ls-dialog-message'),
      dialogInput: doc.getElementById('ls-dialog-input'),
      dialogCancel: doc.getElementById('ls-dialog-cancel'),
      dialogConfirm: doc.getElementById('ls-dialog-confirm')
    };
  }

  /* =========================================================================
   * 4. SPLASH, THEME & CONNECTIVITY SYNCHRONIZATION
   * ========================================================================= */

  function hideSplash() {
    if (!_elements) _elements = queryElements();
    if (!_elements || !_elements.splash) return;
    _elements.splash.classList.add('is-hidden');
    _elements.splash.setAttribute('aria-hidden', 'true');
  }

  function showSplash() {
    if (!_elements) _elements = queryElements();
    if (!_elements || !_elements.splash) return;
    _elements.splash.classList.remove('is-hidden');
    _elements.splash.removeAttribute('aria-hidden');
  }

  function applyTheme(themeName) {
    var theme = themeName === 'dark' ? 'dark' : 'light';
    if (!_elements) _elements = queryElements();
    if (!_elements || !_elements.doc) return theme;
    if (_elements.doc.documentElement) {
      _elements.doc.documentElement.setAttribute('data-theme', theme);
    }
    if (_elements.themeColorMeta) {
      _elements.themeColorMeta.setAttribute('content', THEME_COLORS[theme]);
    }
    return theme;
  }

  function syncConnectivity() {
    if (!_elements) _elements = queryElements();
    if (!_elements || !_elements.connPill) return;
    var store = getStore();
    var online = (store && typeof store.isOnline === 'function')
      ? store.isOnline()
      : (root && root.navigator && typeof root.navigator.onLine === 'boolean' ? root.navigator.onLine : true);

    _elements.connPill.classList.toggle('is-online', online);
    _elements.connPill.classList.toggle('is-offline', !online);
    if (_elements.connLabel) {
      var key = online ? 'conn.online' : 'conn.offline';
      _elements.connLabel.setAttribute('data-i18n', key);
      _elements.connLabel.textContent = tr(key);
    }
  }

  /* =========================================================================
   * 5. TOP SAFE TOAST SYSTEM (NEVER OVERLAPS SHARE CARD OR BOTTOM CONTROLS)
   * ========================================================================= */

  function showToast(message, opts) {
    if (!_elements) _elements = queryElements();
    if (!_elements || !_elements.toastRegion || !message) return null;

    var options = (opts && typeof opts === 'object') ? opts : {};
    var type = options.type || 'info';
    var durationMs = typeof options.durationMs === 'number' && options.durationMs > 0
      ? options.durationMs
      : (type === 'error' ? ERROR_TOAST_MS : DEFAULT_TOAST_MS);

    var region = _elements.toastRegion;
    while (region.children && region.children.length >= MAX_VISIBLE_TOASTS) {
      region.removeChild(region.firstChild);
    }

    var toast = _elements.doc.createElement('div');
    toast.className = 'ls-toast' + (type === 'error' ? ' is-error' : (type === 'success' ? ' is-success' : ''));
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.textContent = String(message);

    var dismissed = false;
    var timer = null;
    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }

    toast.addEventListener('click', dismiss);
    region.appendChild(toast);
    timer = setTimeout(dismiss, durationMs);
    return dismiss;
  }

  function showSuccess(keyOrMsg, vars) {
    var i18n = getI18n();
    var text = (i18n && typeof i18n.hasKey === 'function' && i18n.hasKey(keyOrMsg))
      ? i18n.t(keyOrMsg, vars)
      : String(keyOrMsg || '');
    return showToast(text, { type: 'success' });
  }

  function showError(errorCodeOrMsg, vars) {
    var i18n = getI18n();
    var text;
    if (i18n && i18n.semantic && typeof i18n.semantic.getErrorText === 'function') {
      var code = String(errorCodeOrMsg || '');
      if (i18n.hasKey(code)) {
        text = i18n.t(code, vars);
      } else if (i18n.hasKey('err.' + code)) {
        text = i18n.semantic.getErrorText(code, vars);
      } else {
        text = code ? code : i18n.t('err.unknown_error', vars);
      }
    } else {
      text = String(errorCodeOrMsg || 'Error');
    }
    return showToast(text, { type: 'error' });
  }

  /* =========================================================================
   * 6. CAMERA OVERLAY & RECORDING LOCK GUARD
   * ========================================================================= */

  function setCameraOpen(isOpen) {
    if (!_elements) _elements = queryElements();
    _cameraOpen = Boolean(isOpen);
    if (_elements && _elements.doc && _elements.doc.body) {
      _elements.doc.body.classList.toggle('ls-camera-open', _cameraOpen);
    }
    if (_elements && _elements.cameraOverlay) {
      _elements.cameraOverlay.hidden = !_cameraOpen;
    }
    if (!_cameraOpen) {
      _recordingLocked = false;
    }
    emit('camera:visibility', { open: _cameraOpen });
  }

  function isCameraOpen() {
    return _cameraOpen;
  }

  function setRecordingLock(locked) {
    _recordingLocked = Boolean(locked);
    if (_elements && _elements.settingsBtn) {
      _elements.settingsBtn.setAttribute('aria-disabled', _recordingLocked ? 'true' : 'false');
    }
    emit('recording:lock', { locked: _recordingLocked });
  }

  function isRecordingLocked() {
    return _recordingLocked;
  }

  /* =========================================================================
   * 7. VIEW ROUTER & 4-TAB BOTTOM NAVIGATION
   * ========================================================================= */

  function updateBottomNavUI(tabName) {
    if (!_elements || !_elements.bottomNav) return;
    var btns = _elements.bottomNav.querySelectorAll('[data-nav]');
    for (var i = 0; i < btns.length; i++) {
      var isAct = btns[i].getAttribute('data-nav') === tabName;
      btns[i].classList.toggle('is-active', isAct);
      btns[i].setAttribute('aria-current', isAct ? 'page' : 'false');
    }
  }

  function persistUiContextSafe(viewName, params) {
    var store = getStore();
    if (!store || !store.drafts || typeof store.drafts.saveUiContext !== 'function') return;
    var safeCtx = { view: viewName, savedAt: Date.now() };
    if (params && typeof params === 'object') {
      if (typeof params.proofId === 'string') safeCtx.proofId = params.proofId;
      if (typeof params.folderId === 'string') safeCtx.folderId = params.folderId;
    }
    store.drafts.saveUiContext(safeCtx);
  }

  function navigate(viewName, params, opts) {
    if (!_initialized) init();
    if (VIEWS.indexOf(viewName) === -1) {
      return { ok: false, error: 'invalid_view' };
    }
    if (_recordingLocked) {
      showToast(tr('cam.settings_locked'), { type: 'error' });
      return { ok: false, error: 'recording_locked' };
    }

    var options = (opts && typeof opts === 'object') ? opts : {};
    var prevView = _currentView;
    var prevParams = _currentViewParams;

    if (!options.replaceHistory && prevView && prevView !== viewName) {
      if (PRIMARY_TABS.indexOf(viewName) !== -1) {
        _history = [];
      } else {
        _history.push({ view: prevView, params: prevParams });
        if (_history.length > 20) _history.shift();
      }
    }

    /* Close open sheets when navigating to a new main view unless explicitly kept */
    if (!options.keepSheets && _sheetStack.length > 0) {
      closeAllSheets({ silent: true });
    }

    _currentView = viewName;
    _currentViewParams = (params && typeof params === 'object') ? params : null;

    if (PRIMARY_TABS.indexOf(viewName) !== -1) {
      _activeNavTab = viewName;
    } else if (viewName === 'folder-detail') {
      _activeNavTab = 'folders';
    }

    if (!_elements) _elements = queryElements();
    if (_elements && _elements.views) {
      for (var i = 0; i < VIEWS.length; i++) {
        var vName = VIEWS[i];
        var el = _elements.views[vName];
        if (el) el.hidden = (vName !== viewName);
      }
    }

    updateBottomNavUI(_activeNavTab);

    if (!options.preserveScroll && root && typeof root.scrollTo === 'function') {
      try {
        root.scrollTo(0, 0);
      } catch (_err) {
        /* ignore */
      }
    }

    persistUiContextSafe(viewName, _currentViewParams);

    /* Trigger default Voice Guide guidance for primary tabs unless caller opts out */
    if (options.triggerVoice !== false && hasOwn(VIEW_VOICE_DEFAULTS, viewName)) {
      var voice = getVoice();
      if (voice && typeof voice.enterStep === 'function') {
        voice.enterStep('view:' + viewName, VIEW_VOICE_DEFAULTS[viewName]);
      }
    }

    emit('view:change', {
      view: _currentView,
      previous: prevView,
      params: _currentViewParams
    });

    return { ok: true, view: _currentView, previous: prevView };
  }

  function goBack(fallbackView) {
    if (_history.length > 0) {
      var prev = _history.pop();
      return navigate(prev.view, prev.params, { replaceHistory: true });
    }
    var target = (typeof fallbackView === 'string' && VIEWS.indexOf(fallbackView) !== -1)
      ? fallbackView
      : (_currentView === 'folder-detail' ? 'folders' : 'home');
    return navigate(target, null, { replaceHistory: true });
  }

  function getCurrentView() {
    return {
      view: _currentView,
      params: _currentViewParams,
      activeTab: _activeNavTab
    };
  }

  /* =========================================================================
   * 8. STACKED MODAL SHEET MANAGER (ALWAYS RESETS scrollTop = 0 ON OPEN)
   * ========================================================================= */

  function syncSheetDOM() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var topEntry = _sheetStack.length > 0 ? _sheetStack[_sheetStack.length - 1] : null;
    var hasModal = Boolean(topEntry);

    if (_elements.modalBackdrop) {
      _elements.modalBackdrop.hidden = !hasModal;
    }
    if (_elements.doc && _elements.doc.body) {
      _elements.doc.body.classList.toggle('ls-modal-open', hasModal);
    }

    for (var i = 0; i < SHEETS.length; i++) {
      var name = SHEETS[i];
      var el = _elements.sheets[name];
      if (!el) continue;
      el.hidden = !(topEntry && topEntry.name === name);
    }
  }

  function resetSheetScroll(sheetName) {
    if (!_elements || !_elements.sheets) return;
    var sheetEl = _elements.sheets[sheetName];
    if (!sheetEl) return;
    var body = sheetEl.querySelector('.ls-sheet-body');
    if (body) body.scrollTop = 0;
  }

  function openSheet(sheetName, opts) {
    if (!_initialized) init();
    if (SHEETS.indexOf(sheetName) === -1) {
      return { ok: false, error: 'invalid_sheet' };
    }
    var options = (opts && typeof opts === 'object') ? opts : {};

    /* Strict Recording Lock Guard: block Settings & Guide while recording is running */
    if (_recordingLocked && sheetName !== 'dialog') {
      showToast(tr('cam.settings_locked'), { type: 'error' });
      return { ok: false, error: 'recording_locked' };
    }

    /* Deduplicate if already in stack: move to top */
    for (var i = _sheetStack.length - 1; i >= 0; i--) {
      if (_sheetStack[i].name === sheetName) {
        _sheetStack.splice(i, 1);
      }
    }

    var entry = {
      name: sheetName,
      dismissible: options.dismissible !== false,
      onClose: typeof options.onClose === 'function' ? options.onClose : null
    };
    _sheetStack.push(entry);

    if (sheetName === 'settings') {
      refreshSettingsUI();
    } else if (sheetName === 'guide') {
      renderGuideSample(_activeGuideSample);
    }

    syncSheetDOM();
    resetSheetScroll(sheetName);

    /* Ensure scroll reset also applies after layout paint (fixes scrolled-under-header bug) */
    if (sheetName === 'guide' && _elements && _elements.guideBody) {
      _elements.guideBody.scrollTop = 0;
      setTimeout(function () {
        if (_elements && _elements.guideBody) _elements.guideBody.scrollTop = 0;
      }, 0);
    }

    var voice = getVoice();
    if (voice && typeof voice.enterStep === 'function' && options.triggerVoice !== false) {
      if (sheetName === 'settings') {
        voice.enterStep('sheet:settings', 'settings_open');
      } else if (sheetName === 'guide') {
        voice.enterStep('sheet:guide', 'guide_sheet_open');
      }
    }

    emit('sheet:open', { sheet: sheetName, stackDepth: _sheetStack.length });
    return { ok: true, sheet: sheetName };
  }

  function closeSheet(sheetName, opts) {
    if (_sheetStack.length === 0) return { ok: true, closed: null };
    var options = (opts && typeof opts === 'object') ? opts : {};
    var idx = -1;

    if (typeof sheetName === 'string' && sheetName) {
      for (var i = _sheetStack.length - 1; i >= 0; i--) {
        if (_sheetStack[i].name === sheetName) {
          idx = i;
          break;
        }
      }
      if (idx === -1) return { ok: true, closed: null };
    } else {
      idx = _sheetStack.length - 1;
    }

    var removed = _sheetStack.splice(idx, 1)[0];

    /* If dialog sheet closed via X / Esc / backdrop, resolve pending promise cleanly */
    if (removed.name === 'dialog' && _pendingDialog) {
      var pend = _pendingDialog;
      _pendingDialog = null;
      pend.resolve(pend.mode === 'prompt' ? null : false);
    }

    syncSheetDOM();

    var revealed = _sheetStack.length > 0 ? _sheetStack[_sheetStack.length - 1].name : null;
    if (revealed === 'settings') {
      refreshSettingsUI();
    } else if (revealed === 'guide') {
      renderGuideSample(_activeGuideSample);
    }

    if (removed.onClose && !options.silent) {
      try {
        removed.onClose();
      } catch (_err) {
        /* isolate */
      }
    }

    if (!options.silent) {
      emit('sheet:close', { sheet: removed.name, remaining: _sheetStack.length });
    }
    return { ok: true, closed: removed.name };
  }

  function closeAllSheets(opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    if (_pendingDialog) {
      var pend = _pendingDialog;
      _pendingDialog = null;
      pend.resolve(pend.mode === 'prompt' ? null : false);
    }
    var closed = _sheetStack.slice();
    _sheetStack = [];
    syncSheetDOM();
    if (!options.silent) {
      for (var i = closed.length - 1; i >= 0; i--) {
        if (closed[i].onClose) {
          try { closed[i].onClose(); } catch (_err) {}
        }
        emit('sheet:close', { sheet: closed[i].name, remaining: 0 });
      }
    }
    return { ok: true, count: closed.length };
  }

  function getActiveSheet() {
    return _sheetStack.length > 0 ? _sheetStack[_sheetStack.length - 1].name : null;
  }

  /* =========================================================================
   * 9. UNIVERSAL DIALOG HELPER (CONFIRM / ALERT / PROMPT — NO NATIVE POPUPS)
   * ========================================================================= */

  function openDialogInternal(mode, opts) {
    if (!_initialized) init();
    if (!_elements) _elements = queryElements();
    var options = (opts && typeof opts === 'object') ? opts : {};

    /* Resolve any stale pending dialog before replacing */
    if (_pendingDialog) {
      var stale = _pendingDialog;
      _pendingDialog = null;
      stale.resolve(stale.mode === 'prompt' ? null : false);
    }

    return new Promise(function (resolve) {
      _pendingDialog = { mode: mode, resolve: resolve };

      if (_elements && _elements.dialogTitle) {
        _elements.dialogTitle.textContent = options.title || tr('app.name');
      }
      if (_elements && _elements.dialogMessage) {
        _elements.dialogMessage.textContent = options.message || '';
        _elements.dialogMessage.hidden = !options.message;
      }
      if (_elements && _elements.dialogInput) {
        var isPrompt = mode === 'prompt';
        _elements.dialogInput.hidden = !isPrompt;
        if (isPrompt) {
          _elements.dialogInput.value = options.defaultValue || '';
          _elements.dialogInput.placeholder = options.placeholder || '';
          _elements.dialogInput.maxLength = typeof options.maxLength === 'number' ? options.maxLength : 60;
        }
      }
      if (_elements && _elements.dialogCancel) {
        _elements.dialogCancel.hidden = (mode === 'alert');
        _elements.dialogCancel.textContent = options.cancelLabel || tr('action.cancel');
      }
      if (_elements && _elements.dialogConfirm) {
        _elements.dialogConfirm.textContent = options.confirmLabel || (mode === 'alert' ? tr('action.done') : tr('action.confirm'));
        _elements.dialogConfirm.className = options.danger
          ? 'ls-btn ls-btn-danger-ghost'
          : 'ls-btn ls-btn-primary';
      }

      openSheet('dialog', {
        dismissible: options.dismissible !== false,
        triggerVoice: false
      });

      if (mode === 'prompt' && _elements && _elements.dialogInput) {
        setTimeout(function () {
          try { _elements.dialogInput.focus(); } catch (_err) {}
        }, 40);
      }
    });
  }

  function settleDialog(confirmed) {
    if (!_pendingDialog) {
      closeSheet('dialog');
      return;
    }
    var pend = _pendingDialog;
    _pendingDialog = null;

    var result;
    if (pend.mode === 'prompt') {
      result = confirmed && _elements && _elements.dialogInput
        ? String(_elements.dialogInput.value || '').trim()
        : null;
    } else if (pend.mode === 'alert') {
      result = true;
    } else {
      result = Boolean(confirmed);
    }

    closeSheet('dialog', { silent: false });
    pend.resolve(result);
  }

  function confirmDialog(opts) {
    return openDialogInternal('confirm', opts);
  }

  function alertDialog(opts) {
    return openDialogInternal('alert', opts);
  }

  function promptDialog(opts) {
    return openDialogInternal('prompt', opts);
  }

  /* =========================================================================
   * 10. SETTINGS SHEET CONTROLLER
   * ========================================================================= */

  function setSegmentedActive(container, attrName, activeValue) {
    if (!container) return;
    var btns = container.querySelectorAll('[' + attrName + ']');
    for (var i = 0; i < btns.length; i++) {
      var matched = btns[i].getAttribute(attrName) === String(activeValue);
      btns[i].classList.toggle('is-active', matched);
      btns[i].setAttribute('aria-checked', matched ? 'true' : 'false');
    }
  }

  function refreshSettingsUI() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var store = getStore();
    var i18n = getI18n();
    var settings = (store && store.settings)
      ? store.settings.getSettings()
      : { lang: 'hi', theme: 'light', quality: 'balanced', voice: { permanentlyMuted: false, speed: 'normal', earphoneGuideDuringRec: false, audioClipEnabled: true } };

    setSegmentedActive(_elements.setLangGroup, 'data-lang', settings.lang);
    setSegmentedActive(_elements.setThemeGroup, 'data-theme-choice', settings.theme);
    setSegmentedActive(_elements.setVoiceSpeed, 'data-speed', settings.voice.speed);
    setSegmentedActive(_elements.setQualityGroup, 'data-quality', settings.quality);

    if (_elements.setVoicePerm) {
      _elements.setVoicePerm.checked = Boolean(settings.voice.permanentlyMuted);
    }
    if (_elements.setVoiceEarphone) {
      _elements.setVoiceEarphone.checked = Boolean(settings.voice.earphoneGuideDuringRec);
    }
    if (_elements.setVoiceClips) {
      _elements.setVoiceClips.checked = settings.voice.audioClipEnabled !== false;
    }

    /* Storage health meter */
    if (store && typeof store.getStorageHealth === 'function') {
      var health = store.getStorageHealth();
      if (_elements.setStorageFill) {
        _elements.setStorageFill.style.width = Math.max(0, Math.min(100, health.percentUsed || 0)) + '%';
        _elements.setStorageFill.classList.toggle('is-warning', health.status === 'warning');
        _elements.setStorageFill.classList.toggle('is-full', health.status === 'full');
      }
      if (_elements.setStorageText) {
        _elements.setStorageText.textContent = (i18n && i18n.semantic)
          ? i18n.semantic.getStorageStatusText(health)
          : (health.percentUsed + '%');
      }
    }

    /* Browser vs Stage-2 server status text */
    if (_elements.setModeText) {
      var backend = (store && store.lifecycle && typeof store.lifecycle.getBackendConfig === 'function')
        ? store.lifecycle.getBackendConfig()
        : { enabled: false };
      var modeKey = backend && backend.enabled ? 'settings.mode_server' : 'settings.mode_browser';
      _elements.setModeText.setAttribute('data-i18n', modeKey);
      _elements.setModeText.textContent = tr(modeKey);
    }
  }

  function handleResetAllData() {
    confirmDialog({
      title: tr('settings.reset_btn'),
      message: tr('settings.reset_confirm'),
      confirmLabel: tr('action.delete'),
      cancelLabel: tr('action.cancel'),
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      var store = getStore();
      if (!store || !store.lifecycle || typeof store.lifecycle.resetAllData !== 'function') return;
      store.lifecycle.resetAllData().then(function () {
        var i18n = getI18n();
        if (i18n && typeof i18n.applyDOM === 'function') {
          i18n.applyDOM(_elements.doc);
        }
        applyTheme('light');
        refreshSettingsUI();
        closeAllSheets();
        navigate('home', null, { replaceHistory: true, triggerVoice: false });
        showSuccess('settings.reset_done');
      });
    });
  }

  /* =========================================================================
   * 11. ISOLATED 5-STATUS GUIDE CONTROLLER (STRICTLY LEARNING-ONLY PREVIEW)
   * ========================================================================= */

  function renderGuideSample(statusId) {
    var st = SAMPLE_STATUSES.indexOf(statusId) !== -1 ? statusId : 'live';
    _activeGuideSample = st;

    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    if (_elements.guideSampleTabs) {
      var chips = _elements.guideSampleTabs.querySelectorAll('[data-sample-status]');
      for (var i = 0; i < chips.length; i++) {
        var isSel = chips[i].getAttribute('data-sample-status') === st;
        chips[i].classList.toggle('is-selected', isSel);
        chips[i].setAttribute('aria-pressed', isSel ? 'true' : 'false');
      }
    }

    if (_elements.guideSampleCard) {
      _elements.guideSampleCard.setAttribute('data-status', st);
    }
    if (_elements.guideSampleTag) {
      _elements.guideSampleTag.setAttribute('data-status', st);
      _elements.guideSampleTag.setAttribute('data-i18n', 'status.tag.' + st);
      _elements.guideSampleTag.textContent = tr('status.tag.' + st);
    }
    if (_elements.guideSampleHeadline) {
      _elements.guideSampleHeadline.setAttribute('data-i18n', 'status.headline.' + st);
      _elements.guideSampleHeadline.textContent = tr('status.headline.' + st);
    }
    if (_elements.guideSampleExplain) {
      _elements.guideSampleExplain.setAttribute('data-i18n', 'status.explain.' + st);
      _elements.guideSampleExplain.textContent = tr('status.explain.' + st);
    }
  }

  /* =========================================================================
   * 12. SAFE CLIPBOARD HELPER (FOR CHUNKS 9, 10, 12)
   * ========================================================================= */

  function fallbackCopyExecCommand(text) {
    try {
      var doc = root && root.document ? root.document : null;
      if (!doc || !doc.body || typeof doc.execCommand !== 'function') return false;
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.focus();
      ta.select();
      if (typeof ta.setSelectionRange === 'function') {
        ta.setSelectionRange(0, text.length);
      }
      var copied = doc.execCommand('copy');
      doc.body.removeChild(ta);
      return Boolean(copied);
    } catch (_err) {
      return false;
    }
  }

  function copyText(text) {
    var str = text === null || text === undefined ? '' : String(text);
    if (!str) return Promise.resolve({ ok: false, error: 'copy_failed' });

    if (root && root.navigator && root.navigator.clipboard &&
        typeof root.navigator.clipboard.writeText === 'function') {
      return root.navigator.clipboard.writeText(str).then(function () {
        return { ok: true };
      }, function () {
        return fallbackCopyExecCommand(str)
          ? { ok: true }
          : { ok: false, error: 'copy_failed' };
      });
    }

    return Promise.resolve(
      fallbackCopyExecCommand(str) ? { ok: true } : { ok: false, error: 'copy_failed' }
    );
  }

  /* =========================================================================
   * 13. HASH DEEP-LINK ROUTER (#p=, #f=, #r=...&s=, #r=...&k=)
   * ========================================================================= */

  function handleHashRoute(hashStr) {
    var store = getStore();
    if (!store || !store.utils || typeof store.utils.parseAppHash !== 'function') {
      return { type: 'none' };
    }
    var parsed = store.utils.parseAppHash(hashStr);
    if (parsed.type === 'invalid') {
      showError('invalid_link');
      return parsed;
    }
    if (parsed.type !== 'none') {
      emit('route:hash', parsed);
    }
    return parsed;
  }

  /* =========================================================================
   * 14. DOM EVENT BINDING & LIFECYCLE SUBSCRIPTIONS
   * ========================================================================= */

  function bindOnce(el, eventName, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    var flag = 'data-ls-shell-' + eventName;
    if (el.getAttribute(flag) === '1') return;
    el.setAttribute(flag, '1');
    el.addEventListener(eventName, handler);
  }

  function attachDOMListeners() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    /* Header Brand -> Home */
    bindOnce(_elements.brandBtn, 'click', function () {
      navigate('home');
    });

    /* Header Settings button */
    bindOnce(_elements.settingsBtn, 'click', function () {
      openSheet('settings');
    });

    /* 4-Tab Bottom Navigation */
    bindOnce(_elements.bottomNav, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-nav]') : null;
      if (!btn) return;
      var targetTab = btn.getAttribute('data-nav');
      if (targetTab) navigate(targetTab);
    });

    /* Modal Backdrop Click & Sheet Close Buttons */
    bindOnce(_elements.modalBackdrop, 'click', function (evt) {
      if (evt.target === _elements.modalBackdrop) {
        var top = _sheetStack.length > 0 ? _sheetStack[_sheetStack.length - 1] : null;
        if (top && top.dismissible) closeSheet(top.name);
        return;
      }
      var closeBtn = evt.target && evt.target.closest ? evt.target.closest('[data-close-sheet]') : null;
      if (closeBtn) {
        var sName = closeBtn.getAttribute('data-close-sheet');
        closeSheet(sName);
      }
    });

    /* Settings: Language */
    bindOnce(_elements.setLangGroup, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-lang]') : null;
      if (!btn) return;
      var lang = btn.getAttribute('data-lang');
      var i18n = getI18n();
      var store = getStore();
      if (i18n && typeof i18n.setLang === 'function') {
        i18n.setLang(lang);
      } else if (store && store.settings) {
        store.settings.setLanguage(lang);
      }
      refreshSettingsUI();
    });

    /* Settings: Theme */
    bindOnce(_elements.setThemeGroup, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-theme-choice]') : null;
      if (!btn) return;
      var theme = btn.getAttribute('data-theme-choice');
      var store = getStore();
      if (store && store.settings) {
        store.settings.setTheme(theme);
      }
      applyTheme(theme);
      refreshSettingsUI();
    });

    /* Settings: Voice Permanent Mute */
    bindOnce(_elements.setVoicePerm, 'change', function () {
      var muted = Boolean(_elements.setVoicePerm.checked);
      var voice = getVoice();
      var store = getStore();
      if (voice && typeof voice.setPermanentMute === 'function') {
        voice.setPermanentMute(muted);
      } else if (store && store.settings) {
        store.settings.setVoiceSettings({ permanentlyMuted: muted });
      }
    });

    /* Settings: Voice Speed */
    bindOnce(_elements.setVoiceSpeed, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-speed]') : null;
      if (!btn) return;
      var speed = btn.getAttribute('data-speed');
      var store = getStore();
      if (store && store.settings) {
        store.settings.setVoiceSettings({ speed: speed });
      }
      refreshSettingsUI();
    });

    /* Settings: Earphone Recording Guide */
    bindOnce(_elements.setVoiceEarphone, 'change', function () {
      var store = getStore();
      if (store && store.settings) {
        store.settings.setVoiceSettings({ earphoneGuideDuringRec: Boolean(_elements.setVoiceEarphone.checked) });
      }
    });

    /* Settings: Recorded Clips Toggle */
    bindOnce(_elements.setVoiceClips, 'change', function () {
      var store = getStore();
      if (store && store.settings) {
        store.settings.setVoiceSettings({ audioClipEnabled: Boolean(_elements.setVoiceClips.checked) });
      }
    });

    /* Settings: Video Quality */
    bindOnce(_elements.setQualityGroup, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-quality]') : null;
      if (!btn) return;
      var quality = btn.getAttribute('data-quality');
      var store = getStore();
      if (store && store.settings) {
        store.settings.updateSettings({ quality: quality });
      }
      refreshSettingsUI();
    });

    /* Settings: Open Guide & Reset All Data */
    bindOnce(_elements.setOpenGuide, 'click', function () {
      openSheet('guide');
    });
    bindOnce(_elements.setResetBtn, 'click', handleResetAllData);

    /* Isolated Guide: 5-State Sample Switcher */
    bindOnce(_elements.guideSampleTabs, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-sample-status]') : null;
      if (!btn) return;
      var st = btn.getAttribute('data-sample-status');
      renderGuideSample(st);
    });

    /* Universal Dialog buttons & Enter key */
    bindOnce(_elements.dialogCancel, 'click', function () {
      settleDialog(false);
    });
    bindOnce(_elements.dialogConfirm, 'click', function () {
      settleDialog(true);
    });
    bindOnce(_elements.dialogInput, 'keydown', function (evt) {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        settleDialog(true);
      }
    });

    /* Global Escape key & hashchange listeners */
    if (!_globalListenersAttached && root && typeof root.addEventListener === 'function') {
      _globalListenersAttached = true;

      root.addEventListener('keydown', function (evt) {
        if (evt.key === 'Escape' && _sheetStack.length > 0) {
          var top = _sheetStack[_sheetStack.length - 1];
          if (top && top.dismissible) {
            closeSheet(top.name);
          }
        }
      });

      root.addEventListener('hashchange', function () {
        handleHashRoute();
      });
    }
  }

  function attachModuleSubscriptions() {
    if (_unsubs.length > 0) return;

    var store = getStore();
    if (store && typeof store.subscribe === 'function') {
      _unsubs.push(store.subscribe('connectivity:change', function () {
        syncConnectivity();
      }));

      _unsubs.push(store.subscribe('theme:change', function (payload) {
        if (payload && payload.theme) applyTheme(payload.theme);
        refreshSettingsUI();
      }));

      var onLanguageUpdated = function () {
        var i18nRef = getI18n();
        if (i18nRef && typeof i18nRef.applyDOM === 'function' && _elements && _elements.doc) {
          i18nRef.applyDOM(_elements.doc);
        }
        syncConnectivity();
        refreshSettingsUI();
        renderGuideSample(_activeGuideSample);
      };

      _unsubs.push(store.subscribe('lang:change', onLanguageUpdated));

      _unsubs.push(store.subscribe('settings:change', function () {
        refreshSettingsUI();
      }));

      _unsubs.push(store.subscribe('storage:error', function (payload) {
        if (payload && payload.error) {
          showError(payload.error);
          refreshSettingsUI();
        }
      }));

      _unsubs.push(store.subscribe('state:change', function () {
        if (getActiveSheet() === 'settings') {
          refreshSettingsUI();
        }
      }));
    }

    if (!store) {
      var i18nOnly = getI18n();
      if (i18nOnly && typeof i18nOnly.onChange === 'function') {
        _unsubs.push(i18nOnly.onChange(function () {
          if (typeof i18nOnly.applyDOM === 'function' && _elements && _elements.doc) {
            i18nOnly.applyDOM(_elements.doc);
          }
          syncConnectivity();
          refreshSettingsUI();
          renderGuideSample(_activeGuideSample);
        }));
      }
    }

    var voice = getVoice();
    if (voice && typeof voice.subscribe === 'function') {
      _unsubs.push(voice.subscribe('voice:open_settings', function () {
        openSheet('settings');
      }));
    }
  }

  function init() {
    if (_initialized) {
      attachDOMListeners();
      attachModuleSubscriptions();
      syncConnectivity();
      refreshSettingsUI();
      return { ok: true, alreadyInitialized: true, view: _currentView };
    }

    _initialized = true;
    _elements = queryElements();

    var store = getStore();
    if (store && typeof store.init === 'function') {
      store.init();
    }
    var i18n = getI18n();
    if (i18n && typeof i18n.init === 'function') {
      i18n.init();
    }
    var voice = getVoice();
    if (voice && typeof voice.init === 'function') {
      voice.init();
    }

    var settings = (store && store.settings) ? store.settings.getSettings() : { theme: 'light' };
    applyTheme(settings.theme);

    if (i18n && typeof i18n.applyDOM === 'function' && _elements && _elements.doc) {
      i18n.applyDOM(_elements.doc);
    }

    attachDOMListeners();
    attachModuleSubscriptions();
    syncConnectivity();
    refreshSettingsUI();
    renderGuideSample(_activeGuideSample);
    updateBottomNavUI(_activeNavTab);

    return { ok: true, alreadyInitialized: false, view: _currentView };
  }

  /* Safe standalone bootstrap if opened before Chunk 13 (app.js) is added */
  if (root && root.document && typeof root.document.addEventListener === 'function') {
    var autoBootCheck = function () {
      if (root.LiveSealApp && typeof root.LiveSealApp.init === 'function') return;
      if (!_initialized) {
        init();
        hideSplash();
      }
    };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () {
        setTimeout(autoBootCheck, 80);
      });
    } else {
      setTimeout(autoBootCheck, 80);
    }
  }

  /* =========================================================================
   * 15. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 7..14)
   * ========================================================================= */

  return {
    VIEWS: VIEWS,
    PRIMARY_TABS: PRIMARY_TABS,
    SHEETS: SHEETS,
    init: init,
    subscribe: subscribe,
    hideSplash: hideSplash,
    showSplash: showSplash,
    applyTheme: applyTheme,
    syncConnectivity: syncConnectivity,
    navigate: navigate,
    goBack: goBack,
    getCurrentView: getCurrentView,
    openSheet: openSheet,
    closeSheet: closeSheet,
    closeAllSheets: closeAllSheets,
    getActiveSheet: getActiveSheet,
    setCameraOpen: setCameraOpen,
    isCameraOpen: isCameraOpen,
    setRecordingLock: setRecordingLock,
    isRecordingLocked: isRecordingLocked,
    showToast: showToast,
    showSuccess: showSuccess,
    showError: showError,
    confirm: confirmDialog,
    alert: alertDialog,
    prompt: promptDialog,
    refreshSettingsUI: refreshSettingsUI,
    renderGuideSample: renderGuideSample,
    copyText: copyText,
    handleHashRoute: handleHashRoute
  };
}));
