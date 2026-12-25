/**
 * LiveSeal — Chunk 10: Share & PIN Lock Sheet, 6-Digit PIN Gate (5-Try / 15-Min Lockout)
 *                      & Genuine ISO QR / Printable A4 PDF Report Controller
 * Target path in repository: liveseal/js/share-qr.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Combined Share & PIN sheet supports BOTH individual Proofs and Case Folders with
 *   explicit Save PIN / Change PIN / Remove PIN buttons and live 6-digit validation.
 * - Strict recipient-view privacy: whenever PIN is enabled on a proof or folder,
 *   BOTH the Share Link Preview card AND the copied 3-line share message hide
 *   thumbnail, title, category, duration, and timestamp (never leaking private data).
 * - 6-Digit PIN Gate: zero hardcoded Demo PINs, silent keypad taps (Voice Rule #2),
 *   physical keyboard support, 5-attempt / 15-minute lockout with live 1-second
 *   countdown timer, and strict two-layer isolation (unlocking a folder never unlocks
 *   individually PIN-locked proofs inside it).
 * - Genuine scannable ISO/IEC 18004 QR code drawn via LiveSealCryptoQR onto
 *   #ls-qr-canvas + 100% localized 3-language report table + Print / Save PDF action.
 * - 100% XSS-safe DOM creation (zero innerHTML).
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealShareQR = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS
   * ========================================================================= */

  var PIN_LENGTH = 6;
  var LOCKOUT_TICK_MS = 1000;
  var QR_CANVAS_PX = 240;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _elements = null;
  var _listeners = Object.create(null);
  var _unsubs = [];
  var _keyListenerAttached = false;

  /* Share & PIN sheet target */
  var _shareTarget = null; /* { type: 'proof' | 'folder', id: string } */

  /* Report & QR sheet target */
  var _reportProofId = null;

  /* 6-Digit PIN Gate state */
  var _gateTarget = null; /* { type: 'proof' | 'folder', id: string, onUnlock, onCancel, unlocked } */
  var _gatePin = '';
  var _lockoutTimer = null;
  var _wasLockedOut = false;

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
    return function unsubscribeShareQR() {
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
      width: 24, height: 24, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl(doc, 'rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }));
    svg.appendChild(createSvgEl(doc, 'path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }));
    return svg;
  }

  function buildVideoIcon(doc) {
    var svg = createSvgEl(doc, 'svg', {
      width: 24, height: 24, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl(doc, 'rect', { x: 3, y: 5, width: 14, height: 14, rx: 2 }));
    svg.appendChild(createSvgEl(doc, 'polygon', { points: '17 10 22 7 22 17 17 14 17 10' }));
    return svg;
  }

  function buildFolderIcon(doc) {
    var svg = createSvgEl(doc, 'svg', {
      width: 24, height: 24, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl(doc, 'path', { d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z' }));
    return svg;
  }

  function queryElements() {
    var doc = root && root.document ? root.document : null;
    if (!doc || typeof doc.getElementById !== 'function') return null;
    return {
      doc: doc,

      /* Share & PIN sheet */
      sharePreviewCard: doc.getElementById('ls-share-preview-card'),
      sharePreviewThumb: doc.getElementById('ls-share-preview-thumb'),
      sharePreviewTitle: doc.getElementById('ls-share-preview-title'),
      sharePreviewSub: doc.getElementById('ls-share-preview-sub'),
      sharePreviewCode: doc.getElementById('ls-share-preview-code'),
      shareCopyLinkBtn: doc.getElementById('ls-share-copy-link'),
      shareCopy3LineBtn: doc.getElementById('ls-share-copy-3line'),
      sharePinBadge: doc.getElementById('ls-share-pin-badge'),
      sharePinInput: doc.getElementById('ls-share-pin-input'),
      sharePinSaveBtn: doc.getElementById('ls-share-pin-save'),
      sharePinErr: doc.getElementById('ls-share-pin-err'),
      sharePinRemoveBtn: doc.getElementById('ls-share-pin-remove'),

      /* Report & QR sheet */
      reportMatchCode: doc.getElementById('ls-report-match-code'),
      qrCanvas: doc.getElementById('ls-qr-canvas'),
      reportKV: doc.getElementById('ls-report-kv'),
      reportPrintBtn: doc.getElementById('ls-report-print-btn'),

      /* 6-Digit PIN Gate sheet */
      pinGateTitle: doc.getElementById('ls-pin-gate-title'),
      pinSlotsWrap: doc.getElementById('ls-pin-slots'),
      pinGateMsg: doc.getElementById('ls-pin-gate-msg'),
      pinKeypad: doc.getElementById('ls-pin-keypad'),
      pinUnlockBtn: doc.getElementById('ls-pin-unlock-btn')
    };
  }

  /* =========================================================================
   * 4. RECIPIENT-SAFE SHARE DATA BUILDERS (PROOF & CASE FOLDER)
   * ========================================================================= */

  function getTargetRecord(type, id) {
    var store = getStore();
    if (!store || !id) return null;
    if (type === 'folder') {
      return (store.folders && typeof store.folders.getFolder === 'function')
        ? store.folders.getFolder(id)
        : null;
    }
    return (store.proofs && typeof store.proofs.getProof === 'function')
      ? store.proofs.getProof(id)
      : null;
  }

  /* Always evaluates recipient view: if PIN is enabled, treats share output as locked
   * even while creator stays unlocked in their own RAM session! */
  function buildRecipientSharePayload(type, id) {
    var store = getStore();
    var i18n = getI18n();
    var rec = getTargetRecord(type, id);
    if (!rec || !store) return null;

    var pinEnabled = Boolean(rec.pin && rec.pin.enabled);
    var linkUrl = type === 'folder'
      ? store.utils.buildFolderLink(rec.matchCode)
      : store.utils.buildPublicProofLink(rec.matchCode);

    var safeView;
    if (type === 'folder') {
      if (pinEnabled) {
        safeView = {
          id: rec.id,
          matchCode: rec.matchCode,
          locked: true,
          pinEnabled: true,
          name: null,
          summary: null
        };
      } else {
        var fSummary = (store.folders && typeof store.folders.getFolderSummary === 'function')
          ? store.folders.getFolderSummary(rec.id)
          : null;
        safeView = {
          id: rec.id,
          matchCode: rec.matchCode,
          locked: false,
          pinEnabled: false,
          name: rec.name,
          summary: fSummary
        };
      }
    } else {
      if (pinEnabled) {
        safeView = {
          id: rec.id,
          matchCode: rec.matchCode,
          locked: true,
          pinEnabled: true,
          status: null,
          categoryId: null,
          customTitle: null,
          thumbnail: null,
          durationSec: null,
          createdAt: null
        };
      } else {
        safeView = {
          id: rec.id,
          matchCode: rec.matchCode,
          locked: false,
          pinEnabled: false,
          status: rec.status,
          categoryId: rec.categoryId,
          customTitle: rec.customTitle,
          thumbnail: rec.thumbnail,
          durationSec: rec.durationSec,
          createdAt: rec.createdAt
        };
      }
    }

    var threeLine = (i18n && i18n.semantic && typeof i18n.semantic.build3LineShareMessage === 'function')
      ? i18n.semantic.build3LineShareMessage(type, safeView, linkUrl)
      : (rec.matchCode + (linkUrl ? ('\n' + linkUrl) : ''));

    return {
      type: type,
      record: rec,
      pinEnabled: pinEnabled,
      linkUrl: linkUrl || '',
      safeView: safeView,
      threeLine: threeLine
    };
  }

  /* =========================================================================
   * 5. SHARE & PIN SHEET RENDERER AND ACTIONS
   * ========================================================================= */

  function setSharePinError(msg) {
    if (!_elements || !_elements.sharePinErr) return;
    var text = msg ? String(msg) : '';
    _elements.sharePinErr.textContent = text;
    _elements.sharePinErr.hidden = !text;
  }

  function clearSharePinInput() {
    if (_elements && _elements.sharePinInput) {
      _elements.sharePinInput.value = '';
    }
    setSharePinError('');
  }

  function renderShareSheet() {
    if (!_shareTarget) return;
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var payload = buildRecipientSharePayload(_shareTarget.type, _shareTarget.id);
    if (!payload) return;

    var doc = _elements.doc;
    var i18n = getI18n();
    var view = payload.safeView;

    /* 1. Recipient Link Preview Card */
    if (_elements.sharePreviewThumb) {
      clearChildren(_elements.sharePreviewThumb);
      if (payload.pinEnabled) {
        _elements.sharePreviewThumb.appendChild(buildLockIcon(doc));
      } else if (payload.type === 'folder') {
        _elements.sharePreviewThumb.appendChild(buildFolderIcon(doc));
      } else if (view.thumbnail) {
        var img = doc.createElement('img');
        img.src = view.thumbnail;
        img.alt = '';
        img.onerror = function () {
          if (img.parentNode) img.parentNode.removeChild(img);
          _elements.sharePreviewThumb.appendChild(buildVideoIcon(doc));
        };
        _elements.sharePreviewThumb.appendChild(img);
      } else {
        _elements.sharePreviewThumb.appendChild(buildVideoIcon(doc));
      }
    }

    if (_elements.sharePreviewTitle && _elements.sharePreviewSub) {
      if (payload.pinEnabled) {
        var lockTitleKey = payload.type === 'folder'
          ? 'folder.locked_title'
          : 'share.locked_preview_title';
        _elements.sharePreviewTitle.textContent = tr(lockTitleKey);
        _elements.sharePreviewSub.textContent = tr('share.locked_preview_desc');
      } else if (payload.type === 'folder') {
        _elements.sharePreviewTitle.textContent = view.name || tr('folder.title');
        _elements.sharePreviewSub.textContent = (i18n && i18n.semantic)
          ? i18n.semantic.getFolderCountsText(view.summary)
          : '';
      } else {
        var catLbl = (i18n && i18n.semantic)
          ? i18n.semantic.getCategoryLabel(view.categoryId)
          : tr('cat.' + view.categoryId);
        var stTag = (i18n && i18n.semantic)
          ? i18n.semantic.getStatusInfo(view.status).tag
          : tr('status.tag.' + view.status);
        var dtStr = (i18n && i18n.format)
          ? i18n.format.dateTime(view.createdAt)
          : '';
        _elements.sharePreviewTitle.textContent = view.customTitle || catLbl;
        _elements.sharePreviewSub.textContent = stTag + ' • ' + formatDur(view.durationSec) + ' • ' + dtStr;
      }
    }

    if (_elements.sharePreviewCode) {
      _elements.sharePreviewCode.textContent = view.matchCode || 'LS----';
    }

    /* 2. PIN Status Badge & Action Buttons (Save / Change / Remove) */
    if (_elements.sharePinBadge) {
      _elements.sharePinBadge.hidden = !payload.pinEnabled;
    }
    if (_elements.sharePinSaveBtn) {
      var btnKey = payload.pinEnabled ? 'pin.change_btn' : 'pin.save_btn';
      _elements.sharePinSaveBtn.setAttribute('data-i18n', btnKey);
      _elements.sharePinSaveBtn.textContent = tr(btnKey);
    }
    if (_elements.sharePinRemoveBtn) {
      _elements.sharePinRemoveBtn.hidden = !payload.pinEnabled;
    }
  }

  function handleCopyShareLink() {
    if (!_shareTarget) return;
    var payload = buildRecipientSharePayload(_shareTarget.type, _shareTarget.id);
    var shell = getShell();
    if (!payload || !payload.linkUrl || !shell || typeof shell.copyText !== 'function') {
      if (shell && shell.showError) shell.showError('copy_failed');
      return;
    }
    shell.copyText(payload.linkUrl).then(function (res) {
      if (res && res.ok) {
        if (shell.showSuccess) shell.showSuccess('share.link_copied');
      } else if (shell.showError) {
        shell.showError('copy_failed');
      }
    });
  }

  function copy3LineMessage(type, id) {
    var payload = buildRecipientSharePayload(type, id);
    var shell = getShell();
    if (!payload || !payload.threeLine || !shell || typeof shell.copyText !== 'function') {
      if (shell && shell.showError) shell.showError('copy_failed');
      return Promise.resolve({ ok: false, error: 'copy_failed' });
    }
    return shell.copyText(payload.threeLine).then(function (res) {
      if (res && res.ok) {
        if (shell.showSuccess) shell.showSuccess('share.msg_copied');
      } else if (shell.showError) {
        shell.showError('copy_failed');
      }
      return res;
    });
  }

  function handleSavePin() {
    if (!_shareTarget || !_elements || !_elements.sharePinInput) return;
    var store = getStore();
    var cryptoQR = getCrypto();
    var shell = getShell();
    var i18n = getI18n();

    var rawPin = String(_elements.sharePinInput.value || '').replace(/\D/g, '');
    _elements.sharePinInput.value = rawPin;

    if (!cryptoQR || !cryptoQR.pin) {
      setSharePinError(tr('err.unknown_error'));
      return;
    }

    var hashed = cryptoQR.pin.hashPin(rawPin);
    if (!hashed || !hashed.ok || !hashed.pinMeta) {
      var errCode = (hashed && hashed.error) || 'pin_must_be_6_digits';
      var errMsg = (i18n && i18n.semantic) ? i18n.semantic.getErrorText(errCode) : tr('err.' + errCode);
      setSharePinError(errMsg);
      return;
    }

    var res;
    if (_shareTarget.type === 'folder') {
      res = (store && store.folders && typeof store.folders.setFolderPin === 'function')
        ? store.folders.setFolderPin(_shareTarget.id, hashed.pinMeta)
        : { ok: false, error: 'folder_not_found' };
    } else {
      res = (store && store.proofs && typeof store.proofs.setProofPin === 'function')
        ? store.proofs.setProofPin(_shareTarget.id, hashed.pinMeta)
        : { ok: false, error: 'proof_not_found' };
    }

    /* Immediately wipe plaintext PIN from input regardless of outcome */
    _elements.sharePinInput.value = '';

    if (!res || !res.ok) {
      var saveErr = (res && res.error) || 'unknown_error';
      setSharePinError((i18n && i18n.semantic) ? i18n.semantic.getErrorText(saveErr) : tr('err.' + saveErr));
      return;
    }

    /* Keep current creator unlocked in RAM while recipient preview immediately shows locked */
    if (store && store.pinSecurity && typeof store.pinSecurity.unlockInSession === 'function') {
      store.pinSecurity.unlockInSession(_shareTarget.type, _shareTarget.id);
    }

    setSharePinError('');
    renderShareSheet();
    if (shell && shell.showSuccess) shell.showSuccess('pin.saved_toast');
    emit('share:pin_saved', { type: _shareTarget.type, id: _shareTarget.id });
  }

  function handleRemovePin() {
    if (!_shareTarget) return;
    var store = getStore();
    var shell = getShell();
    var res;
    if (_shareTarget.type === 'folder') {
      res = (store && store.folders && typeof store.folders.removeFolderPin === 'function')
        ? store.folders.removeFolderPin(_shareTarget.id)
        : { ok: false, error: 'folder_not_found' };
    } else {
      res = (store && store.proofs && typeof store.proofs.removeProofPin === 'function')
        ? store.proofs.removeProofPin(_shareTarget.id)
        : { ok: false, error: 'proof_not_found' };
    }

    clearSharePinInput();
    if (!res || !res.ok) {
      if (shell && shell.showError) shell.showError((res && res.error) || 'unknown_error');
      return;
    }

    renderShareSheet();
    if (shell && shell.showSuccess) shell.showSuccess('pin.removed_toast');
    emit('share:pin_removed', { type: _shareTarget.type, id: _shareTarget.id });
  }

  function openShare(id, opts) {
    if (!_initialized) init();
    var options = (opts && typeof opts === 'object') ? opts : {};
    var type = options.type === 'folder' ? 'folder' : 'proof';
    var store = getStore();
    var shell = getShell();
    var rec = getTargetRecord(type, id);

    if (!rec) {
      if (shell && shell.showError) shell.showError(type === 'folder' ? 'folder_not_found' : 'proof_not_found');
      return { ok: false, error: type === 'folder' ? 'folder_not_found' : 'proof_not_found' };
    }

    /* Privacy guard: require PIN unlock before managing a PIN-locked item's PIN/share */
    if (rec.pin && rec.pin.enabled && store && store.pinSecurity &&
        !store.pinSecurity.isUnlockedInSession(type, id)) {
      openPinGate(type, id, {
        onUnlock: function () {
          openShare(id, options);
        }
      });
      return { ok: true, locked: true };
    }

    _shareTarget = { type: type, id: id };
    clearSharePinInput();
    renderShareSheet();

    if (shell && typeof shell.openSheet === 'function') {
      shell.openSheet('share', {
        triggerVoice: false,
        onClose: function () {
          clearSharePinInput();
          _shareTarget = null;
        }
      });
    }

    var voice = getVoice();
    if (voice && typeof voice.enterStep === 'function') {
      voice.enterStep('sheet:share:' + type + ':' + id, 'share_pin_guide');
    }

    emit('share:open', { type: type, id: id });
    return { ok: true, type: type, id: id };
  }

  function openFolderShare(folderId) {
    return openShare(folderId, { type: 'folder' });
  }

  /* =========================================================================
   * 6. 6-DIGIT PIN GATE (5-TRY / 15-MIN LOCKOUT + TWO-LAYER ISOLATION)
   * ========================================================================= */

  function stopLockoutTimer() {
    if (_lockoutTimer) {
      clearInterval(_lockoutTimer);
      _lockoutTimer = null;
    }
  }

  function renderPinSlots() {
    if (!_elements || !_elements.pinSlotsWrap) return;
    var slots = _elements.pinSlotsWrap.querySelectorAll('.ls-pin-slot');
    for (var i = 0; i < slots.length; i++) {
      slots[i].classList.toggle('is-filled', i < _gatePin.length);
    }
  }

  function setPinGateControlsDisabled(disabled) {
    if (!_elements) return;
    if (_elements.pinKeypad) {
      var keys = _elements.pinKeypad.querySelectorAll('[data-key]');
      for (var i = 0; i < keys.length; i++) {
        keys[i].disabled = Boolean(disabled);
      }
    }
    if (_elements.pinUnlockBtn) {
      _elements.pinUnlockBtn.disabled = Boolean(disabled) || _gatePin.length !== PIN_LENGTH;
    }
  }

  function setPinGateMessage(msg) {
    if (!_elements || !_elements.pinGateMsg) return;
    var text = msg ? String(msg) : '';
    _elements.pinGateMsg.textContent = text;
    _elements.pinGateMsg.hidden = !text;
  }

  function syncPinGateLockoutUI() {
    if (!_gateTarget) {
      stopLockoutTimer();
      return false;
    }
    var store = getStore();
    var i18n = getI18n();
    var lockStatus = (store && store.pinSecurity && typeof store.pinSecurity.getPinLockStatus === 'function')
      ? store.pinSecurity.getPinLockStatus(_gateTarget.type, _gateTarget.id)
      : { locked: false, remainingMs: 0 };

    if (lockStatus && lockStatus.locked) {
      _wasLockedOut = true;
      _gatePin = '';
      renderPinSlots();
      setPinGateControlsDisabled(true);
      var timeStr = (i18n && i18n.format && typeof i18n.format.lockoutTime === 'function')
        ? i18n.format.lockoutTime(lockStatus.remainingMs)
        : (Math.ceil(lockStatus.remainingMs / 1000) + 's');
      setPinGateMessage(tr('pin.lockout_msg', { time: timeStr }));
      if (!_lockoutTimer) {
        _lockoutTimer = setInterval(function () {
          syncPinGateLockoutUI();
        }, LOCKOUT_TICK_MS);
      }
      return true;
    }

    if (_wasLockedOut) {
      _wasLockedOut = false;
      setPinGateMessage('');
    }
    stopLockoutTimer();
    setPinGateControlsDisabled(false);
    return false;
  }

  function submitPinGate() {
    if (!_gateTarget) return;
    if (syncPinGateLockoutUI()) return;

    var cryptoQR = getCrypto();
    var voice = getVoice();
    var shell = getShell();
    var i18n = getI18n();

    if (_gatePin.length !== PIN_LENGTH) {
      setPinGateMessage(tr('err.pin_must_be_6_digits'));
      return;
    }

    var targetRec = getTargetRecord(_gateTarget.type, _gateTarget.id);
    if (!targetRec || !targetRec.pin || !targetRec.pin.enabled) {
      var cbNoPin = _gateTarget.onUnlock;
      _gateTarget.unlocked = true;
      _gatePin = '';
      if (shell) shell.closeSheet('pin-gate');
      if (typeof cbNoPin === 'function') cbNoPin();
      return;
    }

    var entered = _gatePin;
    _gatePin = '';
    renderPinSlots();

    var res = (cryptoQR && cryptoQR.pin && typeof cryptoQR.pin.attemptUnlock === 'function')
      ? cryptoQR.pin.attemptUnlock(_gateTarget.type, _gateTarget.id, entered, targetRec.pin)
      : { ok: false, unlocked: false, error: 'unknown_error' };

    if (res && res.ok && res.unlocked) {
      stopLockoutTimer();
      setPinGateMessage('');
      var tInfo = { type: _gateTarget.type, id: _gateTarget.id };
      var onUnlockCb = _gateTarget.onUnlock;
      _gateTarget.unlocked = true;
      if (shell) shell.closeSheet('pin-gate');
      emit('pin:unlocked', tInfo);
      if (typeof onUnlockCb === 'function') {
        try { onUnlockCb(tInfo); } catch (_err) {}
      }
      return;
    }

    if (res && res.locked) {
      syncPinGateLockoutUI();
      if (voice && typeof voice.speakPinGate === 'function') {
        voice.speakPinGate(_gateTarget.type + ':' + _gateTarget.id, true);
      }
      return;
    }

    if (res && res.error === 'pin_wrong' && typeof res.remainingAttempts === 'number') {
      setPinGateMessage(tr('pin.attempts_left', { count: res.remainingAttempts }));
    } else {
      var code = (res && res.error) || 'pin_wrong';
      setPinGateMessage((i18n && i18n.semantic) ? i18n.semantic.getErrorText(code) : tr('err.' + code));
    }
    setPinGateControlsDisabled(false);
  }

  function handlePinKeyAction(keyVal) {
    if (!_gateTarget) return;
    if (syncPinGateLockoutUI()) return;

    /* Rule #2: PIN keypad taps are ALWAYS strictly silent */
    var voice = getVoice();
    if (voice && typeof voice.notifyPinDigit === 'function') {
      voice.notifyPinDigit();
    }

    if (keyVal === 'clear') {
      _gatePin = '';
    } else if (keyVal === 'back') {
      _gatePin = _gatePin.slice(0, -1);
    } else if (/^\d$/.test(keyVal) && _gatePin.length < PIN_LENGTH) {
      _gatePin += keyVal;
    }

    setPinGateMessage('');
    renderPinSlots();
    setPinGateControlsDisabled(false);
  }

  function openPinGate(type, id, opts) {
    if (!_initialized) init();
    var targetType = type === 'folder' ? 'folder' : 'proof';
    var options = (opts && typeof opts === 'object') ? opts : {};
    var shell = getShell();
    var voice = getVoice();

    stopLockoutTimer();
    _wasLockedOut = false;
    _gatePin = '';
    _gateTarget = {
      type: targetType,
      id: String(id || ''),
      onUnlock: typeof options.onUnlock === 'function' ? options.onUnlock : null,
      onCancel: typeof options.onCancel === 'function' ? options.onCancel : null,
      unlocked: false
    };

    if (!_elements) _elements = queryElements();
    if (_elements && _elements.pinGateTitle) {
      var titleKey = targetType === 'folder' ? 'pin.gate_title_folder' : 'pin.gate_title_proof';
      _elements.pinGateTitle.setAttribute('data-i18n', titleKey);
      _elements.pinGateTitle.textContent = tr(titleKey);
    }

    renderPinSlots();
    setPinGateMessage('');
    var isLockedOut = syncPinGateLockoutUI();

    if (shell && typeof shell.openSheet === 'function') {
      shell.openSheet('pin-gate', {
        triggerVoice: false,
        onClose: function () {
          stopLockoutTimer();
          _gatePin = '';
          renderPinSlots();
          var prev = _gateTarget;
          _gateTarget = null;
          if (prev && !prev.unlocked && typeof prev.onCancel === 'function') {
            try { prev.onCancel(); } catch (_err) {}
          }
        }
      });
    }

    if (voice && typeof voice.speakPinGate === 'function') {
      voice.speakPinGate(targetType + ':' + id, isLockedOut);
    }

    return { ok: true, lockedOut: isLockedOut };
  }

  /* =========================================================================
   * 7. REPORT & REAL SCANNABLE QR SHEET (100% LOCALIZED + PRINT / SAVE PDF)
   * ========================================================================= */

  function appendReportRow(doc, frag, labelText, valueText, opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var row = doc.createElement('div');
    row.className = 'ls-kv-row' +
      (options.stacked ? ' ls-kv-stack' : '') +
      (options.warning ? ' is-warning' : '');

    var dt = doc.createElement('dt');
    dt.textContent = labelText;
    row.appendChild(dt);

    var dd = doc.createElement('dd');
    if (options.mono) dd.className = 'ls-hash-mono';
    dd.textContent = valueText;
    row.appendChild(dd);

    frag.appendChild(row);
  }

  function renderReportSheet() {
    if (!_reportProofId) return;
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var store = getStore();
    var i18n = getI18n();
    var cryptoQR = getCrypto();
    var proof = (store && store.proofs) ? store.proofs.getProof(_reportProofId) : null;
    if (!proof) return;

    if (_elements.reportMatchCode) {
      _elements.reportMatchCode.textContent = proof.matchCode || 'LS----';
    }

    /* Render genuine scannable ISO/IEC 18004 QR code on #ls-qr-canvas */
    var qrUrl = (store.utils && typeof store.utils.buildPublicProofLink === 'function')
      ? store.utils.buildPublicProofLink(proof.matchCode)
      : proof.matchCode;

    if (_elements.qrCanvas && cryptoQR && cryptoQR.qr && typeof cryptoQR.qr.renderToCanvas === 'function') {
      var qrRes = cryptoQR.qr.renderToCanvas(_elements.qrCanvas, qrUrl || proof.matchCode, {
        pixelSize: QR_CANVAS_PX,
        quietZone: 4
      });
      if ((!qrRes || !qrRes.ok) && proof.matchCode) {
        /* Fallback to compact matchCode if host URL exceeded 271 UTF-8 bytes */
        cryptoQR.qr.renderToCanvas(_elements.qrCanvas, proof.matchCode, {
          pixelSize: QR_CANVAS_PX,
          quietZone: 4
        });
      }
    }

    /* Render 100% localized Key-Value Report Table */
    if (_elements.reportKV) {
      var doc = _elements.doc;
      clearChildren(_elements.reportKV);
      var frag = doc.createDocumentFragment();
      var retInfo = (store.proofs && typeof store.proofs.getRetentionInfo === 'function')
        ? store.proofs.getRetentionInfo(proof)
        : null;

      var catFull = (i18n && i18n.semantic)
        ? i18n.semantic.getCategoryFullLabel(proof.categoryId)
        : tr('cat.full.' + proof.categoryId);
      var titleVal = proof.customTitle ? (proof.customTitle + ' (' + catFull + ')') : catFull;
      appendReportRow(doc, frag, tr('home.custom_title_label'), titleVal);

      var stTag = (i18n && i18n.semantic)
        ? i18n.semantic.getStatusInfo(proof.status).tag
        : tr('status.tag.' + proof.status);
      if (retInfo && retInfo.expired) {
        stTag += ' (' + ((i18n && i18n.semantic) ? i18n.semantic.getMediaStateLabel('expired') : tr('media_state.expired')) + ')';
      }
      appendReportRow(doc, frag, tr('inspect.status'), stTag, {
        warning: proof.status !== 'live' && proof.status !== 'decided'
      });

      var timeStr = (i18n && i18n.format) ? i18n.format.dateTime(proof.createdAt) : '';
      appendReportRow(doc, frag, tr('inspect.time'), timeStr);

      var timeSrc = (i18n && i18n.semantic)
        ? i18n.semantic.getTimeSourceLabel(proof.timeSource)
        : tr('time_source.' + proof.timeSource);
      appendReportRow(doc, frag, tr('inspect.time_source'), timeSrc, { stacked: true });

      var lenStr = (i18n && i18n.format)
        ? (i18n.format.durationWords(proof.durationSec) + ' (' + formatDur(proof.durationSec) + ')')
        : formatDur(proof.durationSec);
      appendReportRow(doc, frag, tr('inspect.length'), lenStr);

      var camStr = (i18n && i18n.semantic)
        ? i18n.semantic.getCameraFacingLabel(proof.cameraFacing)
        : proof.cameraFacing;
      if (proof.aspectRatio) camStr += ' (' + proof.aspectRatio + ')';
      appendReportRow(doc, frag, tr('inspect.camera'), camStr);

      var audioInfo = (i18n && i18n.semantic)
        ? i18n.semantic.getAudioAuditInfo(proof.audioAudit)
        : { text: '', isWarning: false, gestureNote: null };
      appendReportRow(
        doc,
        frag,
        tr('inspect.audio'),
        audioInfo.text + (audioInfo.gestureNote ? (' — ' + audioInfo.gestureNote) : ''),
        { stacked: true, warning: audioInfo.isWarning }
      );

      var lightInfo = (i18n && i18n.semantic)
        ? i18n.semantic.getLightAuditInfo(proof.lightAudit)
        : { text: '', isWarning: false };
      appendReportRow(doc, frag, tr('inspect.light'), lightInfo.text, {
        stacked: true,
        warning: lightInfo.isWarning
      });

      var retStr = (i18n && i18n.semantic && retInfo)
        ? i18n.semantic.getRetentionSummary(retInfo)
        : '';
      appendReportRow(doc, frag, tr('inspect.retention'), retStr, { stacked: true });

      var decStr = (i18n && i18n.semantic)
        ? i18n.semantic.getDecisionLabel(proof.decision ? proof.decision.outcome : null)
        : tr('decision.pending');
      if (proof.decision && proof.decision.decidedAt && i18n && i18n.format) {
        decStr += ' • ' + i18n.format.dateTime(proof.decision.decidedAt);
      }
      appendReportRow(doc, frag, tr('inspect.decision'), decStr);

      var pinVal = (proof.pin && proof.pin.enabled) ? tr('pin.enabled_badge') : tr('action.off');
      appendReportRow(doc, frag, tr('pin.section_title'), pinVal);

      var codeId = proof.receiptHash || proof.videoHash || proof.matchCode || '-';
      appendReportRow(doc, frag, tr('inspect.receipt_id'), codeId, { stacked: true, mono: true });

      _elements.reportKV.appendChild(frag);
    }
  }

  function openReport(proofId) {
    if (!_initialized) init();
    var store = getStore();
    var shell = getShell();
    var proof = (store && store.proofs) ? store.proofs.getProof(proofId) : null;

    if (!proof) {
      if (shell && shell.showError) shell.showError('proof_not_found');
      return { ok: false, error: 'proof_not_found' };
    }

    /* Privacy guard: require PIN unlock before viewing or printing report */
    var safe = store.proofs.getProofSafeSummary(proof);
    if (safe && safe.locked) {
      openPinGate('proof', proof.id, {
        onUnlock: function () {
          openReport(proof.id);
        }
      });
      return { ok: true, locked: true };
    }

    _reportProofId = proof.id;
    renderReportSheet();

    if (shell && typeof shell.openSheet === 'function') {
      shell.openSheet('report', {
        triggerVoice: false,
        onClose: function () {
          _reportProofId = null;
        }
      });
    }

    emit('report:open', { proofId: proof.id });
    return { ok: true, proofId: proof.id };
  }

  function handlePrintReport() {
    if (!_reportProofId) return;
    if (root && typeof root.print === 'function') {
      try {
        root.print();
      } catch (_err) {
        var shell = getShell();
        if (shell && shell.showError) shell.showError('unknown_error');
      }
    }
  }

  /* =========================================================================
   * 8. DOM LISTENERS & MODULE SUBSCRIPTIONS
   * ========================================================================= */

  function bindOnce(el, eventName, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    var flag = 'data-ls-sqr-' + eventName;
    if (el.getAttribute(flag) === '1') return;
    el.setAttribute(flag, '1');
    el.addEventListener(eventName, handler);
  }

  function attachDOMListeners() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    /* Share & PIN sheet controls */
    bindOnce(_elements.shareCopyLinkBtn, 'click', handleCopyShareLink);
    bindOnce(_elements.shareCopy3LineBtn, 'click', function () {
      if (_shareTarget) copy3LineMessage(_shareTarget.type, _shareTarget.id);
    });
    bindOnce(_elements.sharePinInput, 'input', function () {
      var digits = String(_elements.sharePinInput.value || '').replace(/\D/g, '').slice(0, PIN_LENGTH);
      if (_elements.sharePinInput.value !== digits) {
        _elements.sharePinInput.value = digits;
      }
      setSharePinError('');
    });
    bindOnce(_elements.sharePinInput, 'keydown', function (evt) {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        handleSavePin();
      }
    });
    bindOnce(_elements.sharePinSaveBtn, 'click', handleSavePin);
    bindOnce(_elements.sharePinRemoveBtn, 'click', handleRemovePin);

    /* Report & QR controls */
    bindOnce(_elements.reportPrintBtn, 'click', handlePrintReport);

    /* PIN Gate keypad & unlock button */
    bindOnce(_elements.pinKeypad, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-key]') : null;
      if (!btn || btn.disabled) return;
      handlePinKeyAction(btn.getAttribute('data-key'));
    });
    bindOnce(_elements.pinUnlockBtn, 'click', submitPinGate);

    /* Physical keyboard support when PIN Gate is active */
    if (!_keyListenerAttached && root && typeof root.addEventListener === 'function') {
      _keyListenerAttached = true;
      root.addEventListener('keydown', function (evt) {
        if (!_gateTarget) return;
        var shell = getShell();
        if (shell && typeof shell.getActiveSheet === 'function' && shell.getActiveSheet() !== 'pin-gate') {
          return;
        }
        if (/^\d$/.test(evt.key)) {
          evt.preventDefault();
          handlePinKeyAction(evt.key);
        } else if (evt.key === 'Backspace') {
          evt.preventDefault();
          handlePinKeyAction('back');
        } else if (evt.key === 'Enter') {
          evt.preventDefault();
          submitPinGate();
        }
      });
    }
  }

  function attachSubscriptions() {
    if (_unsubs.length > 0) return;

    var store = getStore();
    if (store && typeof store.subscribe === 'function') {
      _unsubs.push(store.subscribe('lang:change', function () {
        if (_shareTarget) renderShareSheet();
        if (_reportProofId) renderReportSheet();
        if (_gateTarget) syncPinGateLockoutUI();
      }));

      _unsubs.push(store.subscribe('proof:change', function (payload) {
        var shellRef = getShell();
        if (_shareTarget && _shareTarget.type === 'proof' &&
            (!payload || !payload.id || payload.id === _shareTarget.id)) {
          if (!getTargetRecord('proof', _shareTarget.id)) {
            if (shellRef) shellRef.closeSheet('share');
          } else {
            renderShareSheet();
          }
        }
        if (_reportProofId && (!payload || !payload.id || payload.id === _reportProofId)) {
          if (!getTargetRecord('proof', _reportProofId)) {
            if (shellRef) shellRef.closeSheet('report');
          } else {
            renderReportSheet();
          }
        }
      }));

      _unsubs.push(store.subscribe('folder:change', function (payload) {
        var shellRef = getShell();
        if (_shareTarget && _shareTarget.type === 'folder' &&
            (!payload || !payload.id || payload.id === _shareTarget.id)) {
          if (!getTargetRecord('folder', _shareTarget.id)) {
            if (shellRef) shellRef.closeSheet('share');
          } else {
            renderShareSheet();
          }
        }
      }));
    }
  }

  function init() {
    if (_initialized) {
      attachDOMListeners();
      attachSubscriptions();
      return { ok: true, alreadyInitialized: true };
    }
    _initialized = true;
    _elements = queryElements();
    attachDOMListeners();
    attachSubscriptions();
    return { ok: true, alreadyInitialized: false };
  }

  /* Safe standalone bootstrap if opened before Chunk 13 (app.js) is added */
  if (root && root.document && typeof root.document.addEventListener === 'function') {
    var autoBootSQR = function () {
      if (root.LiveSealApp && typeof root.LiveSealApp.init === 'function') return;
      if (!_initialized) init();
    };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () {
        setTimeout(autoBootSQR, 140);
      });
    } else {
      setTimeout(autoBootSQR, 140);
    }
  }

  /* =========================================================================
   * 9. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 11..14)
   * ========================================================================= */

  return {
    init: init,
    subscribe: subscribe,
    openShare: openShare,
    openFolderShare: openFolderShare,
    openReport: openReport,
    openPinGate: openPinGate,
    copy3LineMessage: copy3LineMessage,
    buildRecipientSharePayload: buildRecipientSharePayload
  };
}));
