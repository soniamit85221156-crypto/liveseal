/**
 * LiveSeal — Chunk 9: Result Card, Rock-Solid Playback, 2-Second Buyer Decision
 *                     & Honest Inspection Details Controller
 * Target path in repository: liveseal/js/result-view.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Full < Back button navigation, single-line LS-XXX match code, non-overlapping
 *   SEALED stamp (ONLY on 'live' or 'decided' from 'live' — never on incomplete,
 *   offline, or changed).
 * - Automatic receiptHash & chunk continuity integrity verification on open.
 * - Privacy-first PIN gate enforcement: locked proofs NEVER render title, thumbnail,
 *   video, status, or inspection metadata into the DOM.
 * - Rock-solid video playback: tap-on-video never pauses, explicit Play/Pause/Replay,
 *   live ticking timer & progress bar (with MediaRecorder WebM Infinity-duration fix),
 *   seekable progress track, milestone timeline seeking, and clean ObjectURL revocation.
 * - Strictly gated Buyer 2-Second Hold decision controls: HIDDEN on view-only links;
 *   visible ONLY with a verified private buyerKey on an undecided 'live' proof;
 *   suppresses Android long-press context menu for smooth 2-second hold completion.
 * - 100% XSS-safe DOM construction (zero innerHTML) and non-destructive language
 *   switching (keeps video playing and playback position intact).
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealResult = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS
   * ========================================================================= */

  var HOLD_DURATION_MS = 2000;
  var HOLD_TICK_MS = 30;
  var PLAYBACK_TICK_MS = 120;

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _currentProofId = null;
  var _activeBuyerKey = null;
  var _countedViewProofId = null;

  /* Playback state */
  var _activeObjectUrl = null;
  var _mediaLoadSeq = 0;
  var _hasPlayableVideo = false;
  var _effectiveDuration = 0;
  var _isPlaying = false;
  var _isEnded = false;
  var _playTickTimer = null;

  /* 2-second hold state */
  var _holdOutcome = null;
  var _holdBtnEl = null;
  var _holdStartMs = 0;
  var _holdTimer = null;
  var _decisionInFlight = false;

  /* DOM & Event Bus */
  var _elements = null;
  var _listeners = Object.create(null);
  var _unsubs = [];
  var _globalBound = false;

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
    return function unsubscribeResult() {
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
      view: doc.getElementById('view-result'),
      backBtn: doc.getElementById('ls-result-back'),
      matchCode: doc.getElementById('ls-result-match-code'),
      sealedBadge: doc.getElementById('ls-result-sealed-badge'),
      shield: doc.getElementById('ls-result-shield'),
      verdictCard: doc.getElementById('ls-result-verdict'),
      statusTag: doc.getElementById('ls-result-status-tag'),
      pinPill: doc.getElementById('ls-result-pin-pill'),
      headline: doc.getElementById('ls-result-headline'),
      explain: doc.getElementById('ls-result-explain'),

      /* Player & Timeline */
      playerCard: doc.getElementById('ls-result-player-card'),
      mediaStage: doc.getElementById('ls-result-media-stage'),
      video: doc.getElementById('ls-result-video'),
      thumb: doc.getElementById('ls-result-thumb'),
      mediaEmpty: doc.getElementById('ls-result-media-empty'),
      mediaEmptyTitle: doc.getElementById('ls-result-media-empty-title'),
      mediaEmptyDesc: doc.getElementById('ls-result-media-empty-desc'),
      playBtn: doc.getElementById('ls-result-play-btn'),
      playLabel: doc.getElementById('ls-result-play-label'),
      progressTrack: doc.getElementById('ls-result-progress-track'),
      progressFill: doc.getElementById('ls-result-progress-fill'),
      timeDisplay: doc.getElementById('ls-result-time'),
      timelineWrap: doc.getElementById('ls-result-timeline-wrap'),
      timelineList: doc.getElementById('ls-result-timeline-list'),

      /* Metadata & Buyer Decision */
      titleEl: doc.getElementById('ls-result-title'),
      submetaEl: doc.getElementById('ls-result-submeta'),
      renameBtn: doc.getElementById('ls-result-rename-btn'),
      buyerDecisionBox: doc.getElementById('ls-buyer-decision-box'),
      holdApproveBtn: doc.getElementById('ls-btn-hold-approve'),
      holdReRecordBtn: doc.getElementById('ls-btn-hold-rerecord'),
      decisionLockedBox: doc.getElementById('ls-decision-locked-box'),
      decisionLockedText: doc.getElementById('ls-decision-locked-text'),

      /* Action Buttons & Inspection */
      shareBtn: doc.getElementById('ls-result-btn-share'),
      reportBtn: doc.getElementById('ls-result-btn-report'),
      zoomBtn: doc.getElementById('ls-result-btn-zoom'),
      folderBtn: doc.getElementById('ls-result-btn-folder'),
      inspectAccordion: doc.getElementById('ls-inspect-accordion'),
      inspectList: doc.getElementById('ls-inspect-list'),
      inspectChunks: doc.getElementById('ls-inspect-chunks'),
      deleteBtn: doc.getElementById('ls-result-delete-btn')
    };
  }

  /* =========================================================================
   * 4. MEDIA & OBJECT URL CLEANUP + PLAYBACK ENGINE
   * ========================================================================= */

  function stopPlaybackTimer() {
    if (_playTickTimer) {
      clearInterval(_playTickTimer);
      _playTickTimer = null;
    }
  }

  function startPlaybackTimer() {
    stopPlaybackTimer();
    _playTickTimer = setInterval(function () {
      if (!_isPlaying) {
        stopPlaybackTimer();
        return;
      }
      syncPlaybackProgressUI();
    }, PLAYBACK_TICK_MS);
  }

  function releaseMediaResources() {
    _mediaLoadSeq += 1;
    stopPlaybackTimer();
    _hasPlayableVideo = false;
    _isPlaying = false;
    _isEnded = false;

    if (_elements && _elements.video) {
      try { _elements.video.pause(); } catch (_e1) {}
      try {
        _elements.video.removeAttribute('src');
        if (typeof _elements.video.load === 'function') _elements.video.load();
      } catch (_e2) {}
      _elements.video.hidden = true;
    }

    if (_activeObjectUrl && root && root.URL && typeof root.URL.revokeObjectURL === 'function') {
      try { root.URL.revokeObjectURL(_activeObjectUrl); } catch (_e3) {}
    }
    _activeObjectUrl = null;
  }

  function getPlayableDuration() {
    if (_elements && _elements.video) {
      var vd = _elements.video.duration;
      if (typeof vd === 'number' && isFinite(vd) && vd > 0) {
        return vd;
      }
    }
    return _effectiveDuration > 0 ? _effectiveDuration : 0;
  }

  function syncPlayButtonLabel() {
    if (!_elements || !_elements.playLabel) return;
    var key = 'result.play';
    if (_isPlaying) key = 'result.pause';
    else if (_isEnded) key = 'result.replay';
    _elements.playLabel.setAttribute('data-i18n', key);
    _elements.playLabel.textContent = tr(key);
    if (_elements.playBtn) {
      _elements.playBtn.disabled = !_hasPlayableVideo;
    }
  }

  function syncPlaybackProgressUI(forcePct) {
    if (!_elements) return;
    var dur = getPlayableDuration();
    var cur = 0;
    if (_elements.video && _hasPlayableVideo) {
      cur = typeof _elements.video.currentTime === 'number' && isFinite(_elements.video.currentTime)
        ? _elements.video.currentTime
        : 0;
    }
    if (_isEnded && dur > 0) {
      cur = dur;
    }

    var pct;
    if (typeof forcePct === 'number') {
      pct = Math.max(0, Math.min(100, forcePct));
    } else if (dur > 0) {
      pct = Math.max(0, Math.min(100, (cur / dur) * 100));
    } else {
      pct = 0;
    }

    if (_elements.progressFill) {
      _elements.progressFill.style.width = pct.toFixed(1) + '%';
    }
    if (_elements.progressTrack) {
      _elements.progressTrack.setAttribute('aria-valuenow', String(Math.round(pct)));
    }
    if (_elements.timeDisplay) {
      var shownCur = dur > 0 ? Math.min(Math.round(dur), Math.floor(cur)) : 0;
      _elements.timeDisplay.textContent = formatDur(shownCur) + ' / ' + formatDur(Math.round(dur));
    }
  }

  function togglePlayPause() {
    if (!_elements || !_elements.video || !_hasPlayableVideo) return;
    var v = _elements.video;
    if (_isPlaying && !v.paused) {
      try { v.pause(); } catch (_e) {}
      _isPlaying = false;
      stopPlaybackTimer();
      syncPlayButtonLabel();
      syncPlaybackProgressUI();
      return;
    }

    if (_isEnded) {
      try { v.currentTime = 0; } catch (_e2) {}
      _isEnded = false;
    }

    var p;
    try {
      p = v.play();
    } catch (_e3) {
      _isPlaying = false;
      syncPlayButtonLabel();
      return;
    }

    if (p && typeof p.then === 'function') {
      p.then(function () {
        _isPlaying = true;
        _isEnded = false;
        syncPlayButtonLabel();
        startPlaybackTimer();
      }, function () {
        _isPlaying = false;
        stopPlaybackTimer();
        syncPlayButtonLabel();
      });
    } else {
      _isPlaying = true;
      _isEnded = false;
      syncPlayButtonLabel();
      startPlaybackTimer();
    }
  }

  function seekToSeconds(targetSec) {
    if (!_elements || !_elements.video || !_hasPlayableVideo) return;
    var dur = getPlayableDuration();
    if (dur <= 0) return;
    var clamped = Math.max(0, Math.min(dur, Number(targetSec) || 0));
    try {
      _elements.video.currentTime = clamped;
    } catch (_err) {
      /* ignore seek errors before metadata */
    }
    _isEnded = false;
    syncPlayButtonLabel();
    syncPlaybackProgressUI((clamped / dur) * 100);
  }

  function loadMediaForProof(proof, retInfo, onMediaReady) {
    releaseMediaResources();
    if (!_elements) return;

    _effectiveDuration = typeof proof.durationSec === 'number' ? proof.durationSec : 0;

    var isExpired = Boolean((retInfo && retInfo.expired) || proof.mediaState === 'expired');
    if (isExpired) {
      if (_elements.thumb) {
        _elements.thumb.hidden = true;
        _elements.thumb.removeAttribute('src');
      }
      if (_elements.mediaEmpty) {
        _elements.mediaEmpty.hidden = false;
        if (_elements.mediaEmptyTitle) {
          _elements.mediaEmptyTitle.setAttribute('data-i18n', 'result.expired_title');
          _elements.mediaEmptyTitle.textContent = tr('result.expired_title');
        }
        var descKey = (retInfo && retInfo.reason === 'views') || proof.mediaExpiredReason === 'views'
          ? 'result.expired_views'
          : 'result.expired_time';
        if (_elements.mediaEmptyDesc) {
          _elements.mediaEmptyDesc.setAttribute('data-i18n', descKey);
          _elements.mediaEmptyDesc.textContent = tr(descKey);
        }
      }
      syncPlayButtonLabel();
      syncPlaybackProgressUI(0);
      return;
    }

    /* Show thumbnail immediately as clean poster while IndexedDB blob loads */
    if (_elements.thumb) {
      if (proof.thumbnail) {
        _elements.thumb.src = proof.thumbnail;
        _elements.thumb.hidden = false;
      } else {
        _elements.thumb.hidden = true;
        _elements.thumb.removeAttribute('src');
      }
    }
    if (_elements.mediaEmpty) {
      _elements.mediaEmpty.hidden = Boolean(proof.thumbnail);
      if (!proof.thumbnail) {
        if (_elements.mediaEmptyTitle) _elements.mediaEmptyTitle.textContent = tr('media_state.missing');
        if (_elements.mediaEmptyDesc) _elements.mediaEmptyDesc.textContent = tr('result.missing_media');
      }
    }

    syncPlayButtonLabel();
    syncPlaybackProgressUI(0);

    var store = getStore();
    if (!store || !store.media || typeof store.media.getMediaBlob !== 'function') return;

    var loadSeq = _mediaLoadSeq;
    store.media.getMediaBlob(proof.id).then(function (res) {
      if (loadSeq !== _mediaLoadSeq || _currentProofId !== proof.id) return;
      if (!res || !res.ok || !res.blob || !root || !root.URL || typeof root.URL.createObjectURL !== 'function') {
        _hasPlayableVideo = false;
        syncPlayButtonLabel();
        if (typeof onMediaReady === 'function') onMediaReady(false);
        return;
      }

      var objUrl = root.URL.createObjectURL(res.blob);
      _activeObjectUrl = objUrl;
      _hasPlayableVideo = true;

      if (_elements.video) {
        _elements.video.src = objUrl;
        _elements.video.hidden = false;
      }
      if (_elements.thumb) _elements.thumb.hidden = true;
      if (_elements.mediaEmpty) _elements.mediaEmpty.hidden = true;

      syncPlayButtonLabel();
      syncPlaybackProgressUI(0);
      if (typeof onMediaReady === 'function') onMediaReady(true);
    }, function () {
      if (loadSeq !== _mediaLoadSeq) return;
      _hasPlayableVideo = false;
      syncPlayButtonLabel();
      if (typeof onMediaReady === 'function') onMediaReady(false);
    });
  }

  /* =========================================================================
   * 5. INTEGRITY SELF-CHECK ON OPEN (RECEIPT HASH + MONOTONIC CHUNKS)
   * ========================================================================= */

  function verifyProofIntegrity(proof) {
    var store = getStore();
    var cryptoQR = getCrypto();
    if (!proof || !store || !cryptoQR) return proof;
    if (proof.status === 'changed' || proof.status === 'decided') return proof;

    var tamperedReason = null;

    if (cryptoQR.chunks && typeof cryptoQR.chunks.verifyChunks === 'function' &&
        Array.isArray(proof.chunks) && proof.chunks.length > 0) {
      var chk = cryptoQR.chunks.verifyChunks(proof.chunks, proof.durationSec);
      if (!chk.valid) {
        tamperedReason = 'chunk_continuity_failed';
      }
    }

    if (!tamperedReason && proof.receiptHash && cryptoQR.sha256 &&
        typeof cryptoQR.sha256.computeProofReceiptHash === 'function') {
      var recomputed = cryptoQR.sha256.computeProofReceiptHash(proof);
      if (recomputed && !cryptoQR.safeEqual(recomputed, proof.receiptHash)) {
        tamperedReason = 'receipt_hash_mismatch';
      }
    }

    if (tamperedReason && store.proofs && typeof store.proofs.markProofTampered === 'function') {
      var res = store.proofs.markProofTampered(proof.id, tamperedReason);
      if (res && res.ok && res.proof) return res.proof;
    }
    return proof;
  }

  /* =========================================================================
   * 6. RENDERING: VERDICT, TIMELINE, DECISION BOX, INSPECTION & CHUNKS
   * ========================================================================= */

  function renderVerdictAndHeader(proof) {
    if (!_elements) return;
    var i18n = getI18n();
    var stInfo = (i18n && i18n.semantic)
      ? i18n.semantic.getStatusInfo(proof.status)
      : {
          id: proof.status,
          tag: tr('status.tag.' + proof.status),
          headline: tr('status.headline.' + proof.status),
          explain: tr('status.explain.' + proof.status)
        };

    if (_elements.matchCode) {
      _elements.matchCode.textContent = proof.matchCode || 'LS----';
    }

    /* Strict Sealed Stamp Rule: ONLY on 'live' or 'decided' that originated from 'live' */
    var showSealed = proof.status === 'live' ||
      (proof.status === 'decided' && proof.baseStatus === 'live');
    if (_elements.sealedBadge) {
      _elements.sealedBadge.hidden = !showSealed;
    }

    if (_elements.verdictCard) {
      _elements.verdictCard.setAttribute('data-status', stInfo.id);
    }
    if (_elements.statusTag) {
      _elements.statusTag.setAttribute('data-status', stInfo.id);
      _elements.statusTag.textContent = stInfo.tag;
    }
    if (_elements.pinPill) {
      _elements.pinPill.hidden = !(proof.pin && proof.pin.enabled);
    }
    if (_elements.headline) {
      _elements.headline.textContent = stInfo.headline;
    }
    if (_elements.explain) {
      _elements.explain.textContent = stInfo.explain;
    }
  }

  function renderTimeline(proof) {
    if (!_elements || !_elements.timelineWrap || !_elements.timelineList) return;
    clearChildren(_elements.timelineList);

    var events = Array.isArray(proof.timeline) ? proof.timeline : [];
    var allowSealed = proof.status === 'live' ||
      (proof.status === 'decided' && proof.baseStatus === 'live');
    var i18n = getI18n();
    var frag = _elements.doc.createDocumentFragment();
    var count = 0;

    for (var i = 0; i < events.length; i++) {
      var evt = events[i];
      if (!evt || typeof evt !== 'object') continue;
      if (proof.mode === 'quick' && evt.type === 'step') continue;
      if (!allowSealed && evt.type === 'sealed') continue;

      var btn = _elements.doc.createElement('button');
      btn.type = 'button';
      btn.className = 'ls-milestone-btn' + (evt.type === 'sealed' ? ' is-sealed' : '');
      btn.setAttribute('data-seek-sec', String(evt.sec || 0));

      var label = (i18n && i18n.semantic)
        ? i18n.semantic.getTimelineLabel(evt)
        : String(evt.type || '');
      btn.textContent = formatDur(evt.sec || 0) + ' • ' + label;

      frag.appendChild(btn);
      count += 1;
    }

    _elements.timelineWrap.hidden = count === 0;
    if (count > 0) {
      _elements.timelineList.appendChild(frag);
    }
  }

  function renderTitleAndSubmeta(proof) {
    if (!_elements) return;
    var i18n = getI18n();
    var catLabel = (i18n && i18n.semantic)
      ? i18n.semantic.getCategoryLabel(proof.categoryId)
      : tr('cat.' + proof.categoryId);
    var catFull = (i18n && i18n.semantic)
      ? i18n.semantic.getCategoryFullLabel(proof.categoryId)
      : catLabel;
    var modeShort = tr(proof.mode === 'guided' ? 'mode.guided_short' : 'mode.quick_short');
    var dt = (i18n && i18n.format) ? i18n.format.dateTime(proof.createdAt) : '';

    if (_elements.titleEl) {
      _elements.titleEl.textContent = proof.customTitle || catLabel;
    }
    if (_elements.submetaEl) {
      _elements.submetaEl.textContent = catFull + ' • ' + modeShort + ' • ' + formatDur(proof.durationSec) + ' • ' + dt;
    }
  }

  function renderDecisionControls(proof) {
    if (!_elements) return;
    var store = getStore();
    var i18n = getI18n();

    /* Strict Rule: 2-second hold buttons appear ONLY when verified private buyerKey is active */
    var canDecide = (store && store.proofs && typeof store.proofs.canDecideProof === 'function')
      ? store.proofs.canDecideProof(proof.id, _activeBuyerKey)
      : { allowed: false };

    if (_elements.buyerDecisionBox) {
      _elements.buyerDecisionBox.hidden = !canDecide.allowed;
    }

    var isDecided = Boolean(proof.status === 'decided' && proof.decision);
    if (_elements.decisionLockedBox) {
      _elements.decisionLockedBox.hidden = !isDecided;
    }
    if (isDecided && _elements.decisionLockedText) {
      var outLbl = (i18n && i18n.semantic)
        ? i18n.semantic.getDecisionLabel(proof.decision.outcome)
        : tr('decision.' + proof.decision.outcome);
      var decTime = (i18n && i18n.format)
        ? i18n.format.dateTime(proof.decision.decidedAt)
        : '';
      _elements.decisionLockedText.textContent = tr('decision.locked_summary', {
        outcome: outLbl,
        time: decTime
      });
    }
  }

  function appendKVRow(doc, frag, labelText, valueText, opts) {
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

  function renderInspection(proof, retInfo) {
    if (!_elements || !_elements.inspectList) return;
    var doc = _elements.doc;
    var i18n = getI18n();
    clearChildren(_elements.inspectList);

    var frag = doc.createDocumentFragment();
    var stInfo = (i18n && i18n.semantic) ? i18n.semantic.getStatusInfo(proof.status) : { tag: proof.status };
    var statusText = stInfo.tag;
    if (retInfo && retInfo.expired) {
      statusText += ' (' + ((i18n && i18n.semantic) ? i18n.semantic.getMediaStateLabel('expired') : tr('media_state.expired')) + ')';
    }
    appendKVRow(doc, frag, tr('inspect.status'), statusText, { warning: proof.status !== 'live' && proof.status !== 'decided' });

    var createdStr = (i18n && i18n.format) ? i18n.format.dateTime(proof.createdAt) : '';
    appendKVRow(doc, frag, tr('inspect.time'), createdStr);

    var timeSrcStr = (i18n && i18n.semantic)
      ? i18n.semantic.getTimeSourceLabel(proof.timeSource)
      : tr('time_source.' + proof.timeSource);
    appendKVRow(doc, frag, tr('inspect.time_source'), timeSrcStr, { stacked: true });

    var durWords = (i18n && i18n.format)
      ? (i18n.format.durationWords(proof.durationSec) + ' (' + formatDur(proof.durationSec) + ')')
      : formatDur(proof.durationSec);
    appendKVRow(doc, frag, tr('inspect.length'), durWords);

    var camStr = (i18n && i18n.semantic)
      ? i18n.semantic.getCameraFacingLabel(proof.cameraFacing)
      : proof.cameraFacing;
    if (proof.aspectRatio) camStr += ' (' + proof.aspectRatio + ')';
    appendKVRow(doc, frag, tr('inspect.camera'), camStr);

    var audioInfo = (i18n && i18n.semantic)
      ? i18n.semantic.getAudioAuditInfo(proof.audioAudit)
      : { text: '', isWarning: false, gestureNote: null };
    var audioVal = audioInfo.text + (audioInfo.gestureNote ? (' — ' + audioInfo.gestureNote) : '');
    appendKVRow(doc, frag, tr('inspect.audio'), audioVal, { stacked: true, warning: audioInfo.isWarning });

    var lightInfo = (i18n && i18n.semantic)
      ? i18n.semantic.getLightAuditInfo(proof.lightAudit)
      : { text: '', isWarning: false };
    appendKVRow(doc, frag, tr('inspect.light'), lightInfo.text, { stacked: true, warning: lightInfo.isWarning });

    var voiceNote = tr(proof.voiceGuideDuringRec ? 'inspect.voice_guide_on' : 'inspect.voice_guide_off');
    appendKVRow(doc, frag, tr('inspect.voice_guide_note'), voiceNote, { stacked: true });

    var cityStr = (i18n && i18n.semantic)
      ? i18n.semantic.getCityEstimateText(proof.cityEstimate)
      : tr('city.off');
    appendKVRow(doc, frag, tr('inspect.city'), cityStr, { stacked: true });

    var retStr = (i18n && i18n.semantic && retInfo)
      ? i18n.semantic.getRetentionSummary(retInfo)
      : '';
    if (retInfo && retInfo.maxViews !== null && !retInfo.expired) {
      retStr += ' • ' + tr('retention.views_progress', { used: retInfo.viewsUsed, max: retInfo.maxViews });
    }
    appendKVRow(doc, frag, tr('inspect.retention'), retStr, { stacked: true });

    var decStr = (i18n && i18n.semantic)
      ? i18n.semantic.getDecisionLabel(proof.decision ? proof.decision.outcome : null)
      : tr('decision.pending');
    if (proof.decision && proof.decision.decidedAt && i18n && i18n.format) {
      decStr += ' • ' + i18n.format.dateTime(proof.decision.decidedAt);
    }
    appendKVRow(doc, frag, tr('inspect.decision'), decStr);

    var receiptStr = proof.receiptHash || proof.videoHash || proof.matchCode || '-';
    appendKVRow(doc, frag, tr('inspect.receipt_id'), receiptStr, { stacked: true, mono: true });

    _elements.inspectList.appendChild(frag);

    /* Render Monotonic Chunks Table */
    if (_elements.inspectChunks) {
      clearChildren(_elements.inspectChunks);
      var chunks = Array.isArray(proof.chunks) ? proof.chunks : [];
      var cFrag = doc.createDocumentFragment();
      for (var i = 0; i < chunks.length; i++) {
        var c = chunks[i];
        var li = doc.createElement('li');
        var isBad = c.status !== 'ok' || c.endSec < c.startSec;
        li.className = 'ls-chunk-item' + (isBad ? ' is-tampered' : '');
        var cState = (i18n && i18n.semantic)
          ? i18n.semantic.getChunkStatusLabel(c.status)
          : tr('chunk.' + (c.status || 'ok'));
        li.textContent = tr('inspect.chunk_row', {
          index: c.index || (i + 1),
          start: formatDur(c.startSec),
          end: formatDur(c.endSec),
          state: cState
        });
        cFrag.appendChild(li);
      }
      _elements.inspectChunks.appendChild(cFrag);
    }
  }

  function renderProofDetails(proof, opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var store = getStore();
    var retInfo = (store && store.proofs && typeof store.proofs.getRetentionInfo === 'function')
      ? store.proofs.getRetentionInfo(proof)
      : null;

    renderVerdictAndHeader(proof);
    renderTimeline(proof);
    renderTitleAndSubmeta(proof);
    renderDecisionControls(proof);
    renderInspection(proof, retInfo);

    if (_elements && _elements.zoomBtn) {
      var canZoom = Boolean(proof.thumbnail) && !(retInfo && retInfo.expired);
      _elements.zoomBtn.disabled = !canZoom;
    }

    if (options.reloadMedia) {
      loadMediaForProof(proof, retInfo, options.onMediaReady);
    } else {
      syncPlayButtonLabel();
      syncPlaybackProgressUI();
    }
  }

  /* =========================================================================
   * 7. 2-SECOND CONTINUOUS HOLD DECISION MECHANICS
   * ========================================================================= */

  function resetHoldUI(btn, outcome) {
    if (!btn) return;
    var fill = btn.querySelector('.ls-hold-fill');
    var text = btn.querySelector('.ls-hold-text');
    if (fill) fill.style.width = '0%';
    if (text && outcome) {
      text.textContent = tr('decision.' + outcome);
    }
  }

  function cancelHold(showHintIfShort) {
    var elapsed = _holdStartMs > 0 ? (Date.now() - _holdStartMs) : 0;
    var prevBtn = _holdBtnEl;
    var prevOutcome = _holdOutcome;

    if (_holdTimer) {
      clearInterval(_holdTimer);
      _holdTimer = null;
    }
    _holdOutcome = null;
    _holdBtnEl = null;
    _holdStartMs = 0;

    if (prevBtn) resetHoldUI(prevBtn, prevOutcome);

    if (showHintIfShort && prevOutcome && elapsed > 40 && elapsed < HOLD_DURATION_MS && !_decisionInFlight) {
      var shell = getShell();
      if (shell && typeof shell.showToast === 'function') {
        shell.showToast(tr('decision.hold_hint'));
      }
      var voice = getVoice();
      if (voice && typeof voice.speak === 'function') {
        voice.speak('buyer_hold_guide', null, { forceReplay: false });
      }
    }
  }

  function commitHoldDecision(outcome) {
    if (_decisionInFlight || !_currentProofId || !_activeBuyerKey) return;
    _decisionInFlight = true;
    cancelHold(false);

    var store = getStore();
    var shell = getShell();
    var res = (store && store.proofs && typeof store.proofs.recordDecision === 'function')
      ? store.proofs.recordDecision(_currentProofId, outcome, _activeBuyerKey)
      : { ok: false, error: 'store_unavailable' };

    _decisionInFlight = false;

    if (!res || !res.ok || !res.proof) {
      if (shell && typeof shell.showError === 'function') {
        shell.showError((res && res.error) || 'invalid_buyer_key');
      }
      return;
    }

    renderProofDetails(res.proof, { reloadMedia: false });
    emit('result:decided', { proofId: res.proof.id, outcome: outcome });

    var voice = getVoice();
    if (voice && typeof voice.speakProofResult === 'function') {
      voice.speakProofResult(res.proof);
    }
  }

  function startHold(btn, outcome) {
    if (_decisionInFlight || !_currentProofId || !_activeBuyerKey || !btn) return;
    cancelHold(false);

    _holdBtnEl = btn;
    _holdOutcome = outcome;
    _holdStartMs = Date.now();

    var fill = btn.querySelector('.ls-hold-fill');
    var text = btn.querySelector('.ls-hold-text');
    if (text) text.textContent = tr('decision.hold_progress');

    _holdTimer = setInterval(function () {
      if (!_holdBtnEl || _holdOutcome !== outcome) {
        cancelHold(false);
        return;
      }
      var elapsed = Date.now() - _holdStartMs;
      var pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
      if (fill) fill.style.width = pct.toFixed(1) + '%';
      if (elapsed >= HOLD_DURATION_MS) {
        commitHoldDecision(outcome);
      }
    }, HOLD_TICK_MS);
  }

  /* =========================================================================
   * 8. PUBLIC OPEN / REFRESH / ACTIONS (PRIVACY-SAFE PIN ENFORCEMENT)
   * ========================================================================= */

  function clearResultDOMForPrivacy() {
    releaseMediaResources();
    cancelHold(false);
    if (!_elements) return;
    if (_elements.matchCode) _elements.matchCode.textContent = 'LS----';
    if (_elements.sealedBadge) _elements.sealedBadge.hidden = true;
    if (_elements.titleEl) _elements.titleEl.textContent = '';
    if (_elements.submetaEl) _elements.submetaEl.textContent = '';
    if (_elements.thumb) { _elements.thumb.hidden = true; _elements.thumb.removeAttribute('src'); }
    if (_elements.buyerDecisionBox) _elements.buyerDecisionBox.hidden = true;
    if (_elements.decisionLockedBox) _elements.decisionLockedBox.hidden = true;
    clearChildren(_elements.timelineList);
    clearChildren(_elements.inspectList);
    clearChildren(_elements.inspectChunks);
  }

  function openProof(proofId, opts) {
    if (!_initialized) init();
    var options = (opts && typeof opts === 'object') ? opts : {};
    var store = getStore();
    var shell = getShell();
    var voice = getVoice();

    if (!proofId || !store || !store.proofs) {
      if (shell && typeof shell.showError === 'function') shell.showError('proof_not_found');
      return { ok: false, error: 'proof_not_found' };
    }

    var proof = store.proofs.getProof(proofId);
    if (!proof) {
      if (shell && typeof shell.showError === 'function') shell.showError('proof_not_found');
      return { ok: false, error: 'proof_not_found' };
    }

    /* Strict Privacy Gate: if PIN-locked in this session, NEVER render unlocked DOM */
    var safeSummary = store.proofs.getProofSafeSummary(proof);
    if (safeSummary && safeSummary.locked) {
      clearResultDOMForPrivacy();
      if (root && root.LiveSealShareQR && typeof root.LiveSealShareQR.openPinGate === 'function') {
        root.LiveSealShareQR.openPinGate('proof', proof.id, {
          onUnlock: function () {
            openProof(proof.id, options);
          }
        });
      } else {
        if (voice && typeof voice.speakPinGate === 'function') {
          voice.speakPinGate('proof:' + proof.id, false);
        }
        if (shell && typeof shell.openSheet === 'function') {
          shell.openSheet('pin-gate');
        }
      }
      return { ok: true, locked: true, proofId: proof.id };
    }

    /* Verify integrity (receiptHash + chunks) before showing */
    proof = verifyProofIntegrity(proof);

    _currentProofId = proof.id;
    _activeBuyerKey = (typeof options.buyerKey === 'string' && options.buyerKey) ? options.buyerKey : null;

    /* Navigate shell to result view unless already there from a router callback */
    if (!options.fromViewChange && shell && typeof shell.navigate === 'function') {
      var cur = shell.getCurrentView();
      if (!cur || cur.view !== 'result' || !cur.params ||
          cur.params.proofId !== proof.id || (cur.params.buyerKey || null) !== _activeBuyerKey) {
        shell.navigate('result', {
          proofId: proof.id,
          buyerKey: _activeBuyerKey,
          countView: Boolean(options.countView)
        }, { triggerVoice: false });
      }
    }

    if (_elements && _elements.inspectAccordion) {
      _elements.inspectAccordion.open = false;
    }

    var shouldCountView = Boolean(options.countView === true && _countedViewProofId !== proof.id);
    var onMediaLoaded = shouldCountView ? function () {
      if (_currentProofId !== proof.id || _countedViewProofId === proof.id) return;
      _countedViewProofId = proof.id;
      if (typeof store.proofs.recordProofView === 'function') {
        store.proofs.recordProofView(proof.id, { countView: true });
      }
    } : null;

    renderProofDetails(proof, { reloadMedia: true, onMediaReady: onMediaLoaded });

    if (options.announceVoice !== false && voice && typeof voice.speakProofResult === 'function') {
      voice.speakProofResult(proof);
    }

    emit('result:open', { proofId: proof.id, status: proof.status, hasBuyerKey: Boolean(_activeBuyerKey) });
    return { ok: true, proof: proof };
  }

  function openByMatchCode(matchCode, opts) {
    var store = getStore();
    var shell = getShell();
    if (!store || !store.proofs) return { ok: false, error: 'proof_not_found' };
    var proof = store.proofs.getProofByMatchCode(matchCode);
    if (!proof) {
      if (shell && typeof shell.showError === 'function') shell.showError('link_not_found');
      return { ok: false, error: 'link_not_found' };
    }
    return openProof(proof.id, opts);
  }

  function refreshCurrentProof(reloadMedia) {
    if (!_currentProofId) return;
    var store = getStore();
    if (!store || !store.proofs) return;
    var proof = store.proofs.getProof(_currentProofId);
    if (!proof) {
      clearResultDOMForPrivacy();
      _currentProofId = null;
      _activeBuyerKey = null;
      var shell = getShell();
      if (shell && shell.getCurrentView().view === 'result') {
        shell.navigate('home', null, { replaceHistory: true });
      }
      return;
    }
    var summary = store.proofs.getProofSafeSummary(proof);
    if (summary && summary.locked) {
      clearResultDOMForPrivacy();
      return;
    }
    renderProofDetails(proof, { reloadMedia: Boolean(reloadMedia) });
  }

  function handleRenameClick() {
    if (!_currentProofId) return;
    var store = getStore();
    var shell = getShell();
    if (!store || !store.proofs || !shell || typeof shell.prompt !== 'function') return;
    var proof = store.proofs.getProof(_currentProofId);
    if (!proof) return;

    shell.prompt({
      title: tr('result.edit_title_btn'),
      message: tr('home.custom_title_label'),
      defaultValue: proof.customTitle || '',
      placeholder: tr('home.custom_title_placeholder'),
      confirmLabel: tr('action.save'),
      cancelLabel: tr('action.cancel'),
      maxLength: 60
    }).then(function (val) {
      if (val === null) return;
      var res = store.proofs.updateProofMeta(proof.id, { customTitle: val });
      if (res && res.ok) {
        if (shell.showSuccess) shell.showSuccess('result.title_saved_toast');
      } else if (shell.showError) {
        shell.showError((res && res.error) || 'unknown_error');
      }
    });
  }

  function handleDeleteClick() {
    if (!_currentProofId) return;
    var store = getStore();
    var shell = getShell();
    if (!store || !store.proofs || !shell || typeof shell.confirm !== 'function') return;
    var targetId = _currentProofId;

    shell.confirm({
      title: tr('result.delete_proof_btn'),
      message: tr('result.delete_proof_confirm'),
      confirmLabel: tr('action.delete'),
      cancelLabel: tr('action.cancel'),
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      var res = store.proofs.deleteProof(targetId);
      if (res && res.ok) {
        clearResultDOMForPrivacy();
        _currentProofId = null;
        _activeBuyerKey = null;
        if (shell.showSuccess) shell.showSuccess('result.proof_deleted_toast');
        shell.navigate('home', null, { replaceHistory: true });
      } else if (shell.showError) {
        shell.showError((res && res.error) || 'unknown_error');
      }
    });
  }

  function handleActionDispatch(actionName) {
    if (!_currentProofId) return;
    var shell = getShell();
    if (actionName === 'share') {
      if (root && root.LiveSealShareQR && typeof root.LiveSealShareQR.openShare === 'function') {
        root.LiveSealShareQR.openShare(_currentProofId);
      } else if (shell) {
        shell.openSheet('share');
      }
    } else if (actionName === 'report') {
      if (root && root.LiveSealShareQR && typeof root.LiveSealShareQR.openReport === 'function') {
        root.LiveSealShareQR.openReport(_currentProofId);
      } else if (shell) {
        shell.openSheet('report');
      }
    } else if (actionName === 'zoom') {
      if (root && root.LiveSealTools && typeof root.LiveSealTools.openZoom === 'function') {
        root.LiveSealTools.openZoom(_currentProofId);
      } else if (shell) {
        shell.openSheet('zoom');
      }
    } else if (actionName === 'folder') {
      if (root && root.LiveSealRequestFolder && typeof root.LiveSealRequestFolder.openFolderPicker === 'function') {
        root.LiveSealRequestFolder.openFolderPicker(_currentProofId);
      } else if (shell) {
        shell.openSheet('folder-picker');
      }
    }
    emit('result:action', { action: actionName, proofId: _currentProofId });
  }

  function getActiveProofId() {
    return _currentProofId;
  }

  /* =========================================================================
   * 9. DOM LISTENERS & MODULE SUBSCRIPTIONS
   * ========================================================================= */

  function bindOnce(el, eventName, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    var flag = 'data-ls-res-' + eventName;
    if (el.getAttribute(flag) === '1') return;
    el.setAttribute(flag, '1');
    el.addEventListener(eventName, handler);
  }

  function bindHoldButton(btn, outcome) {
    if (!btn) return;
    bindOnce(btn, 'contextmenu', function (evt) {
      evt.preventDefault();
    });
    bindOnce(btn, 'pointerdown', function (evt) {
      if (evt.button !== undefined && evt.button !== 0) return;
      evt.preventDefault();
      startHold(btn, outcome);
    });
    bindOnce(btn, 'pointerup', function () {
      cancelHold(true);
    });
    bindOnce(btn, 'pointercancel', function () {
      cancelHold(false);
    });
    bindOnce(btn, 'pointerleave', function () {
      cancelHold(true);
    });
    bindOnce(btn, 'keydown', function (evt) {
      if ((evt.key === ' ' || evt.key === 'Enter') && !evt.repeat) {
        evt.preventDefault();
        startHold(btn, outcome);
      }
    });
    bindOnce(btn, 'keyup', function (evt) {
      if (evt.key === ' ' || evt.key === 'Enter') {
        cancelHold(true);
      }
    });
    bindOnce(btn, 'blur', function () {
      cancelHold(false);
    });
  }

  function attachDOMListeners() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    bindOnce(_elements.backBtn, 'click', function () {
      releaseMediaResources();
      cancelHold(false);
      var shell = getShell();
      if (shell && typeof shell.goBack === 'function') {
        shell.goBack('home');
      }
    });

    bindOnce(_elements.playBtn, 'click', togglePlayPause);

    bindOnce(_elements.progressTrack, 'click', function (evt) {
      if (!_hasPlayableVideo || !_elements.progressTrack) return;
      var rect = _elements.progressTrack.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      var ratio = Math.max(0, Math.min(1, (evt.clientX - rect.left) / rect.width));
      seekToSeconds(ratio * getPlayableDuration());
    });

    bindOnce(_elements.timelineList, 'click', function (evt) {
      var btn = evt.target && evt.target.closest ? evt.target.closest('[data-seek-sec]') : null;
      if (!btn) return;
      seekToSeconds(Number(btn.getAttribute('data-seek-sec')) || 0);
    });

    if (_elements.video) {
      bindOnce(_elements.video, 'loadedmetadata', function () {
        syncPlaybackProgressUI();
      });
      bindOnce(_elements.video, 'durationchange', function () {
        syncPlaybackProgressUI();
      });
      bindOnce(_elements.video, 'timeupdate', function () {
        syncPlaybackProgressUI();
      });
      bindOnce(_elements.video, 'play', function () {
        _isPlaying = true;
        _isEnded = false;
        syncPlayButtonLabel();
        startPlaybackTimer();
      });
      bindOnce(_elements.video, 'pause', function () {
        _isPlaying = false;
        stopPlaybackTimer();
        syncPlayButtonLabel();
        syncPlaybackProgressUI();
      });
      bindOnce(_elements.video, 'ended', function () {
        _isPlaying = false;
        _isEnded = true;
        stopPlaybackTimer();
        syncPlayButtonLabel();
        syncPlaybackProgressUI(100);
      });
    }

    bindOnce(_elements.renameBtn, 'click', handleRenameClick);
    bindOnce(_elements.shareBtn, 'click', function () { handleActionDispatch('share'); });
    bindOnce(_elements.reportBtn, 'click', function () { handleActionDispatch('report'); });
    bindOnce(_elements.zoomBtn, 'click', function () { handleActionDispatch('zoom'); });
    bindOnce(_elements.folderBtn, 'click', function () { handleActionDispatch('folder'); });
    bindOnce(_elements.deleteBtn, 'click', handleDeleteClick);

    bindHoldButton(_elements.holdApproveBtn, 'approved');
    bindHoldButton(_elements.holdReRecordBtn, 'reRecord');

    if (!_globalBound && root && root.document && typeof root.document.addEventListener === 'function') {
      _globalBound = true;
      root.document.addEventListener('visibilitychange', function () {
        if (root.document.hidden) {
          cancelHold(false);
          if (_elements && _elements.video && _isPlaying) {
            try { _elements.video.pause(); } catch (_e) {}
          }
        }
      });
    }
  }

  function attachSubscriptions() {
    if (_unsubs.length > 0) return;

    var store = getStore();
    if (store && typeof store.subscribe === 'function') {
      _unsubs.push(store.subscribe('proof:change', function (payload) {
        if (!_currentProofId) return;
        if (payload && payload.action === 'reset_all') {
          clearResultDOMForPrivacy();
          _currentProofId = null;
          _activeBuyerKey = null;
          return;
        }
        if (payload && payload.id && payload.id !== _currentProofId && payload.action !== 'expired_pruned') {
          return;
        }
        var isOwnFinalView = Boolean(payload && payload.action === 'view_counted' && _countedViewProofId === _currentProofId);
        var shouldReloadMedia = Boolean(payload && !isOwnFinalView && (payload.action === 'expired_pruned' || payload.expired));
        refreshCurrentProof(shouldReloadMedia);
      }));

      _unsubs.push(store.subscribe('pin:lock_change', function (payload) {
        if (!_currentProofId) return;
        if (payload && payload.type === 'proof' && payload.id === _currentProofId) {
          refreshCurrentProof(false);
        }
      }));

      _unsubs.push(store.subscribe('lang:change', function () {
        /* Non-destructive refresh: preserves active <video> playback & currentTime! */
        if (_currentProofId) {
          refreshCurrentProof(false);
        }
      }));
    }

    var shell = getShell();
    if (shell && typeof shell.subscribe === 'function') {
      _unsubs.push(shell.subscribe('view:change', function (payload) {
        if (!payload) return;
        if (payload.view === 'result') {
          if (payload.params && payload.params.proofId &&
              (payload.params.proofId !== _currentProofId ||
               (payload.params.buyerKey || null) !== _activeBuyerKey)) {
            openProof(payload.params.proofId, {
              buyerKey: payload.params.buyerKey || null,
              countView: Boolean(payload.params.countView),
              fromViewChange: true
            });
          }
        } else if (payload.previous === 'result') {
          releaseMediaResources();
          cancelHold(false);
          _currentProofId = null;
          _activeBuyerKey = null;
          _countedViewProofId = null;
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
    var autoBootRes = function () {
      if (root.LiveSealApp && typeof root.LiveSealApp.init === 'function') return;
      if (!_initialized) init();
    };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () {
        setTimeout(autoBootRes, 130);
      });
    } else {
      setTimeout(autoBootRes, 130);
    }
  }

  /* =========================================================================
   * 10. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 10..14)
   * ========================================================================= */

  return {
    init: init,
    subscribe: subscribe,
    openProof: openProof,
    openByMatchCode: openByMatchCode,
    refreshCurrentProof: refreshCurrentProof,
    getActiveProofId: getActiveProofId,
    togglePlayPause: togglePlayPause,
    seekToSeconds: seekToSeconds,
    releaseMediaResources: releaseMediaResources
  };
}));
