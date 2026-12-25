/**
 * LiveSeal — Chunk 8: Live Camera, WebAudio Ready Check & Tamper-Evident Recording
 * Target path in repository: liveseal/js/camera.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Live capture only (zero gallery/file upload button on camera).
 * - Matte-dark full-screen overlay with 1x optical zoom lock (where supported),
 *   high-contrast solid pills, aspect-safe stage (no half-black frames), and
 *   strictly unmirrored front-camera recording ('isMirrored: false').
 * - Real-time WebAudio Ready Check mic meter that IMMEDIATELY reflects Mic Off
 *   (fixes false green "mic ready" bug) and tracks peak level during recording.
 * - Strict audit flag reset at recording start: pre-recording Audio/Light clicks
 *   NEVER create false mid-recording tamper warnings.
 * - Soft Light Check border tint (gentle color cycle, no harsh strobe flash) and
 *   City Estimate strictly OFF by default.
 * - Request-linked safety: live sensitive-word gate before capture + prominent
 *   "This request looks suspicious — Close" abort & flag button.
 * - Background/call interruption handler: saves draft immediately, releases hardware
 *   tracks, and prevents incomplete/offline clips from ever receiving green 'live'.
 * - Voice Guide audio is NEVER routed into MediaRecorder or baked into video files.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealCamera = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS & CONFIGURATION DEFAULTS
   * ========================================================================= */

  var MIN_DURATION_SEC = 3;
  var MODE_MAX_SEC = Object.freeze({ quick: 15, guided: 60 });
  var AUDIO_SILENT_THRESHOLD = 0.015;
  var MIC_RECENT_SOUND_MS = 1200;
  var MIC_POLL_INTERVAL_MS = 90;
  var REC_TICK_INTERVAL_MS = 200;
  var LIGHT_CYCLE_MS = 1800;
  var MAX_THUMB_WIDTH = 480;
  var MAX_THUMB_CHARS = 60000; /* Safe margin under store.js MAX_THUMBNAIL_CHARS (65000) */
  var STOP_SAFETY_TIMEOUT_MS = 1800;

  var SOFT_LIGHT_TINTS = Object.freeze([
    'rgba(52, 211, 153, 0.78)',
    'rgba(96, 165, 250, 0.78)',
    'rgba(251, 191, 36, 0.78)',
    'rgba(244, 114, 182, 0.78)'
  ]);

  var PREFERRED_MIME_TYPES = Object.freeze([
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4'
  ]);

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _isOpen = false;
  var _isRecording = false;
  var _isFinalizing = false;
  var _discarded = false;
  var _interrupted = false;

  /* Session capture config */
  var _config = {
    categoryId: 'item',
    customTitle: '',
    isOwnScreen: false,
    mode: 'quick',
    stepIds: [],
    customSteps: [],
    requestId: null
  };
  var _activeSteps = []; /* Array of { stepId, label, done } */
  var _currentStepIdx = 0;
  var _verificationCode = '1000';
  var _maxSec = 15;
  var _elapsedSec = 0;
  var _recStartMs = 0;

  /* Camera & toggle states */
  var _requestedFacing = 'environment';
  var _actualFacing = 'environment'; /* 'environment' | 'user' | 'fallback_canvas' */
  var _audioEnabled = true;
  var _lightEnabled = false;
  var _cityEnabled = false;
  var _gestureUsed = false;
  var _hasRealAudioTrack = false;
  var _lastSoundMs = 0;
  var _micState = 'quiet'; /* 'ok' | 'quiet' | 'off' | 'unavailable' */

  /* Recording audit state (strictly reset at startRecording) */
  var _audioAuditStart = true;
  var _audioTurnedOffMid = false;
  var _audioTurnedOnMid = false;
  var _audioMaxLevel = 0;
  var _lightAuditStart = false;
  var _lightTurnedOffMid = false;
  var _lightTurnedOnMid = false;
  var _timeline = [];
  var _capturedThumbnail = null;
  var _videoWidth = null;
  var _videoHeight = null;

  /* Hardware / MediaRecorder / WebAudio / Timers */
  var _mediaStream = null;
  var _recorder = null;
  var _recordedChunks = [];
  var _audioCtx = null;
  var _analyser = null;
  var _audioSource = null;
  var _audioDataBuf = null;
  var _micTimer = null;
  var _recTimer = null;
  var _lightTimer = null;
  var _lightTintIdx = 0;
  var _thumbTimer = null;
  var _readyVoiceTimer = null;
  var _fallbackRaf = null;
  var _fallbackActive = false;
  var _fallbackStream = null;
  var _streamSeq = 0;

  /* DOM & Subscriptions */
  var _elements = null;
  var _listeners = Object.create(null);
  var _unsubs = [];
  var _lifecycleAttached = false;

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
    var t = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(t / 60);
    var s = t % 60;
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
    return function unsubscribeCamera() {
      var list = _listeners[eventName];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  function computeAspectLabel(w, h) {
    if (!w || !h || w <= 0 || h <= 0) return null;
    function gcd(a, b) {
      var x = Math.abs(Math.floor(a));
      var y = Math.abs(Math.floor(b));
      while (y) {
        var t = y;
        y = x % y;
        x = t;
      }
      return x || 1;
    }
    var g = gcd(w, h);
    var rw = Math.round(w / g);
    var rh = Math.round(h / g);
    if (rw > 25 || rh > 25) {
      var ratio = w / h;
      if (Math.abs(ratio - (16 / 9)) < 0.08) return '16:9';
      if (Math.abs(ratio - (9 / 16)) < 0.08) return '9:16';
      if (Math.abs(ratio - (4 / 3)) < 0.08) return '4:3';
      if (Math.abs(ratio - (3 / 4)) < 0.08) return '3:4';
      return (Math.round(ratio * 100) / 100) + ':1';
    }
    return rw + ':' + rh;
  }

  function queryElements() {
    var doc = root && root.document ? root.document : null;
    if (!doc || typeof doc.getElementById !== 'function') return null;
    return {
      doc: doc,
      overlay: doc.getElementById('ls-camera-overlay'),
      catPill: doc.getElementById('ls-cam-cat-pill'),
      lock1xPill: doc.getElementById('ls-cam-1x-pill'),
      recPill: doc.getElementById('ls-cam-rec-pill'),
      timer: doc.getElementById('ls-cam-timer'),
      stage: doc.getElementById('ls-cam-stage'),
      video: doc.getElementById('ls-cam-video'),
      canvas: doc.getElementById('ls-cam-canvas'),
      lightFrame: doc.getElementById('ls-cam-light-frame'),
      codeVal: doc.getElementById('ls-cam-code-val'),
      stepBanner: doc.getElementById('ls-cam-step-banner'),
      stepText: doc.getElementById('ls-cam-step-text'),
      markStepBtn: doc.getElementById('ls-cam-mark-step-btn'),
      frontTag: doc.getElementById('ls-cam-front-tag'),
      fallbackTag: doc.getElementById('ls-cam-fallback-tag'),
      privacyBanner: doc.getElementById('ls-cam-privacy-banner'),
      micMeter: doc.getElementById('ls-cam-mic-meter'),
      micText: doc.getElementById('ls-cam-mic-text'),
      audioBtn: doc.getElementById('ls-cam-audio-btn'),
      lightBtn: doc.getElementById('ls-cam-light-btn'),
      cityBtn: doc.getElementById('ls-cam-city-btn'),
      flipBtn: doc.getElementById('ls-cam-flip-btn'),
      gestureBtn: doc.getElementById('ls-cam-gesture-btn'),
      cancelBtn: doc.getElementById('ls-cam-cancel-btn'),
      shutterBtn: doc.getElementById('ls-cam-shutter-btn'),
      minHint: doc.getElementById('ls-cam-min-hint'),
      suspiciousBtn: doc.getElementById('ls-cam-suspicious-btn')
    };
  }

  /* =========================================================================
   * 4. UI SYNCHRONIZATION (PILLS, TIMER, MIC METER, STEPS, TOGGLES)
   * ========================================================================= */

  function syncTopPillsAndTimer() {
    if (!_elements) return;
    var i18n = getI18n();
    if (_elements.catPill) {
      var catTxt = (i18n && i18n.semantic)
        ? i18n.semantic.getCategoryLabel(_config.categoryId)
        : tr('cat.' + _config.categoryId);
      _elements.catPill.textContent = catTxt;
    }
    if (_elements.recPill) {
      _elements.recPill.hidden = !_isRecording;
    }
    if (_elements.timer) {
      _elements.timer.textContent = _isRecording
        ? (formatDur(_elapsedSec) + ' / ' + formatDur(_maxSec))
        : formatDur(_maxSec);
    }
    if (_elements.codeVal) {
      _elements.codeVal.textContent = _verificationCode;
    }
    if (_elements.frontTag) {
      _elements.frontTag.hidden = (_actualFacing !== 'user');
    }
    if (_elements.fallbackTag) {
      _elements.fallbackTag.hidden = (_actualFacing !== 'fallback_canvas');
    }
    if (_elements.privacyBanner) {
      _elements.privacyBanner.hidden = _isRecording;
    }
    if (_elements.suspiciousBtn) {
      _elements.suspiciousBtn.hidden = !_config.requestId;
    }
  }

  function syncToggleButtons() {
    if (!_elements) return;
    if (_elements.audioBtn) {
      var aKey = _audioEnabled ? 'cam.audio_on' : 'cam.audio_off';
      _elements.audioBtn.classList.toggle('is-on', _audioEnabled);
      _elements.audioBtn.setAttribute('data-i18n', aKey);
      _elements.audioBtn.textContent = tr(aKey);
    }
    if (_elements.lightBtn) {
      var lKey = _lightEnabled ? 'cam.light_on' : 'cam.light_off';
      _elements.lightBtn.classList.toggle('is-on', _lightEnabled);
      _elements.lightBtn.setAttribute('data-i18n', lKey);
      _elements.lightBtn.textContent = tr(lKey);
    }
    if (_elements.cityBtn) {
      var cKey = _cityEnabled ? 'cam.city_on' : 'cam.city_off';
      _elements.cityBtn.classList.toggle('is-on', _cityEnabled);
      _elements.cityBtn.setAttribute('data-i18n', cKey);
      _elements.cityBtn.textContent = tr(cKey);
      _elements.cityBtn.disabled = _isRecording;
    }
    if (_elements.flipBtn) {
      _elements.flipBtn.disabled = _isRecording || _actualFacing === 'fallback_canvas';
    }
    if (_elements.gestureBtn) {
      _elements.gestureBtn.classList.toggle('is-on', _gestureUsed);
    }
    if (_elements.shutterBtn) {
      _elements.shutterBtn.classList.toggle('is-recording', _isRecording);
      _elements.shutterBtn.disabled = _isFinalizing;
    }
    if (_elements.minHint) {
      _elements.minHint.hidden = (_isRecording && _elapsedSec >= MIN_DURATION_SEC);
    }
  }

  function buildActiveStepsList() {
    _activeSteps = [];
    _currentStepIdx = 0;
    if (_config.mode !== 'guided') return;
    var i18n = getI18n();
    var i;
    if (Array.isArray(_config.stepIds)) {
      for (i = 0; i < _config.stepIds.length; i++) {
        var sid = _config.stepIds[i];
        var lbl = (i18n && i18n.semantic)
          ? i18n.semantic.getChecklistStepLabel(sid)
          : tr('step.' + sid);
        _activeSteps.push({ stepId: sid, label: lbl, done: false });
      }
    }
    if (Array.isArray(_config.customSteps)) {
      for (i = 0; i < _config.customSteps.length; i++) {
        var cs = String(_config.customSteps[i] || '').trim();
        if (cs) _activeSteps.push({ stepId: null, label: cs, done: false });
      }
    }
  }

  function refreshGuidedStepLabels() {
    var i18n = getI18n();
    for (var i = 0; i < _activeSteps.length; i++) {
      if (_activeSteps[i].stepId && i18n && i18n.semantic) {
        _activeSteps[i].label = i18n.semantic.getChecklistStepLabel(_activeSteps[i].stepId);
      }
    }
  }

  function syncStepBanner() {
    if (!_elements || !_elements.stepBanner) return;
    if (_config.mode !== 'guided' || _activeSteps.length === 0) {
      _elements.stepBanner.hidden = true;
      return;
    }
    _elements.stepBanner.hidden = false;
    var total = _activeSteps.length;
    if (_currentStepIdx >= total) {
      if (_elements.stepText) {
        _elements.stepText.textContent = tr('cam.all_steps_done');
      }
      if (_elements.markStepBtn) {
        _elements.markStepBtn.hidden = true;
      }
      return;
    }
    var cur = _activeSteps[_currentStepIdx];
    if (_elements.stepText) {
      _elements.stepText.textContent = (_currentStepIdx + 1) + '/' + total + ': ' + cur.label;
    }
    if (_elements.markStepBtn) {
      _elements.markStepBtn.hidden = !_isRecording;
      _elements.markStepBtn.textContent = tr('cam.mark_step', {
        current: _currentStepIdx + 1,
        total: total
      });
    }
  }

  function setMicMeterUI(state, level) {
    _micState = state;
    if (!_elements || !_elements.micMeter) return;
    var meter = _elements.micMeter;
    meter.classList.remove('is-ok', 'is-quiet', 'is-off', 'is-unavailable');
    meter.classList.add('is-' + state);

    var textKey = 'cam.ready_mic_quiet';
    if (state === 'ok') textKey = 'cam.ready_mic_ok';
    else if (state === 'off') textKey = 'cam.ready_mic_off';
    else if (state === 'unavailable') textKey = 'cam.ready_mic_unavailable';

    if (_elements.micText) {
      _elements.micText.setAttribute('data-i18n', textKey);
      _elements.micText.textContent = tr(textKey);
    }

    var bars = meter.querySelectorAll('.ls-mic-bar');
    var norm = (state === 'off' || state === 'unavailable')
      ? 0
      : Math.max(0, Math.min(1, (level || 0) * 5.5));
    for (var i = 0; i < bars.length; i++) {
      var threshold = (i + 1) / bars.length;
      var lit = state === 'ok' && norm >= (threshold * 0.45);
      bars[i].classList.toggle('is-lit', lit);
      var pct = lit ? Math.min(100, Math.round(35 + (norm * 65 * ((i + 1) / bars.length)))) : 28;
      bars[i].style.height = pct + '%';
    }
  }

  /* =========================================================================
   * 5. WEBAUDIO READY CHECK MIC METER (TRUTHFUL LIVE VOLUME MONITORING)
   * ========================================================================= */

  function stopMicAnalyser() {
    if (_micTimer) {
      clearInterval(_micTimer);
      _micTimer = null;
    }
    try {
      if (_audioSource) _audioSource.disconnect();
    } catch (_e1) {}
    try {
      if (_analyser) _analyser.disconnect();
    } catch (_e2) {}
    try {
      if (_audioCtx && typeof _audioCtx.close === 'function' && _audioCtx.state !== 'closed') {
        _audioCtx.close();
      }
    } catch (_e3) {}
    _audioSource = null;
    _analyser = null;
    _audioCtx = null;
    _audioDataBuf = null;
  }

  function startMicAnalyser(stream) {
    stopMicAnalyser();

    if (!_audioEnabled) {
      setMicMeterUI('off', 0);
      return;
    }

    var audioTracks = (stream && typeof stream.getAudioTracks === 'function')
      ? stream.getAudioTracks()
      : [];
    _hasRealAudioTrack = audioTracks.length > 0 && audioTracks[0].readyState === 'live';

    if (!_hasRealAudioTrack) {
      setMicMeterUI('unavailable', 0);
      return;
    }

    var AudioCtx = root && (root.AudioContext || root.webkitAudioContext);
    if (!AudioCtx) {
      setMicMeterUI('ok', 0.25);
      return;
    }

    try {
      _audioCtx = new AudioCtx();
      if (_audioCtx.state === 'suspended' && typeof _audioCtx.resume === 'function') {
        try { _audioCtx.resume(); } catch (_er) {}
      }
      _audioSource = _audioCtx.createMediaStreamSource(stream);
      _analyser = _audioCtx.createAnalyser();
      _analyser.fftSize = 256;
      _audioSource.connect(_analyser);
      _audioDataBuf = new Uint8Array(_analyser.fftSize);
      _lastSoundMs = 0;

      setMicMeterUI('quiet', 0);

      _micTimer = setInterval(function () {
        if (!_isOpen) {
          stopMicAnalyser();
          return;
        }
        if (!_audioEnabled) {
          setMicMeterUI('off', 0);
          return;
        }
        if (!_analyser || !_audioDataBuf) return;

        var liveTracks = (_mediaStream && typeof _mediaStream.getAudioTracks === 'function')
          ? _mediaStream.getAudioTracks()
          : [];
        if (liveTracks.length === 0 || !liveTracks[0].enabled || liveTracks[0].readyState !== 'live') {
          setMicMeterUI('off', 0);
          return;
        }

        _analyser.getByteTimeDomainData(_audioDataBuf);
        var sumSq = 0;
        for (var i = 0; i < _audioDataBuf.length; i++) {
          var v = (_audioDataBuf[i] - 128) / 128;
          sumSq += v * v;
        }
        var rms = Math.sqrt(sumSq / _audioDataBuf.length);

        if (_isRecording && rms > _audioMaxLevel) {
          _audioMaxLevel = rms;
        }

        var now = Date.now();
        if (rms >= AUDIO_SILENT_THRESHOLD) {
          _lastSoundMs = now;
        }
        var heardRecent = _lastSoundMs > 0 && (now - _lastSoundMs) <= MIC_RECENT_SOUND_MS;
        setMicMeterUI(heardRecent ? 'ok' : 'quiet', rms);
      }, MIC_POLL_INTERVAL_MS);
    } catch (_err) {
      setMicMeterUI('unavailable', 0);
    }
  }

  /* =========================================================================
   * 6. SOFT LIGHT CHECK BORDER TINT (CALM, NO STROBE FLASH)
   * ========================================================================= */

  function stopLightCheckFrame() {
    if (_lightTimer) {
      clearInterval(_lightTimer);
      _lightTimer = null;
    }
    if (_elements && _elements.lightFrame) {
      _elements.lightFrame.style.borderColor = 'transparent';
    }
  }

  function startLightCheckFrame() {
    stopLightCheckFrame();
    if (!_lightEnabled || !_isRecording) return;
    _lightTintIdx = 0;
    if (_elements && _elements.lightFrame) {
      _elements.lightFrame.style.borderColor = SOFT_LIGHT_TINTS[0];
    }
    _lightTimer = setInterval(function () {
      if (!_lightEnabled || !_isRecording) {
        stopLightCheckFrame();
        return;
      }
      _lightTintIdx = (_lightTintIdx + 1) % SOFT_LIGHT_TINTS.length;
      if (_elements && _elements.lightFrame) {
        _elements.lightFrame.style.borderColor = SOFT_LIGHT_TINTS[_lightTintIdx];
      }
    }, LIGHT_CYCLE_MS);
  }

  /* =========================================================================
   * 7. HARDWARE CAMERA ACQUISITION + CLEAN ANIMATED FALLBACK CANVAS
   * ========================================================================= */

  function stopFallbackCanvas() {
    _fallbackActive = false;
    if (_fallbackRaf && root && typeof root.cancelAnimationFrame === 'function') {
      root.cancelAnimationFrame(_fallbackRaf);
    }
    _fallbackRaf = null;
    if (_fallbackStream && typeof _fallbackStream.getTracks === 'function') {
      var ts = _fallbackStream.getTracks();
      for (var i = 0; i < ts.length; i++) {
        try { ts[i].stop(); } catch (_e) {}
      }
    }
    _fallbackStream = null;
  }

  function stopHardwareTracks() {
    stopMicAnalyser();
    stopFallbackCanvas();
    if (_mediaStream && typeof _mediaStream.getTracks === 'function') {
      var tracks = _mediaStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        try { tracks[i].stop(); } catch (_e) {}
      }
    }
    _mediaStream = null;
    _hasRealAudioTrack = false;
    if (_elements && _elements.video) {
      try { _elements.video.pause(); } catch (_e1) {}
      try { _elements.video.srcObject = null; } catch (_e2) {}
    }
  }

  function startFallbackCanvasMode() {
    stopHardwareTracks();
    _actualFacing = 'fallback_canvas';
    _videoWidth = 640;
    _videoHeight = 480;
    _fallbackActive = true;

    if (!_elements || !_elements.canvas) return;
    if (_elements.video) _elements.video.hidden = true;
    _elements.canvas.hidden = false;
    _elements.canvas.width = 640;
    _elements.canvas.height = 480;

    var ctx = _elements.canvas.getContext('2d');
    var startTick = Date.now();

    function drawFrame() {
      if (!_fallbackActive || !_isOpen || !ctx) return;
      var t = (Date.now() - startTick) / 1000;
      ctx.fillStyle = '#111622';
      ctx.fillRect(0, 0, 640, 480);

      /* Subtle clean geometric grid (no dots/cubes clutter) */
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (var x = 80; x < 640; x += 80) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 480); ctx.stroke();
      }
      for (var y = 80; y < 480; y += 80) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(640, y); ctx.stroke();
      }

      /* Animated live progress sweep so recorded fallback frames are visibly live */
      var sweepX = Math.floor((t * 110) % 640);
      ctx.fillStyle = 'rgba(52,211,153,0.16)';
      ctx.fillRect(sweepX, 0, 4, 480);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LiveSeal Preview Fallback', 320, 195);

      ctx.fillStyle = '#6EE7B7';
      ctx.font = 'bold 40px monospace';
      ctx.fillText('CODE ' + _verificationCode, 320, 250);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '18px monospace';
      var ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
      ctx.fillText(ts + (_isRecording ? ('  |  REC ' + formatDur(_elapsedSec)) : ''), 320, 295);

      if (_lightEnabled && _isRecording) {
        ctx.strokeStyle = SOFT_LIGHT_TINTS[_lightTintIdx] || SOFT_LIGHT_TINTS[0];
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, 626, 466);
      }

      if (root && typeof root.requestAnimationFrame === 'function') {
        _fallbackRaf = root.requestAnimationFrame(drawFrame);
      }
    }

    drawFrame();

    if (typeof _elements.canvas.captureStream === 'function') {
      try {
        _fallbackStream = _elements.canvas.captureStream(15);
      } catch (_err) {
        _fallbackStream = null;
      }
    }

    setMicMeterUI(_audioEnabled ? 'unavailable' : 'off', 0);
    syncTopPillsAndTimer();
    syncToggleButtons();
  }

  function applyOptical1xLock(videoTrack) {
    if (!videoTrack || typeof videoTrack.getCapabilities !== 'function' ||
        typeof videoTrack.applyConstraints !== 'function') {
      return;
    }
    try {
      var caps = videoTrack.getCapabilities();
      if (caps && caps.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number') {
        var targetZoom = Math.max(caps.zoom.min, Math.min(caps.zoom.max, 1));
        videoTrack.applyConstraints({ advanced: [{ zoom: targetZoom }] }).catch(function () {});
      }
    } catch (_err) {
      /* Ignore hardware devices without zoom constraint */
    }
  }

  function startCameraStream() {
    _streamSeq += 1;
    var mySeq = _streamSeq;
    stopHardwareTracks();
    if (!_elements) _elements = queryElements();

    var hasGUM = Boolean(
      root && root.navigator && root.navigator.mediaDevices &&
      typeof root.navigator.mediaDevices.getUserMedia === 'function'
    );

    if (!hasGUM) {
      startFallbackCanvasMode();
      return Promise.resolve({ ok: true, fallback: true });
    }

    var constraints = {
      video: {
        facingMode: { ideal: _requestedFacing },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: _audioEnabled
        ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        : false
    };

    return root.navigator.mediaDevices.getUserMedia(constraints).then(function (stream) {
      if (!_isOpen || mySeq !== _streamSeq) {
        var stale = stream.getTracks();
        for (var i = 0; i < stale.length; i++) {
          try { stale[i].stop(); } catch (_e) {}
        }
        return { ok: false, aborted: true };
      }

      _mediaStream = stream;
      var vTracks = stream.getVideoTracks();
      if (vTracks.length > 0) {
        applyOptical1xLock(vTracks[0]);
        if (typeof vTracks[0].getSettings === 'function') {
          var vSet = vTracks[0].getSettings();
          _actualFacing = (vSet && vSet.facingMode === 'user') ? 'user' : _requestedFacing;
          if (vSet && vSet.width && vSet.height) {
            _videoWidth = vSet.width;
            _videoHeight = vSet.height;
          }
        } else {
          _actualFacing = _requestedFacing;
        }
      } else {
        _actualFacing = _requestedFacing;
      }

      if (_elements && _elements.canvas) _elements.canvas.hidden = true;
      if (_elements && _elements.video) {
        _elements.video.hidden = false;
        _elements.video.muted = true;
        _elements.video.srcObject = stream;
        var p = _elements.video.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }

      startMicAnalyser(stream);
      syncTopPillsAndTimer();
      syncToggleButtons();
      return { ok: true, fallback: false, facing: _actualFacing };
    }, function (err) {
      /* If audio permission failed alone, retry video-only before falling back to canvas */
      if (_audioEnabled && err && err.name !== 'NotAllowedError' && err.name !== 'PermissionDeniedError') {
        return root.navigator.mediaDevices.getUserMedia({ video: constraints.video, audio: false }).then(function (vStream) {
          if (!_isOpen || mySeq !== _streamSeq) {
            var st = vStream.getTracks();
            for (var j = 0; j < st.length; j++) { try { st[j].stop(); } catch (_e) {} }
            return { ok: false, aborted: true };
          }
          _mediaStream = vStream;
          _actualFacing = _requestedFacing;
          if (_elements && _elements.canvas) _elements.canvas.hidden = true;
          if (_elements && _elements.video) {
            _elements.video.hidden = false;
            _elements.video.muted = true;
            _elements.video.srcObject = vStream;
            var p2 = _elements.video.play();
            if (p2 && typeof p2.catch === 'function') p2.catch(function () {});
          }
          startMicAnalyser(vStream);
          syncTopPillsAndTimer();
          syncToggleButtons();
          return { ok: true, fallback: false, audioMissing: true };
        }, function () {
          var shell = getShell();
          if (shell && typeof shell.showError === 'function') {
            shell.showError('camera_unavailable');
          }
          startFallbackCanvasMode();
          return { ok: true, fallback: true };
        });
      }

      if (!_isOpen || mySeq !== _streamSeq) return { ok: false, aborted: true };
      var shell = getShell();
      if (shell && typeof shell.showError === 'function') {
        var isDenied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
        shell.showError(isDenied ? 'camera_permission_denied' : 'camera_unavailable');
      }
      startFallbackCanvasMode();
      return { ok: true, fallback: true };
    });
  }

  /* =========================================================================
   * 8. THUMBNAIL CAPTURE (ASPECT-SAFE, COMPRESSED UNDER 60 KB)
   * ========================================================================= */

  function captureFrameThumbnail() {
    if (!_elements || !_elements.doc) return null;
    var sourceEl = null;
    var srcW = 0;
    var srcH = 0;

    if (_actualFacing === 'fallback_canvas' && _elements.canvas) {
      sourceEl = _elements.canvas;
      srcW = _elements.canvas.width || 640;
      srcH = _elements.canvas.height || 480;
    } else if (_elements.video && _elements.video.readyState >= 2 && _elements.video.videoWidth > 0) {
      sourceEl = _elements.video;
      srcW = _elements.video.videoWidth;
      srcH = _elements.video.videoHeight;
      _videoWidth = srcW;
      _videoHeight = srcH;
    }

    if (!sourceEl || !srcW || !srcH) return null;

    var scale = srcW > MAX_THUMB_WIDTH ? (MAX_THUMB_WIDTH / srcW) : 1;
    var outW = Math.max(120, Math.round(srcW * scale));
    var outH = Math.max(90, Math.round(srcH * scale));

    try {
      var off = _elements.doc.createElement('canvas');
      off.width = outW;
      off.height = outH;
      var ctx = off.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(sourceEl, 0, 0, outW, outH);

      var qualities = [0.72, 0.52, 0.36];
      for (var i = 0; i < qualities.length; i++) {
        var dataUrl = off.toDataURL('image/jpeg', qualities[i]);
        if (dataUrl && dataUrl.length <= MAX_THUMB_CHARS) {
          return dataUrl;
        }
      }
    } catch (_err) {
      /* Ignore canvas security errors */
    }
    return null;
  }

  /* =========================================================================
   * 9. RECORDING LIFECYCLE (START, STOP, FINALIZE, SEAL & SAVE)
   * ========================================================================= */

  function pickRecorderMimeType() {
    if (!root || typeof root.MediaRecorder !== 'function') return '';
    if (typeof root.MediaRecorder.isTypeSupported !== 'function') return '';
    for (var i = 0; i < PREFERRED_MIME_TYPES.length; i++) {
      if (root.MediaRecorder.isTypeSupported(PREFERRED_MIME_TYPES[i])) {
        return PREFERRED_MIME_TYPES[i];
      }
    }
    return '';
  }

  function getRecorderOptions() {
    var store = getStore();
    var qualityId = 'balanced';
    var profiles = {
      balanced: { videoBitsPerSecond: 900000, audioBitsPerSecond: 64000 },
      light: { videoBitsPerSecond: 500000, audioBitsPerSecond: 48000 }
    };
    if (store && store.settings) {
      var st = store.settings.getSettings();
      if (st && st.quality) qualityId = st.quality;
    }
    if (store && store.CONSTANTS && store.CONSTANTS.QUALITY_PROFILES) {
      profiles = store.CONSTANTS.QUALITY_PROFILES;
    }
    var prof = profiles[qualityId] || profiles.balanced;
    var opts = {
      videoBitsPerSecond: prof.videoBitsPerSecond,
      audioBitsPerSecond: prof.audioBitsPerSecond
    };
    var mime = pickRecorderMimeType();
    if (mime) opts.mimeType = mime;
    return opts;
  }

  function clearRecordingTimers() {
    if (_recTimer) { clearInterval(_recTimer); _recTimer = null; }
    if (_thumbTimer) { clearTimeout(_thumbTimer); _thumbTimer = null; }
    if (_readyVoiceTimer) { clearTimeout(_readyVoiceTimer); _readyVoiceTimer = null; }
    stopLightCheckFrame();
  }

  function startRecording() {
    if (!_isOpen || _isRecording || _isFinalizing) {
      return { ok: false, error: 'not_ready' };
    }

    var activeStream = _actualFacing === 'fallback_canvas' ? _fallbackStream : _mediaStream;

    /* STRICT AUDIT FLAG RESET AT RECORDING START:
     * Pre-recording Audio/Light button toggles must NEVER leak false mid-rec warnings! */
    _isRecording = true;
    _isFinalizing = false;
    _discarded = false;
    _interrupted = false;
    _elapsedSec = 0;
    _recStartMs = Date.now();
    _capturedThumbnail = null;
    _recordedChunks = [];

    _audioAuditStart = Boolean(_audioEnabled);
    _audioTurnedOffMid = false;
    _audioTurnedOnMid = false;
    _audioMaxLevel = 0;

    _lightAuditStart = Boolean(_lightEnabled);
    _lightTurnedOffMid = false;
    _lightTurnedOnMid = false;

    _timeline = [
      { sec: 0, type: 'start' },
      { sec: 0, type: 'code', label: _verificationCode }
    ];

    /* Ensure audio track enabled state matches current toggle */
    if (_mediaStream && typeof _mediaStream.getAudioTracks === 'function') {
      var aTracks = _mediaStream.getAudioTracks();
      for (var i = 0; i < aTracks.length; i++) {
        aTracks[i].enabled = _audioEnabled;
      }
    }

    var shell = getShell();
    if (shell && typeof shell.setRecordingLock === 'function') {
      shell.setRecordingLock(true);
    }

    /* Silence Voice Guide (unless earphone guide enabled; never baked into video) */
    var voice = getVoice();
    if (voice && typeof voice.setRecordingState === 'function') {
      voice.setRecordingState(true);
    }

    if (_lightEnabled) {
      startLightCheckFrame();
    }

    /* Start MediaRecorder if supported & stream available */
    _recorder = null;
    if (activeStream && root && typeof root.MediaRecorder === 'function') {
      try {
        var recOpts = getRecorderOptions();
        try {
          _recorder = new root.MediaRecorder(activeStream, recOpts);
        } catch (_errOpts) {
          _recorder = new root.MediaRecorder(activeStream);
        }
        _recorder.ondataavailable = function (evt) {
          if (evt && evt.data && evt.data.size > 0) {
            _recordedChunks.push(evt.data);
          }
        };
        _recorder.start(500);
      } catch (_errRec) {
        _recorder = null;
      }
    }

    /* Capture clean thumbnail shortly after recording starts */
    _thumbTimer = setTimeout(function () {
      if (_isRecording && !_capturedThumbnail) {
        _capturedThumbnail = captureFrameThumbnail();
      }
    }, 550);

    /* Speak first guided step if earphone guide is enabled */
    if (_config.mode === 'guided' && _activeSteps.length > 0 && voice &&
        typeof voice.speakRecordingStep === 'function') {
      voice.speakRecordingStep(_activeSteps[0].label);
    }

    syncTopPillsAndTimer();
    syncToggleButtons();
    syncStepBanner();

    _recTimer = setInterval(function () {
      if (!_isRecording) return;
      var secs = Math.floor((Date.now() - _recStartMs) / 1000);
      if (secs !== _elapsedSec) {
        _elapsedSec = Math.min(_maxSec, secs);
        syncTopPillsAndTimer();
        syncToggleButtons();
      }
      if (secs >= _maxSec) {
        stopRecording({ reachedLimit: true });
      }
    }, REC_TICK_INTERVAL_MS);

    emit('camera:rec_start', {
      categoryId: _config.categoryId,
      mode: _config.mode,
      maxSec: _maxSec,
      verificationCode: _verificationCode
    });

    return { ok: true };
  }

  function finalizeAndSaveProof(blob, durationSec, wasInterrupted) {
    var store = getStore();
    var cryptoQR = getCrypto();
    var voice = getVoice();
    var shell = getShell();

    var isOnlineNow = (store && typeof store.isOnline === 'function')
      ? store.isOnline()
      : (root && root.navigator && typeof root.navigator.onLine === 'boolean' ? root.navigator.onLine : true);

    var derivedStatus;
    var minSec = (store && store.CONSTANTS && store.CONSTANTS.MIN_DURATION_SEC) || MIN_DURATION_SEC;
    if (wasInterrupted || durationSec < minSec) {
      derivedStatus = 'incomplete';
    } else if (!isOnlineNow) {
      derivedStatus = 'offline';
    } else {
      derivedStatus = 'live';
    }

    _timeline.push({ sec: durationSec, type: wasInterrupted ? 'interrupted' : 'end' });
    if (derivedStatus === 'live') {
      _timeline.push({ sec: durationSec, type: 'sealed' });
    }

    var voiceDuringRec = Boolean(voice && typeof voice.wasActiveDuringRecording === 'function' && voice.wasActiveDuringRecording());
    var hasBlob = Boolean(blob && blob.size > 0);
    var createdAt = Date.now();

    var hashPromise;
    if (hasBlob && cryptoQR && cryptoQR.sha256 && typeof cryptoQR.sha256.blob === 'function') {
      hashPromise = cryptoQR.sha256.blob(blob).then(function (r) {
        return (r && r.ok) ? r.hashHex : null;
      }, function () {
        return null;
      });
    } else if (cryptoQR && cryptoQR.sha256 && typeof cryptoQR.sha256.stringSync === 'function') {
      hashPromise = Promise.resolve(
        cryptoQR.sha256.stringSync('liveseal:no_blob:' + createdAt + ':' + _verificationCode + ':' + durationSec)
      );
    } else {
      hashPromise = Promise.resolve(null);
    }

    return hashPromise.then(function (videoHash) {
      var chunks = (cryptoQR && cryptoQR.chunks && typeof cryptoQR.chunks.buildChunks === 'function')
        ? cryptoQR.chunks.buildChunks(durationSec, { seedHash: videoHash || _verificationCode })
        : [];

      var audioAudit = {
        enabledAtStart: _audioAuditStart,
        turnedOffMidRec: _audioTurnedOffMid,
        turnedOnMidRec: _audioTurnedOnMid,
        micActive: Boolean(_audioAuditStart && _hasRealAudioTrack),
        maxLevel: Math.round(_audioMaxLevel * 1000) / 1000,
        silentGestureUsed: Boolean(_gestureUsed)
      };

      var lightAudit = {
        enabledAtStart: _lightAuditStart,
        turnedOffMidRec: _lightTurnedOffMid,
        turnedOnMidRec: _lightTurnedOnMid
      };

      var cityEstimate = _cityEnabled
        ? { enabled: true, status: 'requires_backend', label: null }
        : { enabled: false, status: 'off', label: null };

      var proofInput = {
        categoryId: _config.categoryId,
        customTitle: _config.customTitle,
        isOwnScreen: _config.isOwnScreen,
        mode: _config.mode,
        stepIds: _config.mode === 'guided' ? _config.stepIds.slice() : [],
        customSteps: _config.mode === 'guided' ? _config.customSteps.slice() : [],
        verificationCode: _verificationCode,
        durationSec: durationSec,
        createdAt: createdAt,
        timeSource: 'device_clock',
        isOnline: isOnlineNow,
        recordedOffline: !isOnlineNow,
        interrupted: Boolean(wasInterrupted),
        status: derivedStatus,
        cameraFacing: _actualFacing,
        videoWidth: _videoWidth,
        videoHeight: _videoHeight,
        aspectRatio: computeAspectLabel(_videoWidth, _videoHeight),
        hasBlob: hasBlob,
        mediaState: hasBlob ? 'available' : 'missing',
        thumbnail: _capturedThumbnail,
        audioAudit: audioAudit,
        lightAudit: lightAudit,
        voiceGuideDuringRec: voiceDuringRec,
        cityEstimate: cityEstimate,
        chunks: chunks,
        timeline: _timeline,
        videoHash: videoHash,
        requestId: _config.requestId || null
      };

      var createRes = (store && store.proofs && typeof store.proofs.createProof === 'function')
        ? store.proofs.createProof(proofInput)
        : { ok: false, error: 'store_unavailable' };

      if (!createRes || !createRes.ok || !createRes.proof) {
        _isFinalizing = false;
        close({ silent: false });
        if (shell && typeof shell.showError === 'function') {
          shell.showError((createRes && createRes.error) || 'unknown_error');
        }
        return createRes;
      }

      var savedProof = createRes.proof;

      /* Compute canonical receiptHash now that final ID & matchCode exist */
      if (cryptoQR && cryptoQR.sha256 && typeof cryptoQR.sha256.computeProofReceiptHash === 'function') {
        var rHash = cryptoQR.sha256.computeProofReceiptHash(savedProof);
        if (rHash && store.proofs && typeof store.proofs.updateProofMeta === 'function') {
          var upd = store.proofs.updateProofMeta(savedProof.id, { receiptHash: rHash });
          if (upd && upd.ok && upd.proof) savedProof = upd.proof;
        }
      }

      var mediaPromise = (hasBlob && store.media && typeof store.media.saveMediaBlob === 'function')
        ? store.media.saveMediaBlob(savedProof.id, blob)
        : Promise.resolve({ ok: true });

      return mediaPromise.then(function (mRes) {
        if (mRes && mRes.ok === false && shell && typeof shell.showError === 'function') {
          shell.showError(mRes.error || 'media_write_failed');
        }
        if (!wasInterrupted && store.drafts && typeof store.drafts.clearDraft === 'function') {
          store.drafts.clearDraft();
        }

        _isFinalizing = false;
        close({ silent: false });
        emit('camera:proof_created', { proof: savedProof });

        /* Open Result Card automatically unless interrupted in background */
        if (!wasInterrupted) {
          if (root && root.LiveSealResult && typeof root.LiveSealResult.openProof === 'function') {
            root.LiveSealResult.openProof(savedProof.id);
          } else if (shell && typeof shell.navigate === 'function') {
            shell.navigate('result', { proofId: savedProof.id }, { triggerVoice: false });
          }
        }
        return { ok: true, proof: savedProof };
      });
    });
  }

  function stopRecording(opts) {
    if (!_isRecording || _isFinalizing) {
      return Promise.resolve({ ok: false, error: 'not_recording' });
    }
    var options = (opts && typeof opts === 'object') ? opts : {};
    var wasInterrupted = Boolean(options.interrupted || _interrupted);
    _isRecording = false;
    _isFinalizing = true;
    clearRecordingTimers();

    if (!_capturedThumbnail) {
      _capturedThumbnail = captureFrameThumbnail();
    }

    var shellRef = getShell();
    if (options.reachedLimit && shellRef && typeof shellRef.getActiveSheet === 'function' &&
        shellRef.getActiveSheet() === 'dialog' && typeof shellRef.closeSheet === 'function') {
      shellRef.closeSheet('dialog', { silent: true });
    }

    var elapsedMs = Math.max(0, Date.now() - _recStartMs);
    var rawElapsed = Math.floor(elapsedMs / 1000);
    if (rawElapsed === 0 && elapsedMs >= 250) {
      rawElapsed = 1;
    }
    var durationSec = options.reachedLimit
      ? _maxSec
      : Math.max(0, Math.min(_maxSec, rawElapsed));
    _elapsedSec = durationSec;

    syncTopPillsAndTimer();
    syncToggleButtons();
    syncStepBanner();

    emit('camera:rec_stop', { durationSec: durationSec, interrupted: wasInterrupted });

    var rec = _recorder;
    _recorder = null;

    if (!rec || rec.state === 'inactive') {
      stopHardwareTracks();
      if (_discarded) {
        _isFinalizing = false;
        return Promise.resolve({ ok: true, discarded: true });
      }
      var fallbackBlob = _recordedChunks.length > 0
        ? new Blob(_recordedChunks, { type: _recordedChunks[0].type || 'video/webm' })
        : null;
      return finalizeAndSaveProof(fallbackBlob, durationSec, wasInterrupted);
    }

    return new Promise(function (resolve) {
      var settled = false;
      var safetyTimer = null;

      function completeStop() {
        if (settled) return;
        settled = true;
        if (safetyTimer) { clearTimeout(safetyTimer); safetyTimer = null; }
        stopHardwareTracks();

        if (_discarded) {
          _isFinalizing = false;
          resolve({ ok: true, discarded: true });
          return;
        }

        var mime = (rec && rec.mimeType) || (_recordedChunks[0] && _recordedChunks[0].type) || 'video/webm';
        var blob = _recordedChunks.length > 0 ? new Blob(_recordedChunks, { type: mime }) : null;
        finalizeAndSaveProof(blob, durationSec, wasInterrupted).then(resolve, function () {
          _isFinalizing = false;
          close();
          resolve({ ok: false, error: 'finalize_failed' });
        });
      }

      rec.onstop = completeStop;
      rec.onerror = completeStop;
      safetyTimer = setTimeout(completeStop, STOP_SAFETY_TIMEOUT_MS);

      try {
        rec.stop();
      } catch (_err) {
        completeStop();
      }
    });
  }

  /* =========================================================================
   * 10. CAMERA CONTROLS (AUDIO, LIGHT, CITY, GESTURE, FLIP, STEP, CANCEL, ABORT)
   * ========================================================================= */

  function toggleAudio() {
    if (!_isOpen || _isFinalizing) return { ok: false };
    _audioEnabled = !_audioEnabled;

    if (_mediaStream && typeof _mediaStream.getAudioTracks === 'function') {
      var tracks = _mediaStream.getAudioTracks();
      for (var i = 0; i < tracks.length; i++) {
        tracks[i].enabled = _audioEnabled;
      }
    }

    /* Immediately update Ready Check mic meter (fixes stale green "mic ready" bug!) */
    if (!_audioEnabled) {
      setMicMeterUI('off', 0);
    } else if (_actualFacing === 'fallback_canvas') {
      setMicMeterUI('unavailable', 0);
    } else if (_mediaStream && _mediaStream.getAudioTracks && _mediaStream.getAudioTracks().length > 0) {
      startMicAnalyser(_mediaStream);
    } else if (!_isRecording) {
      /* User had started with audio off and turned it back on before recording -> re-acquire with mic */
      startCameraStream();
    } else {
      setMicMeterUI('unavailable', 0);
    }

    /* Only track mid-recording audio changes while actively recording */
    if (_isRecording) {
      if (!_audioEnabled && _audioAuditStart) _audioTurnedOffMid = true;
      if (_audioEnabled && !_audioAuditStart) _audioTurnedOnMid = true;
      _timeline.push({ sec: _elapsedSec, type: 'audio_change' });
    }

    syncToggleButtons();
    return { ok: true, audioEnabled: _audioEnabled };
  }

  function toggleLightCheck() {
    if (!_isOpen || _isFinalizing) return { ok: false };
    _lightEnabled = !_lightEnabled;

    if (_isRecording) {
      if (!_lightEnabled && _lightAuditStart) _lightTurnedOffMid = true;
      if (_lightEnabled && !_lightAuditStart) _lightTurnedOnMid = true;
      _timeline.push({ sec: _elapsedSec, type: 'light_change' });
      if (_lightEnabled) startLightCheckFrame();
      else stopLightCheckFrame();
    } else {
      stopLightCheckFrame();
    }

    syncToggleButtons();
    return { ok: true, lightEnabled: _lightEnabled };
  }

  function toggleCityEstimate() {
    if (!_isOpen || _isRecording || _isFinalizing) return { ok: false };
    _cityEnabled = !_cityEnabled;
    syncToggleButtons();
    return { ok: true, cityEnabled: _cityEnabled };
  }

  function toggleGestureMode() {
    if (!_isOpen || _isFinalizing) return { ok: false };
    _gestureUsed = !_gestureUsed;
    syncToggleButtons();
    return { ok: true, gestureUsed: _gestureUsed };
  }

  function flipCamera() {
    if (!_isOpen || _isRecording || _isFinalizing || _actualFacing === 'fallback_canvas') {
      return Promise.resolve({ ok: false });
    }
    _requestedFacing = (_requestedFacing === 'environment') ? 'user' : 'environment';
    return startCameraStream();
  }

  function markCurrentStep() {
    if (!_isOpen || !_isRecording || _config.mode !== 'guided') return { ok: false };
    if (_currentStepIdx >= _activeSteps.length) return { ok: false };

    var stepObj = _activeSteps[_currentStepIdx];
    stepObj.done = true;

    var evt = { sec: _elapsedSec, type: 'step' };
    if (stepObj.stepId) evt.stepId = stepObj.stepId;
    else evt.label = stepObj.label;
    _timeline.push(evt);

    _currentStepIdx += 1;
    syncStepBanner();

    if (_currentStepIdx < _activeSteps.length) {
      var voice = getVoice();
      if (voice && typeof voice.speakRecordingStep === 'function') {
        voice.speakRecordingStep(_activeSteps[_currentStepIdx].label);
      }
    }
    return { ok: true, completedIndex: _currentStepIdx - 1, remaining: _activeSteps.length - _currentStepIdx };
  }

  function handleShutterClick() {
    if (!_isOpen || _isFinalizing) return;
    if (_isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }

  function discardAndClose() {
    _discarded = true;
    var store = getStore();
    if (store && store.drafts && typeof store.drafts.clearDraft === 'function') {
      store.drafts.clearDraft();
    }
    if (_isRecording) {
      stopRecording().then(function () {
        close();
        emit('camera:discarded', {});
      });
    } else {
      close();
      emit('camera:discarded', {});
    }
  }

  function handleCancelClick() {
    if (!_isOpen || _isFinalizing) return;
    if (!_isRecording) {
      close();
      return;
    }

    var shell = getShell();
    if (!shell || typeof shell.confirm !== 'function') {
      discardAndClose();
      return;
    }

    var voice = getVoice();
    if (voice && typeof voice.alertWarning === 'function') {
      voice.alertWarning('camera_cancel_confirm');
    }

    shell.confirm({
      title: tr('cam.discard_title'),
      message: tr('cam.discard_desc'),
      confirmLabel: tr('cam.discard_confirm'),
      cancelLabel: tr('cam.discard_keep'),
      danger: true
    }).then(function (confirmed) {
      if (confirmed && _isOpen && _isRecording && !_isFinalizing) {
        discardAndClose();
      }
    });
  }

  function handleSuspiciousClick() {
    if (!_isOpen || !_config.requestId) return;
    var shell = getShell();
    if (!shell || typeof shell.confirm !== 'function') return;

    shell.confirm({
      title: tr('cam.suspicious_confirm_title'),
      message: tr('cam.suspicious_confirm_desc'),
      confirmLabel: tr('action.confirm'),
      cancelLabel: tr('action.cancel'),
      danger: true
    }).then(function (confirmed) {
      if (!confirmed) return;
      var reqId = _config.requestId;
      _discarded = true;
      var store = getStore();
      if (store && store.requests && typeof store.requests.flagRequestSuspicious === 'function') {
        store.requests.flagRequestSuspicious(reqId, 'user_flagged_in_camera');
      }
      if (store && store.drafts && typeof store.drafts.clearDraft === 'function') {
        store.drafts.clearDraft();
      }
      var finishAbort = function () {
        close();
        emit('camera:suspicious_flagged', { requestId: reqId });
        if (shell && typeof shell.navigate === 'function') {
          shell.navigate('home', null, { replaceHistory: true });
        }
        if (shell && typeof shell.showError === 'function') {
          shell.showError('request_flagged_suspicious');
        }
      };
      if (_isRecording) {
        stopRecording().then(finishAbort);
      } else {
        finishAbort();
      }
    });
  }

  /* =========================================================================
   * 11. OPEN & CLOSE CAMERA OVERLAY (WITH SENSITIVE-REQUEST SAFETY GATE)
   * ========================================================================= */

  function proceedOpenCamera(cfg) {
    _config = cfg;
    _isOpen = true;
    _isRecording = false;
    _isFinalizing = false;
    _discarded = false;
    _interrupted = false;

    var store = getStore();
    var modeMax = (store && store.CONSTANTS && store.CONSTANTS.MODE_MAX_SEC) || MODE_MAX_SEC;
    _maxSec = modeMax[_config.mode] || 15;
    _elapsedSec = 0;
    _requestedFacing = 'environment';
    _actualFacing = 'environment';
    _audioEnabled = true;
    _lightEnabled = false;
    _cityEnabled = false; /* Strictly OFF by default */
    _gestureUsed = false;
    _capturedThumbnail = null;
    _videoWidth = null;
    _videoHeight = null;

    _verificationCode = (store && store.utils && typeof store.utils.generateVerificationCode === 'function')
      ? store.utils.generateVerificationCode()
      : String(1000 + Math.floor(Math.random() * 9000));

    buildActiveStepsList();

    var shell = getShell();
    if (shell && typeof shell.setCameraOpen === 'function') {
      shell.setCameraOpen(true);
    } else if (_elements && _elements.overlay) {
      _elements.overlay.hidden = false;
    }

    syncTopPillsAndTimer();
    syncToggleButtons();
    syncStepBanner();
    setMicMeterUI('quiet', 0);

    emit('camera:open', { config: _config, verificationCode: _verificationCode });

    return startCameraStream().then(function (streamRes) {
      /* Announce Voice Guide camera Ready Check after mic settles briefly */
      _readyVoiceTimer = setTimeout(function () {
        if (!_isOpen || _isRecording) return;
        var voice = getVoice();
        if (voice && typeof voice.speakCameraReady === 'function') {
          var vState = !_audioEnabled ? 'off' : (_micState === 'ok' ? 'ok' : 'quiet');
          voice.speakCameraReady(vState);
        }
      }, 450);
      return streamRes;
    });
  }

  function open(inputConfig) {
    if (!_initialized) init();
    if (_isOpen) return Promise.resolve({ ok: false, error: 'camera_already_open' });

    var raw = (inputConfig && typeof inputConfig === 'object') ? inputConfig : {};
    var store = getStore();
    var shell = getShell();
    var cryptoQR = getCrypto();

    var linkedReq = raw.request || null;
    if (!linkedReq && raw.requestId && store && store.requests &&
        typeof store.requests.getRequest === 'function') {
      linkedReq = store.requests.getRequest(raw.requestId);
    }

    if (linkedReq) {
      if (linkedReq.status === 'flagged_suspicious') {
        if (shell && typeof shell.showError === 'function') shell.showError('request_flagged_suspicious');
        return Promise.resolve({ ok: false, error: 'request_flagged_suspicious' });
      }
      if (linkedReq.status === 'cancelled') {
        if (shell && typeof shell.showError === 'function') shell.showError('request_cancelled');
        return Promise.resolve({ ok: false, error: 'request_cancelled' });
      }
    }

    var stepIds = Array.isArray(raw.stepIds)
      ? raw.stepIds.slice()
      : (linkedReq && Array.isArray(linkedReq.stepIds) ? linkedReq.stepIds.slice() : []);
    var customSteps = Array.isArray(raw.customSteps)
      ? raw.customSteps.slice()
      : (linkedReq && Array.isArray(linkedReq.customSteps) ? linkedReq.customSteps.slice() : []);

    var hasSteps = (stepIds.length + customSteps.length) > 0;
    var mode = (raw.mode === 'guided' || (linkedReq && hasSteps)) ? 'guided' : 'quick';

    var cfg = {
      categoryId: raw.categoryId || (linkedReq ? linkedReq.categoryId : 'item'),
      customTitle: raw.customTitle || (linkedReq ? linkedReq.customTitle : ''),
      isOwnScreen: Boolean(raw.isOwnScreen || (linkedReq && linkedReq.isOwnScreen)),
      mode: mode,
      stepIds: mode === 'guided' ? stepIds : [],
      customSteps: mode === 'guided' ? customSteps : [],
      requestId: linkedReq ? linkedReq.id : (raw.requestId || null)
    };

    /* Sensitive-word pre-camera security gate for incoming requests */
    if (linkedReq) {
      var scan = (cryptoQR && cryptoQR.sensitive && typeof cryptoQR.sensitive.scanRequestPayload === 'function')
        ? cryptoQR.sensitive.scanRequestPayload(linkedReq)
        : { flagged: Boolean(linkedReq.sensitiveFlag), matches: linkedReq.sensitiveMatches || [] };

      var mergedWords = scan.matches ? scan.matches.slice() : [];
      if (Array.isArray(linkedReq.sensitiveMatches)) {
        for (var i = 0; i < linkedReq.sensitiveMatches.length; i++) {
          if (mergedWords.indexOf(linkedReq.sensitiveMatches[i]) === -1) {
            mergedWords.push(linkedReq.sensitiveMatches[i]);
          }
        }
      }

      if ((scan.flagged || linkedReq.sensitiveFlag) && shell && typeof shell.confirm === 'function') {
        var voice = getVoice();
        if (voice && typeof voice.speakCritical === 'function') {
          voice.speakCritical('request_sensitive_warning');
        }
        return shell.confirm({
          title: tr('cam.sensitive_modal_title'),
          message: tr('cam.sensitive_modal_desc', { words: mergedWords.join(', ') || 'OTP / PIN' }),
          confirmLabel: tr('action.continue'),
          cancelLabel: tr('action.close'),
          danger: true
        }).then(function (cont) {
          if (!cont) return { ok: false, abortedBySensitiveWarning: true };
          return proceedOpenCamera(cfg);
        });
      }
    }

    return proceedOpenCamera(cfg);
  }

  function close(opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    _streamSeq += 1;
    clearRecordingTimers();
    stopHardwareTracks();

    var wasOpen = _isOpen;
    _isOpen = false;
    _isRecording = false;
    _isFinalizing = false;
    _recorder = null;
    _recordedChunks = [];

    var voice = getVoice();
    if (voice && typeof voice.setRecordingState === 'function') {
      voice.setRecordingState(false);
    }

    var shell = getShell();
    if (shell) {
      if (typeof shell.setRecordingLock === 'function') shell.setRecordingLock(false);
      if (typeof shell.setCameraOpen === 'function') shell.setCameraOpen(false);
    } else if (_elements && _elements.overlay) {
      _elements.overlay.hidden = true;
    }

    if (wasOpen && !options.silent) {
      emit('camera:close', {});
    }
    return { ok: true };
  }

  function getState() {
    return {
      open: _isOpen,
      recording: _isRecording,
      finalizing: _isFinalizing,
      categoryId: _config.categoryId,
      mode: _config.mode,
      maxSec: _maxSec,
      elapsedSec: _elapsedSec,
      verificationCode: _verificationCode,
      facing: _actualFacing,
      audioEnabled: _audioEnabled,
      lightEnabled: _lightEnabled,
      cityEnabled: _cityEnabled,
      gestureUsed: _gestureUsed,
      micState: _micState,
      requestId: _config.requestId
    };
  }

  /* =========================================================================
   * 12. BACKGROUND / CALL INTERRUPTION HANDLER & DOM BINDING
   * ========================================================================= */

  function handleInterruption(reason) {
    if (!_isOpen) return;
    if (_isRecording && !_isFinalizing && !_discarded) {
      var store = getStore();
      if (store && store.drafts && typeof store.drafts.saveDraft === 'function') {
        store.drafts.saveDraft({
          categoryId: _config.categoryId,
          customTitle: _config.customTitle,
          isOwnScreen: _config.isOwnScreen,
          mode: _config.mode,
          requestId: _config.requestId,
          verificationCode: _verificationCode,
          elapsedSec: _elapsedSec,
          reason: reason || 'interrupted',
          cameraFacing: _actualFacing
        });
      }
      _interrupted = true;
      stopRecording({ interrupted: true });
    } else if (!_isRecording && !_isFinalizing) {
      close();
    }
  }

  function bindOnce(el, eventName, handler) {
    if (!el || typeof el.addEventListener !== 'function') return;
    var flag = 'data-ls-cam-' + eventName;
    if (el.getAttribute(flag) === '1') return;
    el.setAttribute(flag, '1');
    el.addEventListener(eventName, handler);
  }

  function attachDOMListeners() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    bindOnce(_elements.audioBtn, 'click', toggleAudio);
    bindOnce(_elements.lightBtn, 'click', toggleLightCheck);
    bindOnce(_elements.cityBtn, 'click', toggleCityEstimate);
    bindOnce(_elements.flipBtn, 'click', flipCamera);
    bindOnce(_elements.gestureBtn, 'click', toggleGestureMode);
    bindOnce(_elements.markStepBtn, 'click', markCurrentStep);
    bindOnce(_elements.shutterBtn, 'click', handleShutterClick);
    bindOnce(_elements.cancelBtn, 'click', handleCancelClick);
    bindOnce(_elements.suspiciousBtn, 'click', handleSuspiciousClick);

    if (!_lifecycleAttached && root && typeof root.addEventListener === 'function') {
      _lifecycleAttached = true;

      if (root.document && typeof root.document.addEventListener === 'function') {
        root.document.addEventListener('visibilitychange', function () {
          if (root.document.hidden) {
            handleInterruption('visibility_hidden');
          }
        });
      }

      root.addEventListener('pagehide', function () {
        handleInterruption('pagehide');
      });
    }
  }

  function attachSubscriptions() {
    if (_unsubs.length > 0) return;
    var store = getStore();
    if (store && typeof store.subscribe === 'function') {
      _unsubs.push(store.subscribe('lang:change', function () {
        if (!_isOpen) return;
        refreshGuidedStepLabels();
        syncTopPillsAndTimer();
        syncToggleButtons();
        syncStepBanner();
        setMicMeterUI(_micState, 0);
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
    var autoBootCam = function () {
      if (root.LiveSealApp && typeof root.LiveSealApp.init === 'function') return;
      if (!_initialized) init();
    };
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () {
        setTimeout(autoBootCam, 120);
      });
    } else {
      setTimeout(autoBootCam, 120);
    }
  }

  /* =========================================================================
   * 13. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 9..14)
   * ========================================================================= */

  return {
    init: init,
    subscribe: subscribe,
    open: open,
    close: close,
    startRecording: startRecording,
    stopRecording: stopRecording,
    toggleAudio: toggleAudio,
    toggleLightCheck: toggleLightCheck,
    toggleCityEstimate: toggleCityEstimate,
    toggleGestureMode: toggleGestureMode,
    flipCamera: flipCamera,
    markCurrentStep: markCurrentStep,
    getState: getState
  };
}));
