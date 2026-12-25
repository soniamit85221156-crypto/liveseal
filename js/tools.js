/**
 * LiveSeal — Chunk 11: Zoom Check (Synced Mini-Map + Stamped PNG Export),
 *                      Before/After Compare Slider & Check Old Copy (SHA-256)
 * Target path in repository: liveseal/js/tools.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Zoom Check (#ls-sheet-zoom): 1.0x-3.0x zoom slider + smooth pointer drag-to-pan
 *   + live synced corner mini-map + high-res PNG export stamped with the full-frame
 *   inset and the proof's honest color-coded status warning.
 * - Before & After Compare (#ls-sheet-compare): strictly excludes PIN-locked and
 *   expired proofs, preserves portrait/landscape aspect ratios (object-fit: contain),
 *   never slices labels (labels sit in a dedicated bar above the stage), supports
 *   both range slider and direct stage touch drag, and flags non-live proofs.
 * - Check Old Copy (#view-check): real streaming SHA-256 via LiveSealCryptoQR with
 *   live % progress, privacy-safe locked-proof match handling (never leaks locked
 *   title/thumbnail before PIN unlock), and stale-hash race cancellation.
 * - 100% XSS-safe DOM manipulation (zero innerHTML) and non-destructive language
 *   switching across all three tools.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealTools = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS & STATUS STAMP PALETTE
   * ========================================================================= */

  var MIN_ZOOM = 1;
  var MAX_ZOOM = 3;
  var SNAPSHOT_W = 960;
  var SNAPSHOT_IMG_H = 680;
  var SNAPSHOT_BAR_H = 88;
  var SNAPSHOT_TOTAL_H = SNAPSHOT_IMG_H + SNAPSHOT_BAR_H;
  var DOUBLE_TAP_MS = 320;

  var STAMP_COLORS = Object.freeze({
    live: Object.freeze({ bg: '#ECFDF3', border: '#0B7A4B', ink: '#065F46' }),
    incomplete: Object.freeze({ bg: '#FFFBEB', border: '#9A5508', ink: '#78350F' }),
    offline: Object.freeze({ bg: '#F1F5F9', border: '#334155', ink: '#1E293B' }),
    changed: Object.freeze({ bg: '#FEF2F2', border: '#B91C2E', ink: '#991B1B' }),
    decided: Object.freeze({ bg: '#EFF6FF', border: '#1D4ED8', ink: '#1E3A8A' })
  });

  var BANNER_CLASS_BY_STATUS = Object.freeze({
    live: 'ls-banner-green',
    incomplete: 'ls-banner-amber',
    offline: 'ls-banner-amber',
    changed: 'ls-banner-red',
    decided: 'ls-banner-blue'
  });

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _elements = null;
  var _listeners = Object.create(null);
  var _unsubs = [];

  /* Zoom Check state */
  var _zoomProofId = null;
  var _zoomLevel = 1;
  var _panX = 0;
  var _panY = 0;
  var _zoomDragging = false;
  var _zoomDragPointerId = null;
  var _zoomDragStartX = 0;
  var _zoomDragStartY = 0;
  var _zoomOriginPanX = 0;
  var _zoomOriginPanY = 0;
  var _zoomMoved = false;
  var _lastZoomTapMs = 0;
  var _resizeBound = false;

  /* Compare Slider state */
  var _compareOpen = false;
  var _compareList = [];
  var _compareIdA = null;
  var _compareIdB = null;
  var _compareSplitPct = 50;
  var _compareDragging = false;
  var _comparePointerId = null;

  /* Check Old Copy state */
  var _checkSeq = 0;
  var _lastCheckState = null; /* { status, sizeBytes, hashHex, match } */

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

  function clamp(val, min, max) {
    var n = (typeof val === 'number' && isFinite(val)) ? val : min;
    if (n < min) return min;
    if (n > max) return max;
    return n;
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
    return function unsubscribeTools() {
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

  function queryElements() {
    var doc = root && root.document ? root.document : null;
    if (!doc || typeof doc.getElementById !== 'function') return null;
    return {
      doc: doc,

      /* Zoom Check */
      zoomStage: doc.getElementById('ls-zoom-stage'),
      zoomImg: doc.getElementById('ls-zoom-img'),
      zoomMinimap: doc.getElementById('ls-zoom-minimap'),
      zoomMinimapImg: doc.getElementById('ls-zoom-minimap-img'),
      zoomMinimapBox: doc.getElementById('ls-zoom-minimap-box'),
      zoomLevelText: doc.getElementById('ls-zoom-level-text'),
      zoomSlider: doc.getElementById('ls-zoom-slider'),
      zoomStampWarn: doc.getElementById('ls-zoom-stamp-warn'),
      zoomStampText: doc.getElementById('ls-zoom-stamp-text'),
      zoomSaveBtn: doc.getElementById('ls-zoom-save-btn'),

      /* Before & After Compare */
      compareSelA: doc.getElementById('ls-compare-sel-a'),
      compareSelB: doc.getElementById('ls-compare-sel-b'),
      compareStage: doc.getElementById('ls-compare-stage'),
      compareImgA: doc.getElementById('ls-compare-img-a'),
      compareImgB: doc.getElementById('ls-compare-img-b'),
      compareClipA: doc.getElementById('ls-compare-clip-a'),
      compareDivider: doc.getElementById('ls-compare-divider'),
      compareRange: doc.getElementById('ls-compare-range'),
      compareIssueWarn: doc.getElementById('ls-compare-issue-warn'),

      /* Check Old Copy */
      checkDropzone: doc.getElementById('ls-check-dropzone'),
      checkFileInput: doc.getElementById('ls-check-file-input'),
      checkResultCard: doc.getElementById('ls-check-result-card'),
      checkLoading: doc.getElementById('ls-check-loading'),
      checkVerdict: doc.getElementById('ls-check-verdict'),
      checkVerdictText: doc.getElementById('ls-check-verdict-text'),
      checkMeta: doc.getElementById('ls-check-meta'),
      checkSize: doc.getElementById('ls-check-size'),
      checkHash: doc.getElementById('ls-check-hash'),
      checkOpenMatchBtn: doc.getElementById('ls-check-open-match')
    };
  }

  /* =========================================================================
   * 4. TOOL 1: ZOOM CHECK, LIVE SYNCED MINI-MAP & STAMPED PNG SNAPSHOT
   * ========================================================================= */

  function getZoomBounds() {
    var w = (_elements && _elements.zoomStage && _elements.zoomStage.clientWidth) ? _elements.zoomStage.clientWidth : 320;
    var h = (_elements && _elements.zoomStage && _elements.zoomStage.clientHeight) ? _elements.zoomStage.clientHeight : 240;
    var s = clamp(_zoomLevel, MIN_ZOOM, MAX_ZOOM);
    return {
      w: w,
      h: h,
      s: s,
      maxX: (w * (s - 1)) / 2,
      maxY: (h * (s - 1)) / 2
    };
  }

  function applyZoomTransform() {
    if (!_elements) return;
    var b = getZoomBounds();
    _panX = clamp(_panX, -b.maxX, b.maxX);
    _panY = clamp(_panY, -b.maxY, b.maxY);

    if (_elements.zoomImg) {
      _elements.zoomImg.style.transform =
        'translate(' + _panX.toFixed(1) + 'px, ' + _panY.toFixed(1) + 'px) scale(' + b.s.toFixed(2) + ')';
    }
    if (_elements.zoomLevelText) {
      _elements.zoomLevelText.textContent = b.s.toFixed(1) + 'x';
    }
    if (_elements.zoomSlider) {
      _elements.zoomSlider.value = b.s.toFixed(1);
    }

    /* Live synced corner mini-map viewport rectangle */
    if (_elements.zoomMinimapBox) {
      var vwPct = 100 / b.s;
      var vhPct = 100 / b.s;
      var leftPct = (50 - (vwPct / 2)) - ((_panX / (b.w * b.s)) * 100);
      var topPct = (50 - (vhPct / 2)) - ((_panY / (b.h * b.s)) * 100);
      leftPct = clamp(leftPct, 0, Math.max(0, 100 - vwPct));
      topPct = clamp(topPct, 0, Math.max(0, 100 - vhPct));

      _elements.zoomMinimapBox.style.width = vwPct.toFixed(2) + '%';
      _elements.zoomMinimapBox.style.height = vhPct.toFixed(2) + '%';
      _elements.zoomMinimapBox.style.left = leftPct.toFixed(2) + '%';
      _elements.zoomMinimapBox.style.top = topPct.toFixed(2) + '%';
    }
  }

  function setZoomLevel(level) {
    _zoomLevel = clamp(Number(level) || 1, MIN_ZOOM, MAX_ZOOM);
    if (_zoomLevel <= 1.001) {
      _zoomLevel = 1;
      _panX = 0;
      _panY = 0;
    }
    applyZoomTransform();
  }

  function renderZoomStampBanner(proof) {
    if (!_elements || !proof) return;
    var i18n = getI18n();
    var st = proof.status || 'incomplete';
    var stampTxt = (i18n && i18n.semantic)
      ? i18n.semantic.getStatusInfo(st).snapshotStamp
      : tr('status.snapshot_stamp.' + st);

    if (_elements.zoomStampText) {
      _elements.zoomStampText.textContent = stampTxt;
    }
    if (_elements.zoomStampWarn) {
      var cls = hasOwn(BANNER_CLASS_BY_STATUS, st) ? BANNER_CLASS_BY_STATUS[st] : 'ls-banner-amber';
      _elements.zoomStampWarn.className = 'ls-banner ' + cls;
    }
  }

  function cleanupZoomState() {
    _zoomProofId = null;
    _zoomLevel = 1;
    _panX = 0;
    _panY = 0;
    _zoomDragging = false;
    _zoomDragPointerId = null;
    if (_elements) {
      if (_elements.zoomImg) {
        _elements.zoomImg.removeAttribute('src');
        _elements.zoomImg.style.transform = '';
      }
      if (_elements.zoomMinimapImg) {
        _elements.zoomMinimapImg.removeAttribute('src');
      }
    }
  }

  function openZoom(proofId) {
    if (!_initialized) init();
    var store = getStore();
    var shell = getShell();
    var proof = (store && store.proofs) ? store.proofs.getProof(proofId) : null;

    if (!proof) {
      if (shell && shell.showError) shell.showError('proof_not_found');
      return { ok: false, error: 'proof_not_found' };
    }

    /* Strict PIN Privacy Guard */
    var safe = store.proofs.getProofSafeSummary(proof);
    if (safe && safe.locked) {
      if (root && root.LiveSealShareQR && typeof root.LiveSealShareQR.openPinGate === 'function') {
        root.LiveSealShareQR.openPinGate('proof', proof.id, {
          onUnlock: function () {
            openZoom(proof.id);
          }
        });
      }
      return { ok: true, locked: true };
    }

    var retInfo = (store.proofs && typeof store.proofs.getRetentionInfo === 'function')
      ? store.proofs.getRetentionInfo(proof)
      : null;
    if ((retInfo && retInfo.expired) || !proof.thumbnail) {
      if (shell && shell.showError) {
        shell.showError((retInfo && retInfo.expired) ? 'media_state.expired' : 'result.missing_media');
      }
      return { ok: false, error: 'media_unavailable' };
    }

    if (!_elements) _elements = queryElements();
    _zoomProofId = proof.id;
    _zoomLevel = 1;
    _panX = 0;
    _panY = 0;

    if (_elements && _elements.zoomImg) {
      _elements.zoomImg.src = proof.thumbnail;
    }
    if (_elements && _elements.zoomMinimapImg) {
      _elements.zoomMinimapImg.src = proof.thumbnail;
    }
    renderZoomStampBanner(proof);

    if (shell && typeof shell.openSheet === 'function') {
      shell.openSheet('zoom', {
        triggerVoice: false,
        onClose: cleanupZoomState
      });
    }

    applyZoomTransform();
    setTimeout(applyZoomTransform, 40);

    var voice = getVoice();
    if (voice && typeof voice.enterStep === 'function') {
      voice.enterStep('sheet:zoom:' + proof.id, 'tool_zoom_guide');
    }

    emit('tools:zoom_open', { proofId: proof.id });
    return { ok: true, proofId: proof.id };
  }

  /* Draw contain-fitted rectangle helper for crisp snapshot export */
  function computeContainRect(srcW, srcH, boxX, boxY, boxW, boxH) {
    if (!srcW || !srcH || !boxW || !boxH) {
      return { x: boxX, y: boxY, w: boxW, h: boxH };
    }
    var srcRatio = srcW / srcH;
    var boxRatio = boxW / boxH;
    var drawW, drawH;
    if (srcRatio > boxRatio) {
      drawW = boxW;
      drawH = boxW / srcRatio;
    } else {
      drawH = boxH;
      drawW = boxH * srcRatio;
    }
    return {
      x: boxX + ((boxW - drawW) / 2),
      y: boxY + ((boxH - drawH) / 2),
      w: drawW,
      h: drawH
    };
  }

  function triggerDownloadBlobOrUrl(href, filename, revokeAfter) {
    var doc = _elements && _elements.doc ? _elements.doc : (root && root.document ? root.document : null);
    if (!doc || !doc.body) return false;
    var a = doc.createElement('a');
    a.href = href;
    a.download = filename;
    a.style.display = 'none';
    doc.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      if (revokeAfter && root && root.URL && typeof root.URL.revokeObjectURL === 'function') {
        try { root.URL.revokeObjectURL(href); } catch (_err) {}
      }
    }, 1500);
    return true;
  }

  function saveZoomSnapshot() {
    if (!_zoomProofId || !_elements || !_elements.zoomImg) return { ok: false };
    var store = getStore();
    var i18n = getI18n();
    var shell = getShell();
    var proof = (store && store.proofs) ? store.proofs.getProof(_zoomProofId) : null;
    if (!proof || !proof.thumbnail) {
      if (shell && shell.showError) shell.showError('proof_not_found');
      return { ok: false, error: 'proof_not_found' };
    }

    var img = _elements.zoomImg;
    if (!img.complete || !img.naturalWidth || !img.naturalHeight) {
      if (shell && shell.showError) shell.showError('media_read_failed');
      return { ok: false, error: 'image_not_ready' };
    }

    try {
      var canvas = _elements.doc.createElement('canvas');
      canvas.width = SNAPSHOT_W;
      canvas.height = SNAPSHOT_TOTAL_H;
      var ctx = canvas.getContext('2d');
      if (!ctx) return { ok: false, error: 'canvas_unavailable' };

      /* 1. Dark viewport background */
      ctx.fillStyle = '#0B0D11';
      ctx.fillRect(0, 0, SNAPSHOT_W, SNAPSHOT_IMG_H);

      /* 2. Draw zoomed & panned image inside clipped viewport */
      var b = getZoomBounds();
      var panRatioX = b.w > 0 ? (_panX / b.w) : 0;
      var panRatioY = b.h > 0 ? (_panY / b.h) : 0;
      var fit = computeContainRect(img.naturalWidth, img.naturalHeight, 0, 0, SNAPSHOT_W, SNAPSHOT_IMG_H);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, SNAPSHOT_W, SNAPSHOT_IMG_H);
      ctx.clip();
      ctx.translate((SNAPSHOT_W / 2) + (panRatioX * SNAPSHOT_W), (SNAPSHOT_IMG_H / 2) + (panRatioY * SNAPSHOT_IMG_H));
      ctx.scale(b.s, b.s);
      ctx.drawImage(img, fit.x - (SNAPSHOT_W / 2), fit.y - (SNAPSHOT_IMG_H / 2), fit.w, fit.h);
      ctx.restore();

      /* 3. Draw corner Full-View Mini-Map inset (prevents out-of-context crop abuse!) */
      var mmW = 200;
      var mmH = 142;
      var mmX = SNAPSHOT_W - mmW - 18;
      var mmY = SNAPSHOT_IMG_H - mmH - 18;

      ctx.fillStyle = '#000000';
      ctx.fillRect(mmX, mmY, mmW, mmH);
      var mmFit = computeContainRect(img.naturalWidth, img.naturalHeight, mmX, mmY, mmW, mmH);
      ctx.save();
      ctx.globalAlpha = 0.86;
      ctx.drawImage(img, mmFit.x, mmFit.y, mmFit.w, mmFit.h);
      ctx.restore();

      var vwFrac = 1 / b.s;
      var vhFrac = 1 / b.s;
      var leftFrac = clamp((0.5 - (vwFrac / 2)) - (panRatioX / b.s), 0, Math.max(0, 1 - vwFrac));
      var topFrac = clamp((0.5 - (vhFrac / 2)) - (panRatioY / b.s), 0, Math.max(0, 1 - vhFrac));

      ctx.fillStyle = 'rgba(52, 211, 153, 0.18)';
      ctx.fillRect(mmX + (leftFrac * mmW), mmY + (topFrac * mmH), vwFrac * mmW, vhFrac * mmH);
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 3;
      ctx.strokeRect(mmX + (leftFrac * mmW), mmY + (topFrac * mmH), vwFrac * mmW, vhFrac * mmH);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 2;
      ctx.strokeRect(mmX, mmY, mmW, mmH);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.fillRect(mmX + 6, mmY + mmH - 26, 94, 20);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(tr('zoom.full_view_label'), mmX + 11, mmY + mmH - 16);

      /* 4. Draw color-coded Status Warning Stamp Bar at bottom of PNG */
      var st = proof.status || 'incomplete';
      var pal = hasOwn(STAMP_COLORS, st) ? STAMP_COLORS[st] : STAMP_COLORS.incomplete;
      var stampLine = (i18n && i18n.semantic)
        ? i18n.semantic.getStatusInfo(st).snapshotStamp
        : tr('status.snapshot_stamp.' + st);
      var dtStr = (i18n && i18n.format) ? i18n.format.dateTime(proof.createdAt) : '';
      var metaLine = 'LiveSeal  •  ' + (proof.matchCode || '') + '  •  ' + b.s.toFixed(1) + 'x  •  ' + dtStr;

      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, SNAPSHOT_IMG_H, SNAPSHOT_W, SNAPSHOT_BAR_H);
      ctx.fillStyle = pal.border;
      ctx.fillRect(0, SNAPSHOT_IMG_H, SNAPSHOT_W, 4);

      ctx.fillStyle = pal.ink;
      ctx.font = 'bold 20px sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(stampLine, 22, SNAPSHOT_IMG_H + 16, SNAPSHOT_W - 44);

      ctx.font = '600 15px monospace';
      ctx.fillText(metaLine, 22, SNAPSHOT_IMG_H + 52, SNAPSHOT_W - 44);

      var safeCode = String(proof.matchCode || 'proof').replace(/[^A-Za-z0-9_-]/g, '');
      var filename = 'liveseal-zoom-' + safeCode + '.png';

      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(function (blob) {
          if (blob && root && root.URL && typeof root.URL.createObjectURL === 'function') {
            var url = root.URL.createObjectURL(blob);
            triggerDownloadBlobOrUrl(url, filename, true);
          } else {
            triggerDownloadBlobOrUrl(canvas.toDataURL('image/png'), filename, false);
          }
          if (shell && shell.showSuccess) shell.showSuccess('zoom.saved_toast');
        }, 'image/png');
      } else {
        triggerDownloadBlobOrUrl(canvas.toDataURL('image/png'), filename, false);
        if (shell && shell.showSuccess) shell.showSuccess('zoom.saved_toast');
      }

      emit('tools:zoom_saved', { proofId: proof.id, zoomLevel: b.s });
      return { ok: true, filename: filename };
    } catch (_err) {
      if (shell && shell.showError) shell.showError('unknown_error');
      return { ok: false, error: 'snapshot_failed' };
    }
  }

  /* =========================================================================
   * 5. TOOL 2: BEFORE & AFTER COMPARE SLIDER (ZERO TEXT SLICING, NO STRETCH)
   * ========================================================================= */

  function applyCompareSplit(pct) {
    _compareSplitPct = clamp(Number(pct), 0, 100);
    if (!_elements) return;
    var rightInset = (100 - _compareSplitPct).toFixed(2) + '%';
    if (_elements.compareClipA) {
      _elements.compareClipA.style.clipPath = 'inset(0 ' + rightInset + ' 0 0)';
      _elements.compareClipA.style.webkitClipPath = 'inset(0 ' + rightInset + ' 0 0)';
    }
    if (_elements.compareDivider) {
      _elements.compareDivider.style.left = _compareSplitPct.toFixed(2) + '%';
    }
    if (_elements.compareRange) {
      _elements.compareRange.value = String(Math.round(_compareSplitPct));
    }
  }

  function findCompareSummary(id) {
    for (var i = 0; i < _compareList.length; i++) {
      if (_compareList[i].id === id) return _compareList[i];
    }
    return null;
  }

  function buildCompareOptionText(summary) {
    var i18n = getI18n();
    var catLbl = (i18n && i18n.semantic)
      ? i18n.semantic.getCategoryLabel(summary.categoryId)
      : tr('cat.' + summary.categoryId);
    var stTag = (i18n && i18n.semantic)
      ? i18n.semantic.getStatusInfo(summary.status).tag
      : tr('status.tag.' + summary.status);
    var title = summary.customTitle || catLbl;
    return title + ' • ' + (summary.matchCode || '') + ' (' + stTag + ')';
  }

  function populateCompareSelect(selectEl, selectedId) {
    if (!selectEl || !_elements) return;
    clearChildren(selectEl);
    var frag = _elements.doc.createDocumentFragment();
    for (var i = 0; i < _compareList.length; i++) {
      var s = _compareList[i];
      var opt = _elements.doc.createElement('option');
      opt.value = s.id;
      opt.textContent = buildCompareOptionText(s);
      if (s.id === selectedId) opt.selected = true;
      frag.appendChild(opt);
    }
    selectEl.appendChild(frag);
  }

  function renderCompareImagesAndWarnings() {
    if (!_elements) return;
    var sumA = findCompareSummary(_compareIdA);
    var sumB = findCompareSummary(_compareIdB);

    if (_elements.compareImgA) {
      if (sumA && sumA.thumbnail) _elements.compareImgA.src = sumA.thumbnail;
      else _elements.compareImgA.removeAttribute('src');
    }
    if (_elements.compareImgB) {
      if (sumB && sumB.thumbnail) _elements.compareImgB.src = sumB.thumbnail;
      else _elements.compareImgB.removeAttribute('src');
    }

    var hasIssue = false;
    if (sumA && sumA.status !== 'live' && sumA.status !== 'decided') hasIssue = true;
    if (sumB && sumB.status !== 'live' && sumB.status !== 'decided') hasIssue = true;

    if (_elements.compareIssueWarn) {
      _elements.compareIssueWarn.hidden = !hasIssue;
    }
  }

  function refreshCompareSheet() {
    var store = getStore();
    var shell = getShell();
    _compareList = (store && store.proofs && typeof store.proofs.listComparableProofs === 'function')
      ? store.proofs.listComparableProofs()
      : [];

    if (_compareList.length < 2) {
      if (_compareOpen && shell && typeof shell.closeSheet === 'function') {
        shell.closeSheet('compare');
      }
      return false;
    }

    if (!findCompareSummary(_compareIdA)) {
      _compareIdA = _compareList[1].id; /* Older of the latest two as "Before" */
    }
    if (!findCompareSummary(_compareIdB) || _compareIdB === _compareIdA) {
      _compareIdB = (_compareList[0].id !== _compareIdA) ? _compareList[0].id : _compareList[1].id;
    }

    if (_elements) {
      populateCompareSelect(_elements.compareSelA, _compareIdA);
      populateCompareSelect(_elements.compareSelB, _compareIdB);
    }
    renderCompareImagesAndWarnings();
    applyCompareSplit(_compareSplitPct);
    return true;
  }

  function cleanupCompareState() {
    _compareOpen = false;
    _compareDragging = false;
    _comparePointerId = null;
    if (_elements) {
      if (_elements.compareImgA) _elements.compareImgA.removeAttribute('src');
      if (_elements.compareImgB) _elements.compareImgB.removeAttribute('src');
    }
  }

  function openCompare(opts) {
    if (!_initialized) init();
    var options = (opts && typeof opts === 'object') ? opts : {};
    var store = getStore();
    var shell = getShell();

    _compareList = (store && store.proofs && typeof store.proofs.listComparableProofs === 'function')
      ? store.proofs.listComparableProofs()
      : [];

    if (_compareList.length < 2) {
      if (shell && shell.showError) shell.showError('need_two_proofs_compare');
      return { ok: false, error: 'need_two_proofs_compare' };
    }

    if (!_elements) _elements = queryElements();
    _compareIdA = options.proofIdA || _compareList[1].id;
    _compareIdB = options.proofIdB || _compareList[0].id;
    if (_compareIdA === _compareIdB) {
      _compareIdB = (_compareList[0].id !== _compareIdA) ? _compareList[0].id : _compareList[1].id;
    }
    _compareSplitPct = 50;
    _compareOpen = true;

    refreshCompareSheet();

    if (shell && typeof shell.openSheet === 'function') {
      shell.openSheet('compare', {
        triggerVoice: false,
        onClose: cleanupCompareState
      });
    }

    var voice = getVoice();
    if (voice && typeof voice.enterStep === 'function') {
      voice.enterStep('sheet:compare', 'tool_compare_guide');
    }

    emit('tools:compare_open', { proofIdA: _compareIdA, proofIdB: _compareIdB });
    return { ok: true, proofIdA: _compareIdA, proofIdB: _compareIdB };
  }

  function updateCompareFromPointer(clientX) {
    if (!_elements || !_elements.compareStage) return;
    var rect = _elements.compareStage.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    var pct = ((clientX - rect.left) / rect.width) * 100;
    applyCompareSplit(pct);
  }

  /* =========================================================================
   * 6. TOOL 3: CHECK OLD COPY (STREAMING SHA-256 + PRIVACY-SAFE LOCKED MATCH)
   * ========================================================================= */

  function renderCheckResultState() {
    if (!_elements || !_lastCheckState) return;
    var st = _lastCheckState;
    var i18n = getI18n();

    if (_elements.checkResultCard) _elements.checkResultCard.hidden = false;

    if (st.status === 'computing') {
      if (_elements.checkLoading) {
        _elements.checkLoading.hidden = false;
        var pctTxt = typeof st.progress === 'number' ? (' (' + st.progress + '%)') : '';
        _elements.checkLoading.textContent = tr('check.computing') + pctTxt;
      }
      if (_elements.checkVerdict) _elements.checkVerdict.hidden = true;
      if (_elements.checkMeta) _elements.checkMeta.hidden = true;
      if (_elements.checkOpenMatchBtn) _elements.checkOpenMatchBtn.hidden = true;
      return;
    }

    if (_elements.checkLoading) _elements.checkLoading.hidden = true;

    if (st.status === 'error') {
      if (_elements.checkVerdict) {
        _elements.checkVerdict.hidden = false;
        _elements.checkVerdict.className = 'ls-banner ls-banner-red';
      }
      if (_elements.checkVerdictText) {
        _elements.checkVerdictText.textContent = (i18n && i18n.semantic)
          ? i18n.semantic.getErrorText(st.error || 'file_read_failed')
          : tr('err.file_read_failed');
      }
      if (_elements.checkMeta) _elements.checkMeta.hidden = true;
      if (_elements.checkOpenMatchBtn) _elements.checkOpenMatchBtn.hidden = true;
      return;
    }

    /* Completed SHA-256 check */
    if (_elements.checkMeta) _elements.checkMeta.hidden = false;
    if (_elements.checkSize) {
      _elements.checkSize.textContent = (i18n && i18n.format)
        ? i18n.format.bytes(st.sizeBytes)
        : (st.sizeBytes + ' B');
    }
    if (_elements.checkHash) {
      _elements.checkHash.textContent = st.hashHex || '';
    }

    /* Refresh lookup live so if user just unlocked a locked proof, banner updates honestly */
    var store = getStore();
    var match = (store && store.proofs && st.hashHex && typeof store.proofs.findProofByVideoHash === 'function')
      ? store.proofs.findProofByVideoHash(st.hashHex)
      : st.match;
    st.match = match;

    if (_elements.checkVerdict && _elements.checkVerdictText) {
      _elements.checkVerdict.hidden = false;
      if (match && match.found && match.locked) {
        /* Rule #7 Privacy Guard: reveal ONLY matchCode, never locked title/thumbnail/status */
        _elements.checkVerdict.className = 'ls-banner ls-banner-amber';
        _elements.checkVerdictText.textContent = tr('check.match_locked', { code: match.matchCode || '' });
      } else if (match && match.found) {
        _elements.checkVerdict.className = 'ls-banner ls-banner-green';
        _elements.checkVerdictText.textContent = tr('check.match_found', { code: match.matchCode || '' });
      } else {
        _elements.checkVerdict.className = 'ls-banner ls-banner-red';
        _elements.checkVerdictText.textContent = tr('check.no_match');
      }
    }

    if (_elements.checkOpenMatchBtn) {
      var hasTarget = Boolean(match && match.found && match.proofId);
      _elements.checkOpenMatchBtn.hidden = !hasTarget;
      if (hasTarget) {
        var btnKey = match.locked ? 'pin.unlock_btn' : 'action.open';
        _elements.checkOpenMatchBtn.setAttribute('data-i18n', btnKey);
        _elements.checkOpenMatchBtn.textContent = tr(btnKey);
      }
    }
  }

  function checkFile(file) {
    if (!_initialized) init();
    if (!_elements) _elements = queryElements();
    var cryptoQR = getCrypto();
    var store = getStore();
    var shell = getShell();

    if (!file || typeof file.size !== 'number') {
      _lastCheckState = { status: 'error', error: 'file_read_failed' };
      renderCheckResultState();
      return Promise.resolve({ ok: false, error: 'file_read_failed' });
    }

    if (!cryptoQR || !cryptoQR.sha256 || typeof cryptoQR.sha256.blob !== 'function') {
      _lastCheckState = { status: 'error', error: 'unknown_error' };
      renderCheckResultState();
      return Promise.resolve({ ok: false, error: 'crypto_unavailable' });
    }

    _checkSeq += 1;
    var seq = _checkSeq;
    _lastCheckState = { status: 'computing', progress: 0 };
    renderCheckResultState();

    return cryptoQR.sha256.blob(file, function (pct) {
      if (seq !== _checkSeq) return;
      _lastCheckState.progress = pct;
      renderCheckResultState();
    }).then(function (res) {
      if (seq !== _checkSeq) return { ok: false, superseded: true };
      if (!res || !res.ok || !res.hashHex) {
        _lastCheckState = { status: 'error', error: (res && res.error) || 'file_read_failed' };
        renderCheckResultState();
        if (shell && shell.showError) shell.showError(_lastCheckState.error);
        return { ok: false, error: _lastCheckState.error };
      }

      var match = (store && store.proofs && typeof store.proofs.findProofByVideoHash === 'function')
        ? store.proofs.findProofByVideoHash(res.hashHex)
        : { found: false };

      _lastCheckState = {
        status: 'done',
        sizeBytes: res.sizeBytes,
        hashHex: res.hashHex,
        match: match
      };
      renderCheckResultState();
      emit('tools:copy_checked', { matched: Boolean(match && match.found), locked: Boolean(match && match.locked) });
      return { ok: true, hashHex: res.hashHex, sizeBytes: res.sizeBytes, match: match };
    }, function () {
      if (seq !== _checkSeq) return { ok: false, superseded: true };
      _lastCheckState = { status: 'error', error: 'file_read_failed' };
      renderCheckResultState();
      return { ok: false, error: 'file_read_failed' };
    });
  }

  function handleOpenCheckedMatch() {
    if (!_lastCheckState || !_lastCheckState.match || !_lastCheckState.match.found) return;
    var match = _lastCheckState.match;
    var pid = match.proofId;
    if (!pid) return;

    if (match.locked && root && root.LiveSealShareQR && typeof root.LiveSealShareQR.openPinGate === 'function') {
      root.LiveSealShareQR.openPinGate('proof', pid, {
        onUnlock: function () {
          renderCheckResultState();
          if (root.LiveSealResult && typeof root.LiveSealResult.openProof === 'function') {
            root.LiveSealResult.openProof(pid);
          }
        }
      });
      return;
    }

    if (root && root.LiveSealResult && typeof root.LiveSealResult.openProof === 'function') {
      root.LiveSealResult.openProof(pid);
    } else {
      var shell = getShell();
      if (shell && typeof shell.navigate === 'function') {
        shell.navigate('result', { proofId: pid }, { triggerVoice: false });
      }
    }
  }

  function clearCheckResult() {
    _checkSeq += 1;
    _lastCheckState = null;
    if (_elements && _elements.checkResultCard) {
      _elements.checkResultCard.hidden = true;
    }
  }

  /* =========================================================================
   * 7. DOM EVENT BINDING & LIFECYCLE SUBSCRIPTIONS
   * ========================================================================= */

  function bindOnce(el, eventName, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    var flag = 'data-ls-tools-' + eventName;
    if (el.getAttribute(flag) === '1') return;
    el.setAttribute(flag, '1');
    el.addEventListener(eventName, handler);
  }

  function attachDOMListeners() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    /* --- Zoom Check Listeners --- */
    bindOnce(_elements.zoomSlider, 'input', function () {
      setZoomLevel(_elements.zoomSlider.value);
    });

    bindOnce(_elements.zoomStage, 'pointerdown', function (evt) {
      if (evt.button !== undefined && evt.button !== 0) return;
      evt.preventDefault();

      _zoomMoved = false;
      _zoomDragStartX = evt.clientX;
      _zoomDragStartY = evt.clientY;
      _zoomOriginPanX = _panX;
      _zoomOriginPanY = _panY;
      _zoomDragPointerId = evt.pointerId;
      _zoomDragging = (_zoomLevel > 1);

      if (_zoomDragging && typeof _elements.zoomStage.setPointerCapture === 'function') {
        try { _elements.zoomStage.setPointerCapture(evt.pointerId); } catch (_err) {}
      }
    });

    bindOnce(_elements.zoomStage, 'pointermove', function (evt) {
      if (_zoomDragPointerId === null || evt.pointerId !== _zoomDragPointerId) return;
      var dx = evt.clientX - _zoomDragStartX;
      var dy = evt.clientY - _zoomDragStartY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        _zoomMoved = true;
      }
      if (!_zoomDragging) return;
      _panX = _zoomOriginPanX + dx;
      _panY = _zoomOriginPanY + dy;
      applyZoomTransform();
    });

    var endZoomDrag = function (evt) {
      if (_zoomDragPointerId !== null && evt && evt.pointerId !== _zoomDragPointerId) return;
      var wasMoved = _zoomMoved;
      _zoomDragging = false;
      _zoomDragPointerId = null;
      _zoomMoved = false;

      if (!wasMoved && evt && evt.type === 'pointerup') {
        var now = Date.now();
        if ((now - _lastZoomTapMs) <= DOUBLE_TAP_MS) {
          _lastZoomTapMs = 0;
          setZoomLevel(_zoomLevel > 1.2 ? 1 : 2);
        } else {
          _lastZoomTapMs = now;
        }
      } else if (wasMoved) {
        _lastZoomTapMs = 0;
      }
    };
    bindOnce(_elements.zoomStage, 'pointerup', endZoomDrag);
    bindOnce(_elements.zoomStage, 'pointercancel', endZoomDrag);

    bindOnce(_elements.zoomSaveBtn, 'click', saveZoomSnapshot);

    /* --- Compare Slider Listeners --- */
    bindOnce(_elements.compareSelA, 'change', function () {
      var nextA = _elements.compareSelA.value;
      if (nextA === _compareIdB && _compareList.length >= 2) {
        _compareIdB = _compareIdA;
        if (_elements.compareSelB) _elements.compareSelB.value = _compareIdB;
      }
      _compareIdA = nextA;
      renderCompareImagesAndWarnings();
    });

    bindOnce(_elements.compareSelB, 'change', function () {
      var nextB = _elements.compareSelB.value;
      if (nextB === _compareIdA && _compareList.length >= 2) {
        _compareIdA = _compareIdB;
        if (_elements.compareSelA) _elements.compareSelA.value = _compareIdA;
      }
      _compareIdB = nextB;
      renderCompareImagesAndWarnings();
    });

    bindOnce(_elements.compareRange, 'input', function () {
      applyCompareSplit(_elements.compareRange.value);
    });

    bindOnce(_elements.compareStage, 'pointerdown', function (evt) {
      if (evt.button !== undefined && evt.button !== 0) return;
      _compareDragging = true;
      _comparePointerId = evt.pointerId;
      updateCompareFromPointer(evt.clientX);
      if (typeof _elements.compareStage.setPointerCapture === 'function') {
        try { _elements.compareStage.setPointerCapture(evt.pointerId); } catch (_err) {}
      }
    });

    bindOnce(_elements.compareStage, 'pointermove', function (evt) {
      if (!_compareDragging || evt.pointerId !== _comparePointerId) return;
      updateCompareFromPointer(evt.clientX);
    });

    var endCompareDrag = function (evt) {
      if (!_compareDragging) return;
      if (evt && _comparePointerId !== null && evt.pointerId !== _comparePointerId) return;
      _compareDragging = false;
      _comparePointerId = null;
    };
    bindOnce(_elements.compareStage, 'pointerup', endCompareDrag);
    bindOnce(_elements.compareStage, 'pointercancel', endCompareDrag);

    /* --- Check Old Copy Listeners --- */
    bindOnce(_elements.checkFileInput, 'click', function () {
      /* Preserve current Check tab context in case low-RAM Android reloads tab during file picker */
      var store = getStore();
      if (store && store.drafts && typeof store.drafts.saveUiContext === 'function') {
        store.drafts.saveUiContext({ view: 'check', savedAt: Date.now() });
      }
    });

    bindOnce(_elements.checkFileInput, 'change', function () {
      var files = _elements.checkFileInput.files;
      var file = (files && files.length > 0) ? files[0] : null;
      _elements.checkFileInput.value = '';
      if (file) checkFile(file);
    });

    bindOnce(_elements.checkDropzone, 'dragover', function (evt) {
      evt.preventDefault();
    });

    bindOnce(_elements.checkDropzone, 'drop', function (evt) {
      evt.preventDefault();
      var dt = evt.dataTransfer;
      if (dt && dt.files && dt.files.length > 0) {
        checkFile(dt.files[0]);
      }
    });

    bindOnce(_elements.checkOpenMatchBtn, 'click', handleOpenCheckedMatch);

    if (!_resizeBound && root && typeof root.addEventListener === 'function') {
      _resizeBound = true;
      root.addEventListener('resize', function () {
        if (_zoomProofId) applyZoomTransform();
      });
    }
  }

  function attachSubscriptions() {
    if (_unsubs.length > 0) return;

    var store = getStore();
    if (store && typeof store.subscribe === 'function') {
      _unsubs.push(store.subscribe('lang:change', function () {
        if (_zoomProofId) {
          var p = store.proofs ? store.proofs.getProof(_zoomProofId) : null;
          if (p) renderZoomStampBanner(p);
        }
        if (_compareOpen) refreshCompareSheet();
        if (_lastCheckState) renderCheckResultState();
      }));

      _unsubs.push(store.subscribe('proof:change', function (payload) {
        var shell = getShell();
        if (payload && payload.action === 'reset_all') {
          clearCheckResult();
        }
        if (_zoomProofId) {
          var zp = store.proofs ? store.proofs.getProof(_zoomProofId) : null;
          var zs = zp ? store.proofs.getProofSafeSummary(zp) : null;
          if (!zp || (zs && zs.locked)) {
            if (shell) shell.closeSheet('zoom');
          } else {
            renderZoomStampBanner(zp);
          }
        }
        if (_compareOpen) refreshCompareSheet();
        if (_lastCheckState) renderCheckResultState();
      }));

      _unsubs.push(store.subscribe('pin:lock_change', function () {
        var shell = getShell();
        if (_zoomProofId) {
          var zp = store.proofs ? store.proofs.getProof(_zoomProofId) : null;
          var zs = zp ? store.proofs.getProofSafeSummary(zp) : null;
          if (!zp || (zs && zs.locked)) {
            if (shell) shell.closeSheet('zoom');
          }
        }
        if (_compareOpen) refreshCompareSheet();
        if (_lastCheckState) renderCheckResultState();
      }));
    } else {
      var i18nOnly = getI18n();
      if (i18nOnly && typeof i18nOnly.onChange === 'function') {
        _unsubs.push(i18nOnly.onChange(function () {
          if (_compareOpen) refreshCompareSheet();
          if (_lastCheckState) renderCheckResultState();
        }));
      }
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
    var autoBootTools = function () {
      if (root.LiveSealApp && typeof root.LiveSealApp.init === 'function') return;
      if (!_initialized) init();
    };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () {
        setTimeout(autoBootTools, 150);
      });
    } else {
      setTimeout(autoBootTools, 150);
    }
  }

  /* =========================================================================
   * 8. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 12..14)
   * ========================================================================= */

  return {
    init: init,
    subscribe: subscribe,
    openZoom: openZoom,
    setZoomLevel: setZoomLevel,
    saveZoomSnapshot: saveZoomSnapshot,
    openCompare: openCompare,
    applyCompareSplit: applyCompareSplit,
    checkFile: checkFile,
    clearCheckResult: clearCheckResult
  };
}));
