/**
 * LiveSeal — Chunk 12: Request Proof (2 Separate Links + Live Sensitive Filter)
 *                      & Case Folders (List, Detail, Honest Counts & Two-Layer PIN)
 * Target path in repository: liveseal/js/request-folder.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Request Proof (#view-request): all 7 categories, optional title, up to 5 checklist
 *   + custom steps, live multi-language sensitive-word warning (OTP/password/PIN/bank/
 *   Aadhaar/PAN/UPI), 7/14/30 days + Unlimited/2/5 Max Views ("whichever finishes first"),
 *   optional hashed 6-digit incoming PIN, working 2 Separate Links card (Sender Link vs
 *   Private Buyer Key Link) with Copy & Open Test shortcuts, and Recent Requests list.
 * - Case Folders (#view-folders + #view-folder-detail): tapping a folder ALWAYS opens
 *   its full list view (never jumps straight to one proof), displays honest per-status
 *   counts (e.g. "2 Live • 1 Adhoora"), enforces strict two-layer PIN isolation
 *   (unlocking a folder NEVER unlocks individually PIN-locked proofs inside), preserves
 *   proofs when a folder is deleted, and supports dual-mode Folder/Proof Picker modal.
 * - 100% XSS-safe DOM construction (zero innerHTML) and non-destructive language switch.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealRequestFolder = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS
   * ========================================================================= */

  var MAX_STEPS = 5;
  var PIN_LENGTH = 6;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _elements = null;
  var _listeners = Object.create(null);
  var _unsubs = [];

  /* Request Proof form state */
  var _reqCat = 'item';
  var _reqStepIds = [];
  var _reqCustomSteps = [];
  var _reqDays = 7;
  var _reqMaxViews = null;
  var _wasSensitiveFlagged = false;
  var _activeGeneratedReqId = null;

  /* Case Folder Detail state */
  var _currentFolderId = null;

  /* Dual-mode Picker Modal state: { mode: 'folder_for_proof' | 'proof_for_folder', targetId: string } */
  var _pickerCtx = null;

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

  function getCrypto() {
    return root && root.LiveSealCryptoQR ? root.LiveSealCryptoQR : null;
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

  function formatDur(sec) {
    var i18n = getI18n();
    if (i18n && i18n.format && typeof i18n.format.duration === 'function') {
      return i18n.format.duration(sec);
    }
    var total = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(total / 60);
    var s = total % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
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
    return function unsubscribeRequestFolder() {
      var list = _listeners[eventName];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  function clearChildren(el) {
    if (!el) return;
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function sanitizeText(raw, maxLen) {
    var store = getStore();
    if (store && store.utils && typeof store.utils.sanitizeText === 'function') {
      return store.utils.sanitizeText(raw, maxLen);
    }
    return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, maxLen || 60);
  }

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

  function buildFolderIcon(doc) {
    var svg = createSvgEl(doc, 'svg', {
      width: 20, height: 20, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl(doc, 'path', { d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z' }));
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

  function buildLinkIcon(doc) {
    var svg = createSvgEl(doc, 'svg', {
      width: 20, height: 20, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl(doc, 'path', { d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71' }));
    svg.appendChild(createSvgEl(doc, 'path', { d: 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' }));
    return svg;
  }

  function queryElements() {
    var doc = root && root.document ? root.document : null;
    if (!doc || typeof doc.getElementById !== 'function') return null;
    var pickerSheet = doc.getElementById('ls-sheet-folder-picker');
    return {
      doc: doc,

      /* Request Proof View */
      reqCatGrid: doc.getElementById('ls-req-cat-grid'),
      reqCustomTitle: doc.getElementById('ls-req-custom-title'),
      reqStepsGrid: doc.getElementById('ls-req-steps-grid'),
      reqCustomStepInput: doc.getElementById('ls-req-custom-step-input'),
      reqAddStepBtn: doc.getElementById('ls-req-add-step-btn'),
      reqCustomStepsList: doc.getElementById('ls-req-custom-steps-list'),
      reqNote: doc.getElementById('ls-req-note'),
      reqSensitiveWarn: doc.getElementById('ls-req-sensitive-warn'),
      reqSensitiveText: doc.getElementById('ls-req-sensitive-text'),
      reqDaysGroup: doc.getElementById('ls-req-days-group'),
      reqViewsGroup: doc.getElementById('ls-req-views-group'),
      reqPin: doc.getElementById('ls-req-pin'),
      reqPinErr: doc.getElementById('ls-req-pin-err'),
      reqCreateBtn: doc.getElementById('ls-req-create-btn'),
      reqGeneratedCard: doc.getElementById('ls-req-generated-card'),
      reqGenCode: doc.getElementById('ls-req-gen-code'),
      reqSenderUrl: doc.getElementById('ls-req-sender-url'),
      reqCopySender: doc.getElementById('ls-req-copy-sender'),
      reqOpenSender: doc.getElementById('ls-req-open-sender'),
      reqBuyerUrl: doc.getElementById('ls-req-buyer-url'),
      reqCopyBuyer: doc.getElementById('ls-req-copy-buyer'),
      reqOpenBuyer: doc.getElementById('ls-req-open-buyer'),
      reqRecentCount: doc.getElementById('ls-req-recent-count'),
      reqRecentEmpty: doc.getElementById('ls-req-recent-empty'),
      reqRecentList: doc.getElementById('ls-req-recent-list'),

      /* Case Folders List View */
      folderNewToggle: doc.getElementById('ls-folder-new-toggle'),
      folderCreateCard: doc.getElementById('ls-folder-create-card'),
      folderNameInput: doc.getElementById('ls-folder-name-input'),
      folderPinInput: doc.getElementById('ls-folder-pin-input'),
      folderCreateErr: doc.getElementById('ls-folder-create-err'),
      folderCreateSave: doc.getElementById('ls-folder-create-save'),
      folderCreateCancel: doc.getElementById('ls-folder-create-cancel'),
      foldersEmpty: doc.getElementById('ls-folders-empty'),
      foldersList: doc.getElementById('ls-folders-list'),

      /* Case Folder Detail View */
      folderDetailBack: doc.getElementById('ls-folder-detail-back'),
      folderDetailCode: doc.getElementById('ls-folder-detail-code'),
      folderDetailName: doc.getElementById('ls-folder-detail-name'),
      folderDetailPinPill: doc.getElementById('ls-folder-detail-pin-pill'),
      folderDetailCounts: doc.getElementById('ls-folder-detail-counts'),
      folderDetailAddProof: doc.getElementById('ls-folder-detail-add-proof'),
      folderDetailShare: doc.getElementById('ls-folder-detail-share'),
      folderDetailPin: doc.getElementById('ls-folder-detail-pin'),
      folderDetailDelete: doc.getElementById('ls-folder-detail-delete'),
      folderDetailEmpty: doc.getElementById('ls-folder-detail-empty'),
      folderDetailList: doc.getElementById('ls-folder-detail-list'),

      /* Folder / Proof Picker Modal */
      pickerSheet: pickerSheet,
      pickerTitle: pickerSheet ? pickerSheet.querySelector('.ls-sheet-title') : null,
      pickerList: doc.getElementById('ls-folder-picker-list'),
      pickerEmpty: doc.getElementById('ls-folder-picker-empty')
    };
  }

  /* =========================================================================
   * 4. PART A: REQUEST PROOF (2 SEPARATE LINKS + LIVE SENSITIVE FILTER)
   * ========================================================================= */

  function syncRequestFormUI() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var i, btns;
    if (_elements.reqCatGrid) {
      btns = _elements.reqCatGrid.querySelectorAll('[data-cat]');
      for (i = 0; i < btns.length; i++) {
        var isSel = btns[i].getAttribute('data-cat') === _reqCat;
        btns[i].classList.toggle('is-selected', isSel);
        btns[i].setAttribute('aria-checked', isSel ? 'true' : 'false');
      }
    }

    if (_elements.reqStepsGrid) {
      btns = _elements.reqStepsGrid.querySelectorAll('[data-step]');
      for (i = 0; i < btns.length; i++) {
        var st = btns[i].getAttribute('data-step');
        var sel = _reqStepIds.indexOf(st) !== -1;
        btns[i].classList.toggle('is-selected', sel);
        btns[i].setAttribute('aria-pressed', sel ? 'true' : 'false');
      }
    }

    if (_elements.reqCustomStepsList) {
      clearChildren(_elements.reqCustomStepsList);
      var frag = _elements.doc.createDocumentFragment();
      for (i = 0; i < _reqCustomSteps.length; i++) {
        var chip = _elements.doc.createElement('button');
        chip.type = 'button';
        chip.className = 'ls-chip is-selected';
        chip.setAttribute('data-remove-custom-step', String(i));
        chip.textContent = _reqCustomSteps[i] + ' ×';
        frag.appendChild(chip);
      }
      _elements.reqCustomStepsList.appendChild(frag);
    }

    if (_elements.reqDaysGroup) {
      btns = _elements.reqDaysGroup.querySelectorAll('[data-days]');
      for (i = 0; i < btns.length; i++) {
        var dAct = Number(btns[i].getAttribute('data-days')) === _reqDays;
        btns[i].classList.toggle('is-active', dAct);
        btns[i].setAttribute('aria-checked', dAct ? 'true' : 'false');
      }
    }

    if (_elements.reqViewsGroup) {
      btns = _elements.reqViewsGroup.querySelectorAll('[data-views]');
      var curV = _reqMaxViews === null ? '' : String(_reqMaxViews);
      for (i = 0; i < btns.length; i++) {
        var vAct = btns[i].getAttribute('data-views') === curV;
        btns[i].classList.toggle('is-active', vAct);
        btns[i].setAttribute('aria-checked', vAct ? 'true' : 'false');
      }
    }
  }

  function scanRequestFormLive(opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var cryptoQR = getCrypto();
    var titleVal = (_elements && _elements.reqCustomTitle) ? _elements.reqCustomTitle.value : '';
    var noteVal = (_elements && _elements.reqNote) ? _elements.reqNote.value : '';
    var pendingStep = (_elements && _elements.reqCustomStepInput) ? _elements.reqCustomStepInput.value : '';
    var allSteps = _reqCustomSteps.slice();
    if (pendingStep && pendingStep.trim()) allSteps.push(pendingStep.trim());

    var scan = (cryptoQR && cryptoQR.sensitive && typeof cryptoQR.sensitive.scanRequestPayload === 'function')
      ? cryptoQR.sensitive.scanRequestPayload({
          customTitle: titleVal,
          customNote: noteVal,
          customSteps: allSteps
        })
      : { flagged: false, matches: [] };

    if (_elements && _elements.reqSensitiveWarn && _elements.reqSensitiveText) {
      _elements.reqSensitiveWarn.hidden = !scan.flagged;
      if (scan.flagged) {
        _elements.reqSensitiveText.textContent = tr('req.sensitive_live_warn', {
          words: scan.matches.join(', ')
        });
      } else {
        _elements.reqSensitiveText.textContent = '';
      }
    }

    if (scan.flagged && !_wasSensitiveFlagged && options.speak !== false) {
      var voice = getVoice();
      if (voice && typeof voice.speakCritical === 'function') {
        voice.speakCritical('request_sensitive_warning');
      }
    }
    _wasSensitiveFlagged = Boolean(scan.flagged);
    return scan;
  }

  function setReqPinError(msg) {
    if (!_elements || !_elements.reqPinErr) return;
    var text = msg ? String(msg) : '';
    _elements.reqPinErr.textContent = text;
    _elements.reqPinErr.hidden = !text;
  }

  function showGeneratedRequestCard(req, opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var store = getStore();
    if (!_elements || !req || !store || !store.utils) return;

    _activeGeneratedReqId = req.id;
    var senderUrl = store.utils.buildSenderRequestLink(req.id, req.senderToken) || '';
    var buyerUrl = store.utils.buildBuyerRequestLink(req.id, req.buyerKey) || '';

    if (_elements.reqGenCode) _elements.reqGenCode.textContent = req.matchCode || 'LS----';
    if (_elements.reqSenderUrl) _elements.reqSenderUrl.value = senderUrl;
    if (_elements.reqBuyerUrl) _elements.reqBuyerUrl.value = buyerUrl;
    if (_elements.reqGeneratedCard) {
      _elements.reqGeneratedCard.hidden = false;
      if (options.scroll && typeof _elements.reqGeneratedCard.scrollIntoView === 'function') {
        try {
          _elements.reqGeneratedCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch (_err) {}
      }
    }
  }

  function resetRequestFormInputs() {
    _reqCat = 'item';
    _reqStepIds = [];
    _reqCustomSteps = [];
    _reqDays = 7;
    _reqMaxViews = null;
    _wasSensitiveFlagged = false;

    if (_elements) {
      if (_elements.reqCustomTitle) _elements.reqCustomTitle.value = '';
      if (_elements.reqCustomStepInput) _elements.reqCustomStepInput.value = '';
      if (_elements.reqNote) _elements.reqNote.value = '';
      if (_elements.reqPin) _elements.reqPin.value = '';
      if (_elements.reqSensitiveWarn) _elements.reqSensitiveWarn.hidden = true;
    }
    setReqPinError('');
    syncRequestFormUI();
  }

  function handleAddCustomStep() {
    if (!_elements || !_elements.reqCustomStepInput) return;
    var shell = getShell();
    var text = sanitizeText(_elements.reqCustomStepInput.value, 60);
    if (!text) return;

    if ((_reqStepIds.length + _reqCustomSteps.length) >= MAX_STEPS) {
      if (shell && shell.showToast) shell.showToast(tr('req.max_steps_hint'));
      return;
    }
    if (_reqCustomSteps.indexOf(text) === -1) {
      _reqCustomSteps.push(text);
    }
    _elements.reqCustomStepInput.value = '';
    syncRequestFormUI();
    scanRequestFormLive({ speak: true });
  }

  function handleCreateRequest() {
    var store = getStore();
    var cryptoQR = getCrypto();
    var shell = getShell();
    var i18n = getI18n();
    if (!store || !store.requests) return;

    /* Validate optional 6-digit PIN */
    var rawPin = (_elements && _elements.reqPin) ? String(_elements.reqPin.value || '').replace(/\D/g, '') : '';
    var defaultPinMeta = null;
    if (rawPin.length > 0) {
      if (!cryptoQR || !cryptoQR.pin) {
        setReqPinError(tr('err.unknown_error'));
        return;
      }
      var hashed = cryptoQR.pin.hashPin(rawPin);
      if (!hashed || !hashed.ok || !hashed.pinMeta) {
        var pErr = (hashed && hashed.error) || 'pin_must_be_6_digits';
        setReqPinError((i18n && i18n.semantic) ? i18n.semantic.getErrorText(pErr) : tr('err.' + pErr));
        return;
      }
      defaultPinMeta = hashed.pinMeta;
    }
    setReqPinError('');

    if (_elements && _elements.reqCustomStepInput) {
      var pendingStep = sanitizeText(_elements.reqCustomStepInput.value, 60);
      if (pendingStep && (_reqStepIds.length + _reqCustomSteps.length) < MAX_STEPS &&
          _reqCustomSteps.indexOf(pendingStep) === -1) {
        _reqCustomSteps.push(pendingStep);
        _elements.reqCustomStepInput.value = '';
      }
    }

    var titleVal = sanitizeText(_elements && _elements.reqCustomTitle ? _elements.reqCustomTitle.value : '', 60);
    var noteVal = sanitizeText(_elements && _elements.reqNote ? _elements.reqNote.value : '', 240);
    var scan = scanRequestFormLive({ speak: false });

    var res = store.requests.createRequest({
      categoryId: _reqCat,
      customTitle: titleVal,
      stepIds: _reqStepIds.slice(),
      customSteps: _reqCustomSteps.slice(),
      customNote: noteVal,
      sensitiveFlag: Boolean(scan.flagged),
      sensitiveMatches: scan.matches || [],
      retentionDays: _reqDays,
      maxViews: _reqMaxViews,
      defaultPin: defaultPinMeta
    });

    /* Immediately wipe PIN field */
    if (_elements && _elements.reqPin) _elements.reqPin.value = '';

    if (!res || !res.ok || !res.request) {
      if (shell && shell.showError) shell.showError((res && res.error) || 'request_normalization_failed');
      return;
    }

    var req = res.request;
    resetRequestFormInputs();
    showGeneratedRequestCard(req, { scroll: true });
    refreshRecentRequests();

    var voice = getVoice();
    if (voice && typeof voice.speak === 'function') {
      voice.speak('request_links_ready');
    }

    emit('request:created', { request: req });
  }

  function renderRequestListItem(doc, req) {
    var i18n = getI18n();
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'ls-list-item';
    btn.setAttribute('data-req-id', req.id);

    var thumb = doc.createElement('div');
    thumb.className = 'ls-list-thumb';
    thumb.appendChild(buildLinkIcon(doc));
    btn.appendChild(thumb);

    var body = doc.createElement('div');
    body.className = 'ls-list-body';

    var topRow = doc.createElement('div');
    topRow.className = 'ls-list-top';

    var title = doc.createElement('span');
    title.className = 'ls-list-title';
    var catLbl = (i18n && i18n.semantic)
      ? i18n.semantic.getCategoryLabel(req.categoryId)
      : tr('cat.' + req.categoryId);
    title.textContent = req.customTitle || catLbl;
    topRow.appendChild(title);

    var pill = doc.createElement('span');
    pill.className = 'ls-status-pill';
    var pillStatus = req.status === 'fulfilled'
      ? 'live'
      : (req.status === 'flagged_suspicious' ? 'changed' : (req.status === 'cancelled' ? 'offline' : 'decided'));
    pill.setAttribute('data-status', pillStatus);
    pill.textContent = (i18n && i18n.semantic)
      ? i18n.semantic.getRequestStatusLabel(req.status)
      : tr('req.status.' + req.status);
    topRow.appendChild(pill);

    var sub = doc.createElement('div');
    sub.className = 'ls-list-sub';

    var code = doc.createElement('span');
    code.className = 'ls-code-pill';
    code.textContent = req.matchCode || '';
    sub.appendChild(code);

    var daysTxt = tr('retention.days_label', { days: (req.retention && req.retention.days) || 7 });
    var viewsTxt = (req.retention && req.retention.maxViews !== null && req.retention.maxViews !== undefined)
      ? tr('retention.views_count', { count: req.retention.maxViews })
      : tr('retention.views_unlimited');
    var retSpan = doc.createElement('span');
    retSpan.textContent = daysTxt + ' • ' + viewsTxt;
    sub.appendChild(retSpan);

    if (req.defaultPin && req.defaultPin.enabled) {
      var pinPill = doc.createElement('span');
      pinPill.className = 'ls-pin-pill';
      pinPill.textContent = tr('pin.enabled_badge');
      sub.appendChild(pinPill);
    }

    body.appendChild(topRow);
    body.appendChild(sub);
    btn.appendChild(body);
    return btn;
  }

  function refreshRecentRequests() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var store = getStore();
    var list = (store && store.requests && typeof store.requests.listRequests === 'function')
      ? store.requests.listRequests()
      : [];

    if (_elements.reqRecentCount) _elements.reqRecentCount.textContent = String(list.length);
    if (_elements.reqRecentEmpty) _elements.reqRecentEmpty.hidden = list.length > 0;

    if (_elements.reqRecentList) {
      clearChildren(_elements.reqRecentList);
      if (list.length > 0) {
        var frag = _elements.doc.createDocumentFragment();
        for (var i = 0; i < list.length; i++) {
          frag.appendChild(renderRequestListItem(_elements.doc, list[i]));
        }
        _elements.reqRecentList.appendChild(frag);
      }
    }

    if (_activeGeneratedReqId && store && store.requests) {
      var activeReq = store.requests.getRequest(_activeGeneratedReqId);
      if (activeReq) {
        showGeneratedRequestCard(activeReq, { scroll: false });
      } else {
        _activeGeneratedReqId = null;
        if (_elements.reqGeneratedCard) _elements.reqGeneratedCard.hidden = true;
      }
    }
  }

  /* Deep-link & test launchers for Sender Link & Private Buyer Key Link */
  function openSenderLink(reqId, senderToken) {
    if (!_initialized) init();
    var store = getStore();
    var shell = getShell();
    if (!store || !store.requests) return { ok: false, error: 'request_not_found' };

    var req = store.requests.getRequestBySenderToken(reqId, senderToken);
    if (!req) {
      if (shell && shell.showError) shell.showError('link_not_found');
      return { ok: false, error: 'link_not_found' };
    }
    if (req.status === 'flagged_suspicious') {
      if (shell && shell.showError) shell.showError('request_flagged_suspicious');
      return { ok: false, error: 'request_flagged_suspicious' };
    }
    if (req.status === 'cancelled') {
      if (shell && shell.showError) shell.showError('request_cancelled');
      return { ok: false, error: 'request_cancelled' };
    }

    if (root && root.LiveSealCamera && typeof root.LiveSealCamera.open === 'function') {
      return root.LiveSealCamera.open({ request: req, requestId: req.id });
    }
    return { ok: false, error: 'camera_unavailable' };
  }

  function openBuyerLink(reqId, buyerKey) {
    if (!_initialized) init();
    var store = getStore();
    var shell = getShell();
    if (!store || !store.requests) return { ok: false, error: 'request_not_found' };

    var req = store.requests.getRequestByBuyerKey(reqId, buyerKey);
    if (!req) {
      if (shell && shell.showError) shell.showError('invalid_buyer_key');
      return { ok: false, error: 'invalid_buyer_key' };
    }
    if (req.status === 'flagged_suspicious') {
      if (shell && shell.showError) shell.showError('request_flagged_suspicious');
      return { ok: false, error: 'request_flagged_suspicious' };
    }
    if (req.status === 'cancelled') {
      if (shell && shell.showError) shell.showError('request_cancelled');
      return { ok: false, error: 'request_cancelled' };
    }

    if (!req.linkedProofId) {
      if (shell && shell.showToast) shell.showToast(tr('req.waiting_proof'));
      return { ok: true, waiting: true, requestId: req.id };
    }

    if (root && root.LiveSealResult && typeof root.LiveSealResult.openProof === 'function') {
      return root.LiveSealResult.openProof(req.linkedProofId, {
        buyerKey: req.buyerKey,
        countView: false
      });
    }
    if (shell && typeof shell.navigate === 'function') {
      shell.navigate('result', { proofId: req.linkedProofId, buyerKey: req.buyerKey }, { triggerVoice: false });
    }
    return { ok: true, proofId: req.linkedProofId };
  }

  /* =========================================================================
   * 5. PART B: CASE FOLDERS LIST, DETAIL VIEW & TWO-LAYER PIN ISOLATION
   * ========================================================================= */

  function setFolderCreateError(msg) {
    if (!_elements || !_elements.folderCreateErr) return;
    var text = msg ? String(msg) : '';
    _elements.folderCreateErr.textContent = text;
    _elements.folderCreateErr.hidden = !text;
  }

  function toggleFolderCreateCard(show) {
    if (!_elements || !_elements.folderCreateCard) return;
    var shouldShow = typeof show === 'boolean' ? show : _elements.folderCreateCard.hidden;
    _elements.folderCreateCard.hidden = !shouldShow;
    setFolderCreateError('');
    if (!shouldShow) {
      if (_elements.folderNameInput) _elements.folderNameInput.value = '';
      if (_elements.folderPinInput) _elements.folderPinInput.value = '';
    } else if (_elements.folderNameInput) {
      setTimeout(function () {
        try { _elements.folderNameInput.focus(); } catch (_e) {}
      }, 30);
    }
  }

  function handleSaveNewFolder() {
    var store = getStore();
    var cryptoQR = getCrypto();
    var shell = getShell();
    var i18n = getI18n();
    if (!store || !store.folders || !_elements) return;

    var name = sanitizeText(_elements.folderNameInput ? _elements.folderNameInput.value : '', 60);
    if (!name) {
      setFolderCreateError(tr('err.folder_name_required'));
      return;
    }

    var rawPin = _elements.folderPinInput ? String(_elements.folderPinInput.value || '').replace(/\D/g, '') : '';
    var pinMeta = null;
    if (rawPin.length > 0) {
      if (!cryptoQR || !cryptoQR.pin) {
        setFolderCreateError(tr('err.unknown_error'));
        return;
      }
      var hashed = cryptoQR.pin.hashPin(rawPin);
      if (!hashed || !hashed.ok || !hashed.pinMeta) {
        var pErr = (hashed && hashed.error) || 'pin_must_be_6_digits';
        setFolderCreateError((i18n && i18n.semantic) ? i18n.semantic.getErrorText(pErr) : tr('err.' + pErr));
        return;
      }
      pinMeta = hashed.pinMeta;
    }

    var res = store.folders.createFolder({ name: name, pin: pinMeta });
    if (_elements.folderPinInput) _elements.folderPinInput.value = '';

    if (!res || !res.ok || !res.folder) {
      var errCode = (res && res.error) || 'folder_normalization_failed';
      setFolderCreateError((i18n && i18n.semantic) ? i18n.semantic.getErrorText(errCode) : tr('err.' + errCode));
      return;
    }

    /* Keep creator unlocked in RAM if they just set a PIN */
    if (pinMeta && store.pinSecurity && typeof store.pinSecurity.unlockInSession === 'function') {
      store.pinSecurity.unlockInSession('folder', res.folder.id);
    }

    toggleFolderCreateCard(false);
    refreshFoldersList();
    if (shell && shell.showSuccess) shell.showSuccess('folder.created_toast');
    emit('folder:created', { folder: res.folder });
  }

  function buildFolderCard(doc, safeView) {
    var i18n = getI18n();
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'ls-list-item' + (safeView.locked ? ' is-locked' : '');
    btn.setAttribute('data-folder-id', safeView.id);

    var thumb = doc.createElement('div');
    thumb.className = 'ls-list-thumb';
    thumb.appendChild(safeView.locked ? buildLockIcon(doc) : buildFolderIcon(doc));
    btn.appendChild(thumb);

    var body = doc.createElement('div');
    body.className = 'ls-list-body';

    var topRow = doc.createElement('div');
    topRow.className = 'ls-list-top';

    var title = doc.createElement('span');
    title.className = 'ls-list-title';
    title.textContent = safeView.locked ? tr('folder.locked_title') : (safeView.name || tr('folder.title'));
    topRow.appendChild(title);

    if (safeView.pinEnabled) {
      var pinPill = doc.createElement('span');
      pinPill.className = 'ls-pin-pill';
      pinPill.textContent = tr('pin.enabled_badge');
      topRow.appendChild(pinPill);
    }

    var sub = doc.createElement('div');
    sub.className = 'ls-list-sub';

    var codePill = doc.createElement('span');
    codePill.className = 'ls-code-pill';
    codePill.textContent = safeView.matchCode || '';
    sub.appendChild(codePill);

    var countsSpan = doc.createElement('span');
    if (safeView.locked) {
      countsSpan.textContent = tr('folder.items_count', { count: safeView.itemCount || 0 });
    } else {
      countsSpan.textContent = (i18n && i18n.semantic)
        ? i18n.semantic.getFolderCountsText(safeView.summary)
        : tr('folder.items_count', { count: safeView.itemCount || 0 });
    }
    sub.appendChild(countsSpan);

    body.appendChild(topRow);
    body.appendChild(sub);
    btn.appendChild(body);
    return btn;
  }

  function refreshFoldersList() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var store = getStore();
    var folders = (store && store.folders && typeof store.folders.listFolders === 'function')
      ? store.folders.listFolders()
      : [];

    if (_elements.foldersEmpty) _elements.foldersEmpty.hidden = folders.length > 0;

    if (_elements.foldersList) {
      clearChildren(_elements.foldersList);
      if (folders.length > 0 && store && store.folders) {
        var frag = _elements.doc.createDocumentFragment();
        for (var i = 0; i < folders.length; i++) {
          var safeView = store.folders.getFolderSafeView(folders[i].id);
          if (safeView) {
            frag.appendChild(buildFolderCard(_elements.doc, safeView));
          }
        }
        _elements.foldersList.appendChild(frag);
      }
    }
  }

  /* Clear folder detail DOM immediately for privacy when locked/deleted */
  function clearFolderDetailDOM() {
    if (!_elements) return;
    if (_elements.folderDetailCode) _elements.folderDetailCode.textContent = 'LS----';
    if (_elements.folderDetailName) _elements.folderDetailName.textContent = '';
    if (_elements.folderDetailCounts) _elements.folderDetailCounts.textContent = '';
    if (_elements.folderDetailPinPill) _elements.folderDetailPinPill.hidden = true;
    clearChildren(_elements.folderDetailList);
  }

  function buildFolderProofRow(doc, summary) {
    var i18n = getI18n();
    var row = doc.createElement('div');
    row.className = 'ls-folder-pick-row';

    var openBtn = doc.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'ls-list-item' + (summary.locked ? ' is-locked' : '');
    openBtn.style.border = '0';
    openBtn.style.padding = '0';
    openBtn.style.background = 'transparent';
    openBtn.setAttribute('data-open-proof-id', summary.id);

    var thumb = doc.createElement('div');
    thumb.className = 'ls-list-thumb';
    if (summary.locked) {
      thumb.appendChild(buildLockIcon(doc));
    } else if (summary.thumbnail) {
      var img = doc.createElement('img');
      img.src = summary.thumbnail;
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = function () {
        if (img.parentNode) img.parentNode.removeChild(img);
        thumb.appendChild(buildVideoIcon(doc));
      };
      thumb.appendChild(img);
    } else {
      thumb.appendChild(buildVideoIcon(doc));
    }
    openBtn.appendChild(thumb);

    var body = doc.createElement('div');
    body.className = 'ls-list-body';

    var topRow = doc.createElement('div');
    topRow.className = 'ls-list-top';

    var title = doc.createElement('span');
    title.className = 'ls-list-title';

    if (summary.locked) {
      /* Two-Layer PIN Rule: locked proof inside unlocked folder stays 100% private! */
      title.textContent = tr('home.locked_item_title');
      topRow.appendChild(title);

      var pBadge = doc.createElement('span');
      pBadge.className = 'ls-pin-pill';
      pBadge.textContent = tr('pin.enabled_badge');
      topRow.appendChild(pBadge);

      var lSub = doc.createElement('div');
      lSub.className = 'ls-list-sub';

      var lCode = doc.createElement('span');
      lCode.className = 'ls-code-pill';
      lCode.textContent = summary.matchCode || '';
      lSub.appendChild(lCode);

      var lMeta = doc.createElement('span');
      lMeta.textContent = (i18n && i18n.semantic)
        ? i18n.semantic.getMediaStateLabel('locked')
        : tr('media_state.locked');
      lSub.appendChild(lMeta);

      body.appendChild(topRow);
      body.appendChild(lSub);
    } else {
      var catLbl = (i18n && i18n.semantic)
        ? i18n.semantic.getCategoryLabel(summary.categoryId)
        : tr('cat.' + summary.categoryId);
      title.textContent = summary.customTitle || catLbl;
      topRow.appendChild(title);

      var stPill = doc.createElement('span');
      stPill.className = 'ls-status-pill';
      stPill.setAttribute('data-status', summary.status || 'incomplete');
      stPill.textContent = (i18n && i18n.semantic)
        ? i18n.semantic.getStatusInfo(summary.status).tag
        : tr('status.tag.' + (summary.status || 'incomplete'));
      topRow.appendChild(stPill);

      var sub = doc.createElement('div');
      sub.className = 'ls-list-sub';

      var cPill = doc.createElement('span');
      cPill.className = 'ls-code-pill';
      cPill.textContent = summary.matchCode || '';
      sub.appendChild(cPill);

      var durEl = doc.createElement('span');
      durEl.className = 'ls-time-mono';
      durEl.textContent = formatDur(summary.durationSec);
      sub.appendChild(durEl);

      if (summary.mediaState === 'expired') {
        var expEl = doc.createElement('span');
        expEl.textContent = (i18n && i18n.semantic)
          ? i18n.semantic.getMediaStateLabel('expired')
          : tr('media_state.expired');
        sub.appendChild(expEl);
      }

      body.appendChild(topRow);
      body.appendChild(sub);
    }

    openBtn.appendChild(body);
    row.appendChild(openBtn);

    var removeBtn = doc.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'ls-mini-btn';
    removeBtn.setAttribute('data-remove-proof-id', summary.id);
    removeBtn.textContent = tr('action.remove');
    row.appendChild(removeBtn);

    return row;
  }

  function renderFolderDetail(safeView) {
    if (!_elements || !safeView || safeView.locked) return;
    var i18n = getI18n();

    if (_elements.folderDetailCode) _elements.folderDetailCode.textContent = safeView.matchCode || 'LS----';
    if (_elements.folderDetailName) _elements.folderDetailName.textContent = safeView.name || tr('folder.title');
    if (_elements.folderDetailPinPill) _elements.folderDetailPinPill.hidden = !safeView.pinEnabled;
    if (_elements.folderDetailCounts) {
      _elements.folderDetailCounts.textContent = (i18n && i18n.semantic)
        ? i18n.semantic.getFolderCountsText(safeView.summary)
        : tr('folder.items_count', { count: safeView.itemCount || 0 });
    }

    var items = Array.isArray(safeView.items) ? safeView.items : [];
    if (_elements.folderDetailEmpty) _elements.folderDetailEmpty.hidden = items.length > 0;

    if (_elements.folderDetailList) {
      clearChildren(_elements.folderDetailList);
      if (items.length > 0) {
        var frag = _elements.doc.createDocumentFragment();
        for (var i = 0; i < items.length; i++) {
          frag.appendChild(buildFolderProofRow(_elements.doc, items[i]));
        }
        _elements.folderDetailList.appendChild(frag);
      }
    }
  }

  function openFolder(folderId, opts) {
    if (!_initialized) init();
    var options = (opts && typeof opts === 'object') ? opts : {};
    var store = getStore();
    var shell = getShell();
    var voice = getVoice();

    if (!folderId || !store || !store.folders) {
      if (shell && shell.showError) shell.showError('folder_not_found');
      return { ok: false, error: 'folder_not_found' };
    }

    var safeView = store.folders.getFolderSafeView(folderId);
    if (!safeView) {
      if (shell && shell.showError) shell.showError('folder_not_found');
      return { ok: false, error: 'folder_not_found' };
    }

    /* Layer 1 PIN Gate: locked folder hides name & list until unlocked */
    if (safeView.locked) {
      clearFolderDetailDOM();
      if (root && root.LiveSealShareQR && typeof root.LiveSealShareQR.openPinGate === 'function') {
        root.LiveSealShareQR.openPinGate('folder', folderId, {
          onUnlock: function () {
            openFolder(folderId, options);
          }
        });
      } else if (shell && typeof shell.openSheet === 'function') {
        shell.openSheet('pin-gate');
      }
      return { ok: true, locked: true, folderId: folderId };
    }

    _currentFolderId = folderId;

    if (!options.fromViewChange && shell && typeof shell.navigate === 'function') {
      var cur = shell.getCurrentView();
      if (!cur || cur.view !== 'folder-detail' || !cur.params || cur.params.folderId !== folderId) {
        shell.navigate('folder-detail', { folderId: folderId }, { triggerVoice: false });
      }
    }

    renderFolderDetail(safeView);

    if (options.announceVoice !== false && voice && typeof voice.speakFolderDetail === 'function') {
      voice.speakFolderDetail(safeView);
    }

    emit('folder:open', { folderId: folderId });
    return { ok: true, folder: safeView };
  }

  function openFolderByMatchCode(matchCode, opts) {
    var store = getStore();
    var shell = getShell();
    if (!store || !store.folders) return { ok: false, error: 'folder_not_found' };
    var folder = store.folders.getFolderByMatchCode(matchCode);
    if (!folder) {
      if (shell && shell.showError) shell.showError('link_not_found');
      return { ok: false, error: 'link_not_found' };
    }
    return openFolder(folder.id, opts);
  }

  function refreshCurrentFolderDetail() {
    if (!_currentFolderId) return;
    var store = getStore();
    var shell = getShell();
    if (!store || !store.folders) return;
    var safeView = store.folders.getFolderSafeView(_currentFolderId);
    if (!safeView) {
      clearFolderDetailDOM();
      _currentFolderId = null;
      if (shell && shell.getCurrentView().view === 'folder-detail') {
        shell.navigate('folders', null, { replaceHistory: true });
      }
      return;
    }
    if (safeView.locked) {
      clearFolderDetailDOM();
      return;
    }
    renderFolderDetail(safeView);
  }

  function handleDeleteCurrentFolder() {
    if (!_currentFolderId) return;
    var store = getStore();
    var shell = getShell();
    if (!store || !store.folders || !shell || typeof shell.confirm !== 'function') return;
    var targetId = _currentFolderId;

    shell.confirm({
      title: tr('action.delete'),
      message: tr('folder.delete_confirm'),
      confirmLabel: tr('action.delete'),
      cancelLabel: tr('action.cancel'),
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      var res = store.folders.deleteFolder(targetId);
      if (res && res.ok) {
        clearFolderDetailDOM();
        _currentFolderId = null;
        if (shell.showSuccess) shell.showSuccess('folder.deleted_toast');
        shell.navigate('folders', null, { replaceHistory: true });
      } else if (shell.showError) {
        shell.showError((res && res.error) || 'unknown_error');
      }
    });
  }

  /* =========================================================================
   * 6. DUAL-MODE FOLDER / PROOF PICKER MODAL (#ls-sheet-folder-picker)
   * ========================================================================= */

  function renderPickerSheet() {
    if (!_pickerCtx || !_elements) return;
    var store = getStore();
    var i18n = getI18n();
    var doc = _elements.doc;
    if (!store) return;

    clearChildren(_elements.pickerList);

    if (_pickerCtx.mode === 'folder_for_proof') {
      if (_elements.pickerTitle) {
        _elements.pickerTitle.setAttribute('data-i18n', 'folder.pick_modal_title');
        _elements.pickerTitle.textContent = tr('folder.pick_modal_title');
      }
      var folders = store.folders ? store.folders.listFolders() : [];
      if (_elements.pickerEmpty) {
        _elements.pickerEmpty.setAttribute('data-i18n', 'folder.empty_list');
        _elements.pickerEmpty.textContent = tr('folder.empty_list');
        _elements.pickerEmpty.hidden = folders.length > 0;
      }
      if (folders.length === 0) return;

      var fFrag = doc.createDocumentFragment();
      for (var i = 0; i < folders.length; i++) {
        var f = folders[i];
        var safeF = store.folders.getFolderSafeView(f.id);
        var isLockedFolder = Boolean(safeF && safeF.locked);
        var isMember = !isLockedFolder && Array.isArray(f.proofIds) && f.proofIds.indexOf(_pickerCtx.targetId) !== -1;

        var row = doc.createElement('div');
        row.className = 'ls-folder-pick-row';

        var info = doc.createElement('div');
        info.className = 'ls-list-body';

        var title = doc.createElement('span');
        title.className = 'ls-list-title';
        title.textContent = isLockedFolder ? tr('folder.locked_title') : (f.name || tr('folder.title'));
        info.appendChild(title);

        var sub = doc.createElement('div');
        sub.className = 'ls-list-sub';
        var code = doc.createElement('span');
        code.className = 'ls-code-pill';
        code.textContent = f.matchCode || '';
        sub.appendChild(code);
        var cnt = doc.createElement('span');
        if (isLockedFolder) {
          cnt.textContent = tr('pin.enabled_badge');
        } else {
          cnt.textContent = isMember
            ? tr('folder.already_in_folder')
            : tr('folder.items_count', { count: f.proofIds ? f.proofIds.length : 0 });
        }
        sub.appendChild(cnt);
        info.appendChild(sub);

        var actBtn = doc.createElement('button');
        actBtn.type = 'button';
        actBtn.className = (isMember || isLockedFolder) ? 'ls-btn ls-btn-secondary ls-btn-sm' : 'ls-btn ls-btn-primary ls-btn-sm';
        actBtn.setAttribute('data-pick-folder-id', f.id);
        actBtn.setAttribute('data-pick-action', isLockedFolder ? 'unlock_folder' : (isMember ? 'remove' : 'add'));
        actBtn.textContent = tr(isLockedFolder ? 'pin.unlock_btn' : (isMember ? 'action.remove' : 'action.add'));

        row.appendChild(info);
        row.appendChild(actBtn);
        fFrag.appendChild(row);
      }
      _elements.pickerList.appendChild(fFrag);
      return;
    }

    /* Mode 2: Pick proofs to add/remove inside an open Case Folder */
    if (_elements.pickerTitle) {
      _elements.pickerTitle.setAttribute('data-i18n', 'folder.add_proof_btn');
      _elements.pickerTitle.textContent = tr('folder.add_proof_btn');
    }

    var targetFolder = store.folders ? store.folders.getFolder(_pickerCtx.targetId) : null;
    var proofs = store.proofs ? store.proofs.listProofs() : [];
    if (_elements.pickerEmpty) {
      _elements.pickerEmpty.setAttribute('data-i18n', 'home.recent_empty');
      _elements.pickerEmpty.textContent = tr('home.recent_empty');
      _elements.pickerEmpty.hidden = proofs.length > 0;
    }
    if (!targetFolder || proofs.length === 0) return;

    var pFrag = doc.createDocumentFragment();
    for (var j = 0; j < proofs.length; j++) {
      var sum = store.proofs.getProofSafeSummary(proofs[j]);
      if (!sum) continue;
      var inFolder = targetFolder.proofIds.indexOf(sum.id) !== -1;

      var pRow = doc.createElement('div');
      pRow.className = 'ls-folder-pick-row';

      var pInfo = doc.createElement('div');
      pInfo.className = 'ls-list-body';

      var pTitle = doc.createElement('span');
      pTitle.className = 'ls-list-title';
      if (sum.locked) {
        pTitle.textContent = tr('home.locked_item_title');
      } else {
        var cLbl = (i18n && i18n.semantic) ? i18n.semantic.getCategoryLabel(sum.categoryId) : tr('cat.' + sum.categoryId);
        pTitle.textContent = sum.customTitle || cLbl;
      }
      pInfo.appendChild(pTitle);

      var pSub = doc.createElement('div');
      pSub.className = 'ls-list-sub';
      var pCode = doc.createElement('span');
      pCode.className = 'ls-code-pill';
      pCode.textContent = sum.matchCode || '';
      pSub.appendChild(pCode);
      if (!sum.locked && sum.status) {
        var pSt = doc.createElement('span');
        pSt.className = 'ls-status-pill';
        pSt.setAttribute('data-status', sum.status);
        pSt.textContent = (i18n && i18n.semantic)
          ? i18n.semantic.getStatusInfo(sum.status).tag
          : tr('status.tag.' + sum.status);
        pSub.appendChild(pSt);
      }
      pInfo.appendChild(pSub);

      var pBtn = doc.createElement('button');
      pBtn.type = 'button';
      pBtn.className = inFolder ? 'ls-btn ls-btn-secondary ls-btn-sm' : 'ls-btn ls-btn-primary ls-btn-sm';
      pBtn.setAttribute('data-pick-proof-id', sum.id);
      pBtn.setAttribute('data-pick-action', inFolder ? 'remove' : 'add');
      pBtn.textContent = tr(inFolder ? 'action.remove' : 'action.add');

      pRow.appendChild(pInfo);
      pRow.appendChild(pBtn);
      pFrag.appendChild(pRow);
    }
    _elements.pickerList.appendChild(pFrag);
  }

  function openFolderPicker(proofId) {
    if (!_initialized) init();
    if (!proofId) return { ok: false, error: 'proof_not_found' };
    _pickerCtx = { mode: 'folder_for_proof', targetId: proofId };
    renderPickerSheet();
    var shell = getShell();
    if (shell && typeof shell.openSheet === 'function') {
      shell.openSheet('folder-picker', {
        triggerVoice: false,
        onClose: function () {
          _pickerCtx = null;
          if (_elements && _elements.pickerTitle) {
            _elements.pickerTitle.setAttribute('data-i18n', 'folder.pick_modal_title');
            _elements.pickerTitle.textContent = tr('folder.pick_modal_title');
          }
        }
      });
    }
    return { ok: true };
  }

  function openProofPickerForFolder(folderId) {
    if (!_initialized) init();
    if (!folderId) return { ok: false, error: 'folder_not_found' };
    _pickerCtx = { mode: 'proof_for_folder', targetId: folderId };
    renderPickerSheet();
    var shell = getShell();
    if (shell && typeof shell.openSheet === 'function') {
      shell.openSheet('folder-picker', {
        triggerVoice: false,
        onClose: function () {
          _pickerCtx = null;
          if (_elements && _elements.pickerTitle) {
            _elements.pickerTitle.setAttribute('data-i18n', 'folder.pick_modal_title');
            _elements.pickerTitle.textContent = tr('folder.pick_modal_title');
          }
        }
      });
    }
    return { ok: true };
  }

  function handlePickerListClick(evt) {
    if (!_pickerCtx) return;
    var btn = evt.target && evt.target.closest ? evt.target.closest('[data-pick-action]') : null;
    if (!btn) return;
    var action = btn.getAttribute('data-pick-action');
    var store = getStore();
    var shell = getShell();
    if (!store || !store.folders) return;

    var folderId = _pickerCtx.mode === 'folder_for_proof'
      ? btn.getAttribute('data-pick-folder-id')
      : _pickerCtx.targetId;
    var proofId = _pickerCtx.mode === 'folder_for_proof'
      ? _pickerCtx.targetId
      : btn.getAttribute('data-pick-proof-id');

    if (!folderId || !proofId) return;

    if (action === 'unlock_folder') {
      if (root && root.LiveSealShareQR && typeof root.LiveSealShareQR.openPinGate === 'function') {
        root.LiveSealShareQR.openPinGate('folder', folderId, {
          onUnlock: function () {
            renderPickerSheet();
          }
        });
      }
      return;
    }

    var res = action === 'remove'
      ? store.folders.removeProofFromFolder(folderId, proofId)
      : store.folders.addProofToFolder(folderId, proofId);

    if (res && res.ok) {
      if (shell && shell.showSuccess) {
        shell.showSuccess(action === 'remove' ? 'folder.removed_toast' : 'folder.added_toast');
      }
      renderPickerSheet();
    } else if (shell && shell.showError) {
      shell.showError((res && res.error) || 'unknown_error');
    }
  }

  /* =========================================================================
   * 7. DOM EVENT BINDING & MODULE SUBSCRIPTIONS
   * ========================================================================= */

  function bindOnce(el, eventName, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    var flag = 'data-ls-rf-' + eventName;
    if (el.getAttribute(flag) === '1') return;
    el.setAttribute(flag, '1');
    el.addEventListener(eventName, handler);
  }

  function attachDOMListeners() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    /* --- Request Proof Listeners --- */
    bindOnce(_elements.reqCatGrid, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-cat]') : null;
      if (!btn) return;
      _reqCat = btn.getAttribute('data-cat') || 'item';
      syncRequestFormUI();
    });

    bindOnce(_elements.reqStepsGrid, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-step]') : null;
      if (!btn) return;
      var stId = btn.getAttribute('data-step');
      var idx = _reqStepIds.indexOf(stId);
      if (idx !== -1) {
        _reqStepIds.splice(idx, 1);
      } else {
        if ((_reqStepIds.length + _reqCustomSteps.length) >= MAX_STEPS) {
          var shell = getShell();
          if (shell && shell.showToast) shell.showToast(tr('req.max_steps_hint'));
          return;
        }
        _reqStepIds.push(stId);
      }
      syncRequestFormUI();
    });

    bindOnce(_elements.reqAddStepBtn, 'click', handleAddCustomStep);
    bindOnce(_elements.reqCustomStepInput, 'keydown', function (evt) {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        handleAddCustomStep();
      }
    });
    bindOnce(_elements.reqCustomStepInput, 'input', function () {
      scanRequestFormLive({ speak: true });
    });

    bindOnce(_elements.reqCustomStepsList, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-remove-custom-step]') : null;
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-remove-custom-step'));
      if (isFinite(idx) && idx >= 0 && idx < _reqCustomSteps.length) {
        _reqCustomSteps.splice(idx, 1);
        syncRequestFormUI();
        scanRequestFormLive({ speak: false });
      }
    });

    bindOnce(_elements.reqCustomTitle, 'input', function () {
      scanRequestFormLive({ speak: true });
    });
    bindOnce(_elements.reqCustomTitle, 'keydown', function (evt) {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        try { _elements.reqCustomTitle.blur(); } catch (_err) {}
      }
    });
    bindOnce(_elements.reqNote, 'input', function () {
      scanRequestFormLive({ speak: true });
    });

    bindOnce(_elements.reqDaysGroup, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-days]') : null;
      if (!btn) return;
      _reqDays = Number(btn.getAttribute('data-days')) || 7;
      syncRequestFormUI();
    });

    bindOnce(_elements.reqViewsGroup, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-views]') : null;
      if (!btn) return;
      var rawV = btn.getAttribute('data-views');
      _reqMaxViews = rawV ? Number(rawV) : null;
      syncRequestFormUI();
    });

    bindOnce(_elements.reqPin, 'input', function () {
      var digits = String(_elements.reqPin.value || '').replace(/\D/g, '').slice(0, PIN_LENGTH);
      if (_elements.reqPin.value !== digits) _elements.reqPin.value = digits;
      setReqPinError('');
    });

    bindOnce(_elements.reqCreateBtn, 'click', handleCreateRequest);

    bindOnce(_elements.reqCopySender, 'click', function () {
      var shell = getShell();
      var url = _elements.reqSenderUrl ? _elements.reqSenderUrl.value : '';
      if (!url || !shell || !shell.copyText) return;
      shell.copyText(url).then(function (r) {
        if (r && r.ok) shell.showSuccess('share.link_copied');
        else shell.showError('copy_failed');
      });
    });

    bindOnce(_elements.reqCopyBuyer, 'click', function () {
      var shell = getShell();
      var url = _elements.reqBuyerUrl ? _elements.reqBuyerUrl.value : '';
      if (!url || !shell || !shell.copyText) return;
      shell.copyText(url).then(function (r) {
        if (r && r.ok) shell.showSuccess('share.link_copied');
        else shell.showError('copy_failed');
      });
    });

    bindOnce(_elements.reqOpenSender, 'click', function () {
      var store = getStore();
      var req = (_activeGeneratedReqId && store && store.requests)
        ? store.requests.getRequest(_activeGeneratedReqId)
        : null;
      if (req) openSenderLink(req.id, req.senderToken);
    });

    bindOnce(_elements.reqOpenBuyer, 'click', function () {
      var store = getStore();
      var req = (_activeGeneratedReqId && store && store.requests)
        ? store.requests.getRequest(_activeGeneratedReqId)
        : null;
      if (req) openBuyerLink(req.id, req.buyerKey);
    });

    bindOnce(_elements.reqRecentList, 'click', function (evt) {
      var item = evt.target && evt.target.closest ? evt.target.closest('[data-req-id]') : null;
      if (!item) return;
      var rid = item.getAttribute('data-req-id');
      var store = getStore();
      var req = (rid && store && store.requests) ? store.requests.getRequest(rid) : null;
      if (req) showGeneratedRequestCard(req, { scroll: true });
    });

    /* --- Case Folders List Listeners --- */
    bindOnce(_elements.folderNewToggle, 'click', function () {
      toggleFolderCreateCard();
    });
    bindOnce(_elements.folderCreateCancel, 'click', function () {
      toggleFolderCreateCard(false);
    });
    bindOnce(_elements.folderCreateSave, 'click', handleSaveNewFolder);

    bindOnce(_elements.folderNameInput, 'keydown', function (evt) {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        handleSaveNewFolder();
      }
    });
    bindOnce(_elements.folderPinInput, 'input', function () {
      var digits = String(_elements.folderPinInput.value || '').replace(/\D/g, '').slice(0, PIN_LENGTH);
      if (_elements.folderPinInput.value !== digits) _elements.folderPinInput.value = digits;
      setFolderCreateError('');
    });
    bindOnce(_elements.folderPinInput, 'keydown', function (evt) {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        handleSaveNewFolder();
      }
    });

    bindOnce(_elements.foldersList, 'click', function (evt) {
      var card = evt.target && evt.target.closest ? evt.target.closest('[data-folder-id]') : null;
      if (!card) return;
      var fid = card.getAttribute('data-folder-id');
      if (fid) openFolder(fid);
    });

    /* --- Case Folder Detail Listeners --- */
    bindOnce(_elements.folderDetailBack, 'click', function () {
      var shell = getShell();
      if (shell && typeof shell.goBack === 'function') {
        shell.goBack('folders');
      }
    });

    bindOnce(_elements.folderDetailAddProof, 'click', function () {
      if (_currentFolderId) openProofPickerForFolder(_currentFolderId);
    });

    bindOnce(_elements.folderDetailShare, 'click', function () {
      if (!_currentFolderId) return;
      if (root && root.LiveSealShareQR && typeof root.LiveSealShareQR.copy3LineMessage === 'function') {
        root.LiveSealShareQR.copy3LineMessage('folder', _currentFolderId);
      }
    });

    bindOnce(_elements.folderDetailPin, 'click', function () {
      if (!_currentFolderId) return;
      if (root && root.LiveSealShareQR && typeof root.LiveSealShareQR.openFolderShare === 'function') {
        root.LiveSealShareQR.openFolderShare(_currentFolderId);
      } else {
        var shell = getShell();
        if (shell) shell.openSheet('share');
      }
    });

    bindOnce(_elements.folderDetailDelete, 'click', handleDeleteCurrentFolder);

    bindOnce(_elements.folderDetailList, 'click', function (evt) {
      var remBtn = evt.target && evt.target.closest ? evt.target.closest('[data-remove-proof-id]') : null;
      if (remBtn && _currentFolderId) {
        evt.stopPropagation();
        var rpid = remBtn.getAttribute('data-remove-proof-id');
        var store = getStore();
        var shell = getShell();
        if (store && store.folders && rpid) {
          var res = store.folders.removeProofFromFolder(_currentFolderId, rpid);
          if (res && res.ok && shell && shell.showSuccess) {
            shell.showSuccess('folder.removed_toast');
          }
        }
        return;
      }

      var openBtn = evt.target && evt.target.closest ? evt.target.closest('[data-open-proof-id]') : null;
      if (openBtn) {
        var pid = openBtn.getAttribute('data-open-proof-id');
        if (!pid) return;
        if (root && root.LiveSealResult && typeof root.LiveSealResult.openProof === 'function') {
          root.LiveSealResult.openProof(pid);
        } else {
          var shell2 = getShell();
          if (shell2) shell2.navigate('result', { proofId: pid }, { triggerVoice: false });
        }
      }
    });

    /* --- Picker Modal Listeners --- */
    bindOnce(_elements.pickerList, 'click', handlePickerListClick);
  }

  function attachSubscriptions() {
    if (_unsubs.length > 0) return;

    var store = getStore();
    if (store && typeof store.subscribe === 'function') {
      _unsubs.push(store.subscribe('request:change', function () {
        refreshRecentRequests();
      }));

      _unsubs.push(store.subscribe('folder:change', function () {
        refreshFoldersList();
        refreshCurrentFolderDetail();
        if (_pickerCtx) renderPickerSheet();
      }));

      _unsubs.push(store.subscribe('proof:change', function () {
        refreshFoldersList();
        refreshCurrentFolderDetail();
        if (_pickerCtx) renderPickerSheet();
      }));

      _unsubs.push(store.subscribe('pin:lock_change', function () {
        refreshFoldersList();
        refreshCurrentFolderDetail();
        if (_pickerCtx) renderPickerSheet();
      }));

      _unsubs.push(store.subscribe('lang:change', function () {
        refreshRecentRequests();
        refreshFoldersList();
        refreshCurrentFolderDetail();
        if (_pickerCtx) renderPickerSheet();
        if (_wasSensitiveFlagged) scanRequestFormLive({ speak: false });
      }));

      _unsubs.push(store.subscribe('state:change', function (payload) {
        if (payload && payload.action === 'reset_all') {
          _activeGeneratedReqId = null;
          _currentFolderId = null;
          if (_elements && _elements.reqGeneratedCard) _elements.reqGeneratedCard.hidden = true;
          resetRequestFormInputs();
          clearFolderDetailDOM();
        }
        refreshRecentRequests();
        refreshFoldersList();
      }));
    }

    var shell = getShell();
    if (shell && typeof shell.subscribe === 'function') {
      _unsubs.push(shell.subscribe('view:change', function (payload) {
        if (!payload) return;
        if (payload.view === 'request') {
          refreshRecentRequests();
        } else if (payload.view === 'folders') {
          refreshFoldersList();
        } else if (payload.view === 'folder-detail') {
          if (payload.params && payload.params.folderId && payload.params.folderId !== _currentFolderId) {
            openFolder(payload.params.folderId, { fromViewChange: true });
          } else {
            refreshCurrentFolderDetail();
          }
        } else if (payload.previous === 'folder-detail') {
          clearFolderDetailDOM();
          _currentFolderId = null;
        }
      }));
    }
  }

  function init() {
    if (_initialized) {
      attachDOMListeners();
      attachSubscriptions();
      syncRequestFormUI();
      refreshRecentRequests();
      refreshFoldersList();
      return { ok: true, alreadyInitialized: true };
    }
    _initialized = true;
    _elements = queryElements();
    attachDOMListeners();
    attachSubscriptions();
    syncRequestFormUI();
    refreshRecentRequests();
    refreshFoldersList();
    return { ok: true, alreadyInitialized: false };
  }

  /* Safe standalone bootstrap if opened before Chunk 13 (app.js) is added */
  if (root && root.document && typeof root.document.addEventListener === 'function') {
    var autoBootRF = function () {
      if (root.LiveSealApp && typeof root.LiveSealApp.init === 'function') return;
      if (!_initialized) init();
    };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () {
        setTimeout(autoBootRF, 160);
      });
    } else {
      setTimeout(autoBootRF, 160);
    }
  }

  /* =========================================================================
   * 8. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 13..14)
   * ========================================================================= */

  return {
    init: init,
    subscribe: subscribe,
    openSenderLink: openSenderLink,
    openBuyerLink: openBuyerLink,
    openFolder: openFolder,
    openFolderByMatchCode: openFolderByMatchCode,
    openFolderPicker: openFolderPicker,
    openProofPickerForFolder: openProofPickerForFolder,
    refreshRecentRequests: refreshRecentRequests,
    refreshFoldersList: refreshFoldersList,
    refreshCurrentFolderDetail: refreshCurrentFolderDetail
  };
}));
