/**
 * LiveSeal — Chunk 7: Home Screen, 7 Universal Categories & Recent Proofs Controller
 * Target path in repository: liveseal/js/home-view.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Controls all 7 equal-height universal categories (item, parcel, room, vehicle,
 *   docs, work, other), contextual advice (phone-screen mirror tip ONLY when user
 *   explicitly enables the toggle on eligible categories), optional short title,
 *   Quick (15s) vs Guided (60s) mode with up to 5 checklist steps, interrupted
 *   draft recovery banner, privacy-safe Recent Proofs list, and Compare eligibility.
 * - Strict privacy & security:
 *   - Uses LiveSealStore.proofs.getProofSafeSummary() for every card so PIN-locked
 *     proofs NEVER leak thumbnails, titles, statuses, durations, or timestamps.
 *   - Builds every dynamic element via createElement / createElementNS + textContent
 *     (zero innerHTML -> 100% XSS-safe).
 *   - Language switches refresh tips and list cards in-place without clearing typed
 *     custom title or resetting selected category, mode, or guided steps.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealHome = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS & FALLBACK METADATA
   * ========================================================================= */

  var FALLBACK_CATEGORIES = Object.freeze(['item', 'parcel', 'room', 'vehicle', 'docs', 'work', 'other']);
  var FALLBACK_OWN_SCREEN_CATS = Object.freeze({ item: true, work: true, other: true });
  var FALLBACK_MODES = Object.freeze(['quick', 'guided']);
  var MAX_GUIDED_STEPS = 5;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _categoryId = 'item';
  var _ownScreen = false;
  var _mode = 'quick';
  var _selectedStepIds = [];
  var _announcedDraftAt = null;
  var _pruningNow = false;

  var _elements = null;
  var _listeners = Object.create(null);
  var _unsubs = [];

  /* =========================================================================
   * 3. MODULE BRIDGES & SAFE HELPERS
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

  function getShell() {
    return root && root.LiveSealShell ? root.LiveSealShell : null;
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
    return function unsubscribeHome() {
      var list = _listeners[eventName];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  function getValidCategories() {
    var store = getStore();
    if (store && store.CONSTANTS && Array.isArray(store.CONSTANTS.CATEGORIES)) {
      return store.CONSTANTS.CATEGORIES;
    }
    return FALLBACK_CATEGORIES;
  }

  function categoryAllowsOwnScreen(catId) {
    var store = getStore();
    if (store && store.CONSTANTS && store.CONSTANTS.CATEGORY_META &&
        hasOwn(store.CONSTANTS.CATEGORY_META, catId)) {
      return Boolean(store.CONSTANTS.CATEGORY_META[catId].allowOwnScreenOption);
    }
    return Boolean(hasOwn(FALLBACK_OWN_SCREEN_CATS, catId) && FALLBACK_OWN_SCREEN_CATS[catId]);
  }

  function sanitizeTitle(raw) {
    var store = getStore();
    if (store && store.utils && typeof store.utils.sanitizeText === 'function') {
      return store.utils.sanitizeText(raw, 60);
    }
    return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  function queryElements() {
    var doc = root && root.document ? root.document : null;
    if (!doc || typeof doc.getElementById !== 'function') return null;
    return {
      doc: doc,
      view: doc.getElementById('view-home'),
      draftBanner: doc.getElementById('ls-home-draft-banner'),
      draftDismissBtn: doc.getElementById('ls-home-draft-dismiss'),
      catGrid: doc.getElementById('ls-home-cat-grid'),
      catTip: doc.getElementById('ls-home-cat-tip'),
      customTitle: doc.getElementById('ls-home-custom-title'),
      ownScreenRow: doc.getElementById('ls-home-own-screen-row'),
      ownScreenToggle: doc.getElementById('ls-home-own-screen-toggle'),
      modeToggle: doc.getElementById('ls-home-mode-toggle'),
      guidedBox: doc.getElementById('ls-home-guided-box'),
      stepsGrid: doc.getElementById('ls-home-steps-grid'),
      startBtn: doc.getElementById('ls-home-start-btn'),
      recentCount: doc.getElementById('ls-home-recent-count'),
      recentEmpty: doc.getElementById('ls-home-recent-empty'),
      recentList: doc.getElementById('ls-home-recent-list'),
      compareBtn: doc.getElementById('ls-home-compare-btn'),
      compareHint: doc.getElementById('ls-home-compare-hint')
    };
  }

  /* =========================================================================
   * 4. INLINE SVG ICON BUILDERS (ZERO EXTERNAL ASSETS, THIN-STROKE)
   * ========================================================================= */

  function createSvgEl(doc, tag, attrs) {
    var el = doc.createElementNS(SVG_NS, tag);
    var keys = Object.keys(attrs);
    for (var i = 0; i < keys.length; i++) {
      el.setAttribute(keys[i], String(attrs[keys[i]]));
    }
    return el;
  }

  function buildLockIcon(doc) {
    var svg = createSvgEl(doc, 'svg', {
      width: 20, height: 20, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl(doc, 'rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }));
    svg.appendChild(createSvgEl(doc, 'path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }));
    return svg;
  }

  function buildVideoIcon(doc) {
    var svg = createSvgEl(doc, 'svg', {
      width: 20, height: 20, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl(doc, 'rect', { x: 3, y: 5, width: 14, height: 14, rx: 2 }));
    svg.appendChild(createSvgEl(doc, 'polygon', { points: '17 10 22 7 22 17 17 14 17 10' }));
    return svg;
  }

  /* =========================================================================
   * 5. CATEGORY, OWN-SCREEN, MODE & GUIDED STEPS RENDERERS
   * ========================================================================= */

  function syncCategoryUI() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    if (_elements.catGrid) {
      var btns = _elements.catGrid.querySelectorAll('[data-cat]');
      for (var i = 0; i < btns.length; i++) {
        var isSel = btns[i].getAttribute('data-cat') === _categoryId;
        btns[i].classList.toggle('is-selected', isSel);
        btns[i].setAttribute('aria-checked', isSel ? 'true' : 'false');
        btns[i].setAttribute('tabindex', isSel ? '0' : '-1');
      }
    }

    var allowOwn = categoryAllowsOwnScreen(_categoryId);
    if (!allowOwn) {
      _ownScreen = false;
    }

    if (_elements.ownScreenRow) {
      _elements.ownScreenRow.hidden = !allowOwn;
    }
    if (_elements.ownScreenToggle) {
      _elements.ownScreenToggle.checked = Boolean(_ownScreen && allowOwn);
    }

    if (_elements.catTip) {
      var effectiveOwn = Boolean(_ownScreen && allowOwn);
      var tipKey = effectiveOwn ? 'cat.tip.own_screen' : ('cat.tip.' + _categoryId);
      _elements.catTip.setAttribute('data-i18n', tipKey);
      var i18n = getI18n();
      if (i18n && i18n.semantic && typeof i18n.semantic.getCategoryGuidance === 'function') {
        var info = i18n.semantic.getCategoryGuidance(_categoryId, effectiveOwn);
        _elements.catTip.textContent = info.shortTip;
      } else {
        _elements.catTip.textContent = tr(tipKey);
      }
    }
  }

  function syncModeUI() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    if (_elements.modeToggle) {
      var btns = _elements.modeToggle.querySelectorAll('[data-mode]');
      for (var i = 0; i < btns.length; i++) {
        var isAct = btns[i].getAttribute('data-mode') === _mode;
        btns[i].classList.toggle('is-active', isAct);
        btns[i].setAttribute('aria-checked', isAct ? 'true' : 'false');
      }
    }

    if (_elements.guidedBox) {
      _elements.guidedBox.hidden = (_mode !== 'guided');
    }

    if (_elements.stepsGrid) {
      var chips = _elements.stepsGrid.querySelectorAll('[data-step]');
      for (var j = 0; j < chips.length; j++) {
        var stId = chips[j].getAttribute('data-step');
        var isSel = _selectedStepIds.indexOf(stId) !== -1;
        chips[j].classList.toggle('is-selected', isSel);
        chips[j].setAttribute('aria-pressed', isSel ? 'true' : 'false');
      }
    }
  }

  function selectCategory(catId, opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var validCats = getValidCategories();
    if (validCats.indexOf(catId) === -1) return { ok: false, error: 'invalid_category' };

    var changed = _categoryId !== catId;
    _categoryId = catId;
    if (!categoryAllowsOwnScreen(_categoryId)) {
      _ownScreen = false;
    }

    syncCategoryUI();

    if (options.focusTitle && _categoryId === 'other' && _elements && _elements.customTitle) {
      try {
        _elements.customTitle.focus();
      } catch (_err) {
        /* ignore */
      }
    }

    if (options.speak !== false) {
      var voice = getVoice();
      if (voice && typeof voice.speakCategoryGuidance === 'function') {
        voice.speakCategoryGuidance(_categoryId, _ownScreen);
      }
    }

    emit('home:category_change', { categoryId: _categoryId, isOwnScreen: _ownScreen, changed: changed });
    return { ok: true, categoryId: _categoryId, isOwnScreen: _ownScreen };
  }

  function setOwnScreen(enabled, opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    _ownScreen = categoryAllowsOwnScreen(_categoryId) ? Boolean(enabled) : false;
    syncCategoryUI();

    if (options.speak !== false) {
      var voice = getVoice();
      if (voice && typeof voice.speakCategoryGuidance === 'function') {
        voice.speakCategoryGuidance(_categoryId, _ownScreen);
      }
    }
    return { ok: true, isOwnScreen: _ownScreen };
  }

  function selectMode(modeId) {
    if (FALLBACK_MODES.indexOf(modeId) === -1) return { ok: false, error: 'invalid_mode' };
    _mode = modeId;
    syncModeUI();
    emit('home:mode_change', { mode: _mode });
    return { ok: true, mode: _mode };
  }

  function toggleGuidedStep(stepId) {
    if (typeof stepId !== 'string' || !stepId) return { ok: false };
    var idx = _selectedStepIds.indexOf(stepId);
    if (idx !== -1) {
      _selectedStepIds.splice(idx, 1);
    } else {
      if (_selectedStepIds.length >= MAX_GUIDED_STEPS) {
        var shell = getShell();
        if (shell && typeof shell.showToast === 'function') {
          shell.showToast(tr('req.max_steps_hint'));
        }
        return { ok: false, error: 'max_steps_reached' };
      }
      _selectedStepIds.push(stepId);
    }
    syncModeUI();
    return { ok: true, stepIds: _selectedStepIds.slice() };
  }

  /* =========================================================================
   * 6. INTERRUPTED DRAFT RECOVERY BANNER & EXPIRY SYNC
   * ========================================================================= */

  function refreshDraftBanner(opts) {
    if (!_elements) _elements = queryElements();
    if (!_elements || !_elements.draftBanner) return false;

    var options = (opts && typeof opts === 'object') ? opts : {};
    var store = getStore();
    var draft = (store && store.drafts && typeof store.drafts.loadDraft === 'function')
      ? store.drafts.loadDraft()
      : null;

    var hasDraft = Boolean(draft);
    _elements.draftBanner.hidden = !hasDraft;

    if (hasDraft && options.announceVoice && draft.savedAt !== _announcedDraftAt) {
      _announcedDraftAt = draft.savedAt;
      var voice = getVoice();
      if (voice && typeof voice.alertWarning === 'function') {
        voice.alertWarning('camera_interrupted_return');
      }
    }
    return hasDraft;
  }

  function dismissDraftBanner() {
    var store = getStore();
    if (store && store.drafts && typeof store.drafts.clearDraft === 'function') {
      store.drafts.clearDraft();
    }
    _announcedDraftAt = null;
    if (_elements && _elements.draftBanner) {
      _elements.draftBanner.hidden = true;
    }
    emit('home:draft_dismissed', {});
  }

  function runSafeExpiryCheck() {
    if (_pruningNow) return;
    var store = getStore();
    if (!store || !store.lifecycle || typeof store.lifecycle.pruneExpiredMedia !== 'function') return;
    _pruningNow = true;
    try {
      var p = store.lifecycle.pruneExpiredMedia();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          _pruningNow = false;
        }, function () {
          _pruningNow = false;
        });
      } else {
        _pruningNow = false;
      }
    } catch (_err) {
      _pruningNow = false;
    }
  }

  /* =========================================================================
   * 7. RECENT PROOFS LIST & COMPARE ELIGIBILITY (PRIVACY-SAFE, ZERO XSS)
   * ========================================================================= */

  function buildProofListItem(doc, summary) {
    var i18n = getI18n();
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'ls-list-item' + (summary.locked ? ' is-locked' : '');
    btn.setAttribute('data-proof-id', summary.id);

    /* Thumbnail or safe icon */
    var thumbWrap = doc.createElement('div');
    thumbWrap.className = 'ls-list-thumb';
    if (summary.locked) {
      thumbWrap.appendChild(buildLockIcon(doc));
    } else if (summary.thumbnail) {
      var img = doc.createElement('img');
      img.src = summary.thumbnail;
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = function () {
        if (img.parentNode) img.parentNode.removeChild(img);
        thumbWrap.appendChild(buildVideoIcon(doc));
      };
      thumbWrap.appendChild(img);
    } else {
      thumbWrap.appendChild(buildVideoIcon(doc));
    }
    btn.appendChild(thumbWrap);

    var body = doc.createElement('div');
    body.className = 'ls-list-body';

    var topRow = doc.createElement('div');
    topRow.className = 'ls-list-top';

    var titleEl = doc.createElement('span');
    titleEl.className = 'ls-list-title';

    if (summary.locked) {
      /* Strict Privacy Rule: hide title, category, status, duration, and timestamp */
      titleEl.textContent = tr('home.locked_item_title');
      topRow.appendChild(titleEl);

      var lockBadge = doc.createElement('span');
      lockBadge.className = 'ls-pin-pill';
      lockBadge.textContent = tr('pin.enabled_badge');
      topRow.appendChild(lockBadge);

      var lockedSub = doc.createElement('div');
      lockedSub.className = 'ls-list-sub';

      var lockedCode = doc.createElement('span');
      lockedCode.className = 'ls-code-pill';
      lockedCode.textContent = summary.matchCode || '';
      lockedSub.appendChild(lockedCode);

      var lockedMeta = doc.createElement('span');
      lockedMeta.textContent = (i18n && i18n.semantic)
        ? i18n.semantic.getMediaStateLabel('locked')
        : tr('media_state.locked');
      lockedSub.appendChild(lockedMeta);

      body.appendChild(topRow);
      body.appendChild(lockedSub);
      btn.appendChild(body);
      return btn;
    }

    /* Unlocked Proof Card: Title + Colored Status Pill + Match Code + Duration + Time */
    var catLabel = (i18n && i18n.semantic)
      ? i18n.semantic.getCategoryLabel(summary.categoryId)
      : summary.categoryId;
    titleEl.textContent = summary.customTitle || catLabel;
    topRow.appendChild(titleEl);

    var statusPill = doc.createElement('span');
    statusPill.className = 'ls-status-pill';
    statusPill.setAttribute('data-status', summary.status || 'incomplete');
    statusPill.textContent = (i18n && i18n.semantic)
      ? i18n.semantic.getStatusInfo(summary.status).tag
      : tr('status.tag.' + (summary.status || 'incomplete'));
    topRow.appendChild(statusPill);

    var subRow = doc.createElement('div');
    subRow.className = 'ls-list-sub';

    var codePill = doc.createElement('span');
    codePill.className = 'ls-code-pill';
    codePill.textContent = summary.matchCode || '';
    subRow.appendChild(codePill);

    var durSpan = doc.createElement('span');
    durSpan.className = 'ls-time-mono';
    durSpan.textContent = (i18n && i18n.format)
      ? i18n.format.duration(summary.durationSec)
      : (String(summary.durationSec || 0) + 's');
    subRow.appendChild(durSpan);

    var timeSpan = doc.createElement('span');
    timeSpan.textContent = (i18n && i18n.format)
      ? i18n.format.dateTime(summary.createdAt)
      : '';
    subRow.appendChild(timeSpan);

    if (summary.status === 'decided' && summary.decision && summary.decision.outcome) {
      var decSpan = doc.createElement('span');
      decSpan.textContent = (i18n && i18n.semantic)
        ? i18n.semantic.getDecisionLabel(summary.decision.outcome)
        : tr('decision.' + summary.decision.outcome);
      subRow.appendChild(decSpan);
    }

    if (summary.mediaState === 'expired') {
      var expSpan = doc.createElement('span');
      expSpan.textContent = (i18n && i18n.semantic)
        ? i18n.semantic.getMediaStateLabel('expired')
        : tr('media_state.expired');
      subRow.appendChild(expSpan);
    }

    if (summary.pinEnabled) {
      var pinSpan = doc.createElement('span');
      pinSpan.className = 'ls-pin-pill';
      pinSpan.textContent = tr('pin.enabled_badge');
      subRow.appendChild(pinSpan);
    }

    body.appendChild(topRow);
    body.appendChild(subRow);
    btn.appendChild(body);
    return btn;
  }

  function refreshRecentProofs() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var store = getStore();
    var proofs = (store && store.proofs && typeof store.proofs.listProofs === 'function')
      ? store.proofs.listProofs()
      : [];

    if (_elements.recentCount) {
      _elements.recentCount.textContent = String(proofs.length);
    }

    if (_elements.recentEmpty) {
      _elements.recentEmpty.hidden = proofs.length > 0;
    }

    if (_elements.recentList) {
      var listEl = _elements.recentList;
      while (listEl.firstChild) {
        listEl.removeChild(listEl.firstChild);
      }

      if (proofs.length > 0 && store && store.proofs) {
        var frag = _elements.doc.createDocumentFragment();
        for (var i = 0; i < proofs.length; i++) {
          var summary = store.proofs.getProofSafeSummary(proofs[i]);
          if (summary) {
            frag.appendChild(buildProofListItem(_elements.doc, summary));
          }
        }
        listEl.appendChild(frag);
      }
    }

    /* Update Compare button eligibility (only >= 2 unlocked, non-expired proofs with frames) */
    var comparable = (store && store.proofs && typeof store.proofs.listComparableProofs === 'function')
      ? store.proofs.listComparableProofs()
      : [];
    var canCompare = comparable.length >= 2;

    if (_elements.compareBtn) {
      _elements.compareBtn.disabled = !canCompare;
    }
    if (_elements.compareHint) {
      _elements.compareHint.hidden = canCompare;
      _elements.compareHint.textContent = tr('home.compare_need_two');
    }
  }

  /* =========================================================================
   * 8. ACTIONS: BUILD CAPTURE CONFIG, START LIVE PROOF, OPEN PROOF & COMPARE
   * ========================================================================= */

  function getCaptureConfig() {
    var rawTitle = (_elements && _elements.customTitle) ? _elements.customTitle.value : '';
    var allowOwn = categoryAllowsOwnScreen(_categoryId);
    return {
      categoryId: _categoryId,
      customTitle: sanitizeTitle(rawTitle),
      isOwnScreen: Boolean(_ownScreen && allowOwn),
      mode: _mode,
      stepIds: _mode === 'guided' ? _selectedStepIds.slice() : [],
      customSteps: [],
      requestId: null
    };
  }

  function startCapture() {
    var shell = getShell();
    if (shell && typeof shell.isRecordingLocked === 'function' && shell.isRecordingLocked()) {
      shell.showToast(tr('cam.settings_locked'), { type: 'error' });
      return { ok: false, error: 'recording_locked' };
    }

    /* Gently warn if browser localStorage is nearly full before launching camera */
    var store = getStore();
    if (store && typeof store.getStorageHealth === 'function' && shell && typeof shell.showToast === 'function') {
      var health = store.getStorageHealth();
      if (health && health.status === 'full') {
        shell.showToast(tr('settings.storage_full', { percent: health.percentUsed }), { type: 'error' });
      }
    }

    var config = getCaptureConfig();
    if (root && root.LiveSealCamera && typeof root.LiveSealCamera.open === 'function') {
      emit('home:start_capture', { config: config, handled: true });
      return root.LiveSealCamera.open(config);
    }

    emit('home:start_capture', { config: config, handled: false });
    return { ok: true, config: config, cameraModuleLoaded: false };
  }

  function openProof(proofId) {
    if (!proofId) return { ok: false, error: 'invalid_id' };
    if (root && root.LiveSealResult && typeof root.LiveSealResult.openProof === 'function') {
      emit('home:open_proof', { proofId: proofId, handled: true });
      return root.LiveSealResult.openProof(proofId);
    }
    var shell = getShell();
    if (shell && typeof shell.navigate === 'function') {
      shell.navigate('result', { proofId: proofId }, { triggerVoice: false });
    }
    emit('home:open_proof', { proofId: proofId, handled: false });
    return { ok: true, proofId: proofId };
  }

  function openCompare() {
    var store = getStore();
    var shell = getShell();
    var comparable = (store && store.proofs && typeof store.proofs.listComparableProofs === 'function')
      ? store.proofs.listComparableProofs()
      : [];

    if (comparable.length < 2) {
      if (shell && typeof shell.showError === 'function') {
        shell.showError('need_two_proofs_compare');
      }
      return { ok: false, error: 'need_two_proofs_compare' };
    }

    if (root && root.LiveSealTools && typeof root.LiveSealTools.openCompare === 'function') {
      emit('home:open_compare', { handled: true });
      return root.LiveSealTools.openCompare();
    }

    if (shell && typeof shell.openSheet === 'function') {
      shell.openSheet('compare');
    }
    emit('home:open_compare', { handled: false });
    return { ok: true };
  }

  function resetCreateForm() {
    _categoryId = 'item';
    _ownScreen = false;
    _mode = 'quick';
    _selectedStepIds = [];
    if (_elements && _elements.customTitle) {
      _elements.customTitle.value = '';
    }
    syncCategoryUI();
    syncModeUI();
  }

  function refreshAll(opts) {
    runSafeExpiryCheck();
    syncCategoryUI();
    syncModeUI();
    refreshDraftBanner(opts);
    refreshRecentProofs();
  }

  /* =========================================================================
   * 9. DOM LISTENERS & MODULE SUBSCRIPTIONS
   * ========================================================================= */

  function bindOnce(el, eventName, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    var flag = 'data-ls-home-' + eventName;
    if (el.getAttribute(flag) === '1') return;
    el.setAttribute(flag, '1');
    el.addEventListener(eventName, handler);
  }

  function handleCategoryArrowKeys(evt) {
    if (!evt || !_elements || !_elements.catGrid) return;
    var key = evt.key;
    if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'ArrowDown' && key !== 'ArrowUp') return;
    var cats = getValidCategories();
    var idx = cats.indexOf(_categoryId);
    if (idx === -1) idx = 0;
    var delta = (key === 'ArrowRight' || key === 'ArrowDown') ? 1 : -1;
    var nextIdx = (idx + delta + cats.length) % cats.length;
    evt.preventDefault();
    selectCategory(cats[nextIdx]);
    var nextBtn = _elements.catGrid.querySelector('[data-cat="' + cats[nextIdx] + '"]');
    if (nextBtn && typeof nextBtn.focus === 'function') {
      try { nextBtn.focus(); } catch (_err) {}
    }
  }

  function attachDOMListeners() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    bindOnce(_elements.draftDismissBtn, 'click', function () {
      dismissDraftBanner();
    });

    bindOnce(_elements.catGrid, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-cat]') : null;
      if (!btn) return;
      var catId = btn.getAttribute('data-cat');
      selectCategory(catId, { focusTitle: catId === 'other' });
    });

    bindOnce(_elements.catGrid, 'keydown', handleCategoryArrowKeys);

    bindOnce(_elements.customTitle, 'keydown', function (evt) {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        try { _elements.customTitle.blur(); } catch (_err) {}
      }
    });

    bindOnce(_elements.ownScreenToggle, 'change', function () {
      setOwnScreen(Boolean(_elements.ownScreenToggle.checked));
    });

    bindOnce(_elements.modeToggle, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-mode]') : null;
      if (!btn) return;
      selectMode(btn.getAttribute('data-mode'));
    });

    bindOnce(_elements.stepsGrid, 'click', function (evt) {
      var chip = evt.target && evt.target.closest ? evt.target.closest('[data-step]') : null;
      if (!chip) return;
      toggleGuidedStep(chip.getAttribute('data-step'));
    });

    bindOnce(_elements.startBtn, 'click', function () {
      startCapture();
    });

    bindOnce(_elements.recentList, 'click', function (evt) {
      var item = evt.target && evt.target.closest ? evt.target.closest('[data-proof-id]') : null;
      if (!item) return;
      var pid = item.getAttribute('data-proof-id');
      if (pid) openProof(pid);
    });

    bindOnce(_elements.compareBtn, 'click', function () {
      openCompare();
    });
  }

  function attachSubscriptions() {
    if (_unsubs.length > 0) return;

    var store = getStore();
    if (store && typeof store.subscribe === 'function') {
      _unsubs.push(store.subscribe('proof:change', function () {
        refreshRecentProofs();
      }));
      _unsubs.push(store.subscribe('pin:lock_change', function () {
        refreshRecentProofs();
      }));
      _unsubs.push(store.subscribe('lang:change', function () {
        /* Non-destructive refresh: preserves typed customTitle & selections */
        syncCategoryUI();
        refreshRecentProofs();
      }));
      _unsubs.push(store.subscribe('state:change', function (payload) {
        if (payload && payload.action === 'reset_all') {
          resetCreateForm();
        }
        refreshDraftBanner();
        refreshRecentProofs();
      }));
    } else {
      var i18nOnly = getI18n();
      if (i18nOnly && typeof i18nOnly.onChange === 'function') {
        _unsubs.push(i18nOnly.onChange(function () {
          syncCategoryUI();
          refreshRecentProofs();
        }));
      }
    }

    var shell = getShell();
    if (shell && typeof shell.subscribe === 'function') {
      _unsubs.push(shell.subscribe('view:change', function (payload) {
        if (payload && payload.view === 'home') {
          refreshAll({ announceVoice: true });
        }
      }));
    }
  }

  function init() {
    if (_initialized) {
      attachDOMListeners();
      attachSubscriptions();
      refreshAll();
      return { ok: true, alreadyInitialized: true };
    }

    _initialized = true;
    _elements = queryElements();
    attachDOMListeners();
    attachSubscriptions();
    refreshAll();
    return { ok: true, alreadyInitialized: false };
  }

  /* Safe standalone bootstrap if opened before Chunk 13 (app.js) is added */
  if (root && root.document && typeof root.document.addEventListener === 'function') {
    var autoBootHome = function () {
      if (root.LiveSealApp && typeof root.LiveSealApp.init === 'function') return;
      if (!_initialized) init();
    };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () {
        setTimeout(autoBootHome, 110);
      });
    } else {
      setTimeout(autoBootHome, 110);
    }
  }

  /* =========================================================================
   * 10. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 8..14)
   * ========================================================================= */

  return {
    init: init,
    subscribe: subscribe,
    selectCategory: selectCategory,
    setOwnScreen: setOwnScreen,
    selectMode: selectMode,
    toggleGuidedStep: toggleGuidedStep,
    getCaptureConfig: getCaptureConfig,
    startCapture: startCapture,
    openProof: openProof,
    openCompare: openCompare,
    refreshDraftBanner: refreshDraftBanner,
    dismissDraftBanner: dismissDraftBanner,
    refreshRecentProofs: refreshRecentProofs,
    refreshAll: refreshAll,
    resetCreateForm: resetCreateForm
  };
}));
