/**
 * LiveSeal — Chunk 4: All-Rounder Personal Voice Guide Engine
 * Target path in repository: liveseal/js/voice.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Single permanent top-right Voice Guide pill synchronized across main header and
 *   dark camera overlay, paired with a slim live subtitle strip.
 * - Step-mute auto-re-enable contract: tapping the pill silences the current step,
 *   while entering the next primary screen/step automatically re-enables voice.
 *   Micro-interactions (zoom sliders, typing, PIN digits) never trigger re-enabling
 *   or interrupt mute.
 * - Permanent mute, speaking speed ('slow' | 'normal'), earphone-during-recording
 *   toggle, and pre-recorded audio clip preference live in LiveSealStore settings.
 * - Hybrid playback: pre-recorded clips ('audio/{lang}/{key}.mp3') with instant
 *   404 session caching -> Web Speech API (with voice matching & Android cancel-defer
 *   fix) -> honest live-caption fallback when speech is unavailable.
 * - Strictly enforces all 6 Voice Safety Rules:
 *   1. Zero overlapping audio (generation-guarded cancel before every new utterance).
 *   2. Zero spoken PIN digits, PII values, or locked proof/folder titles.
 *   3. No accidental repeats while staying on the same step (explicit Replay only).
 *   4. Critical security alerts (OTP/Aadhaar/PAN warnings) preempt normal guidance.
 *   5. Immediate silence on background, tab switch, blur, freeze, or incoming call.
 *   6. Voice Guide audio is NEVER baked into recorded video streams/files.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealVoice = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS, PRIORITY LEVELS & PRIVACY SCRUB PATTERNS
   * ========================================================================= */

  var PRIORITY = Object.freeze({
    NORMAL: 1,
    STEP: 2,
    ALERT: 3,
    CRITICAL: 4
  });

  var VOICE_STATES = Object.freeze([
    'speaking',
    'ready',
    'step_muted',
    'perm_off',
    'needs_tap',
    'rec_quiet',
    'unsupported'
  ]);

  var SPEED_RATES = Object.freeze({
    slow: 0.82,
    normal: 1.0
  });

  var MUTE_HINT_THRESHOLD = 2;
  var CANCEL_DEFER_MS = 45;          /* Prevents Chrome/Android dropping speak() right after cancel() */
  var START_TIMEOUT_MS = 750;        /* Detects silently blocked autoplay instead of faking wave */
  var CLIP_LOAD_TIMEOUT_MS = 3500;
  var CLIP_SESSION_FAIL_LIMIT = 2;
  var EARPHONE_REC_VOLUME = 0.72;
  var NORMAL_VOLUME = 1.0;

  /* Scrubs ONLY dynamic user-supplied values (never curated static i18n templates!).
   * Preserves small 1-3 digit folder counts (e.g. "2 Live • 1 Adhoora") while stripping
   * 4+ digit secrets (PIN, OTP, phone, Aadhaar, card), PAN IDs, emails, and URLs. */
  var DYNAMIC_PII_PATTERNS = [
    /\b[A-Z]{5}\d{4}[A-Z]\b/gi,                     /* Indian PAN format */
    /\b\S+@\S+\.\S+\b/g,                            /* Email addresses */
    /https?:\/\/\S+/gi,                             /* URLs */
    /\b\d{4}(?:[\s-]\d{4}){1,3}\b/g,                /* Spaced/dashed Aadhaar or card numbers */
    /\b\d{4,16}\b/g                                 /* 4-16 digit PIN, OTP, phone, account numbers */
  ];

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _stepMuted = false;
  var _currentStepId = null;
  var _spokenSigForStep = '';
  var _currentPriority = 0;
  var _isSpeaking = false;
  var _isRecording = false;
  var _spokeDuringCurrentRec = false;
  var _hasUserGesture = false;
  var _needsTapUnlock = false;
  var _ttsUnsupportedNote = false;
  var _utteranceSeq = 0;

  /* Last resolved dialogue descriptor so Replay & lang:change keep all placeholders intact:
   * { key, vars, extraKeys, text, lang, speechLang, fallbackSpeechLang, clipPath, priority, source, timestamp } */
  var _lastDialogue = null;

  /* Audio / TTS handles & timers */
  var _activeAudio = null;
  var _speakDeferTimer = null;
  var _startWatchTimer = null;
  var _clipTimer = null;
  var _watchdogTimer = null;
  var _cachedVoices = [];
  var _voicesBound = false;

  /* Clip 404 cache so missing optional MP3 files never cause repeated lag */
  var _failedClips = Object.create(null);
  var _clipFailStreak = 0;
  var _clipsDisabledForSession = false;

  /* Event bus & subscriptions */
  var _listeners = Object.create(null);
  var _storeUnsubs = [];
  var _i18nUnsub = null;
  var _windowListenersAttached = false;
  var _elements = null;

  /* =========================================================================
   * 3. MODULE BRIDGES & SAFE HELPERS
   * ========================================================================= */

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function cloneFlatObj(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var out = {};
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      out[keys[i]] = obj[keys[i]];
    }
    return out;
  }

  function getStore() {
    return root && root.LiveSealStore ? root.LiveSealStore : null;
  }

  function getI18n() {
    return root && root.LiveSealI18n ? root.LiveSealI18n : null;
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
    return function unsubscribeVoice() {
      var list = _listeners[eventName];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  function getSettings() {
    var store = getStore();
    if (store && store.settings && typeof store.settings.getSettings === 'function') {
      try {
        return store.settings.getSettings();
      } catch (_err) {
        /* Fall back to safe defaults */
      }
    }
    return {
      lang: 'hi',
      theme: 'light',
      voice: {
        permanentlyMuted: false,
        speed: 'normal',
        earphoneGuideDuringRec: false,
        audioClipEnabled: true
      }
    };
  }

  function isPermanentlyMuted() {
    var s = getSettings();
    return Boolean(s && s.voice && s.voice.permanentlyMuted);
  }

  function getSpeedRate() {
    var s = getSettings();
    var spd = (s && s.voice && s.voice.speed) || 'normal';
    return hasOwn(SPEED_RATES, spd) ? SPEED_RATES[spd] : 1.0;
  }

  function isEarphoneGuideEnabled() {
    var s = getSettings();
    return Boolean(s && s.voice && s.voice.earphoneGuideDuringRec);
  }

  function isAudioClipEnabled() {
    var s = getSettings();
    return !(s && s.voice && s.voice.audioClipEnabled === false);
  }

  function hasSpeechSynthesis() {
    return Boolean(
      root &&
      root.speechSynthesis &&
      typeof root.speechSynthesis.speak === 'function' &&
      typeof root.SpeechSynthesisUtterance === 'function'
    );
  }

  function canUseRemoteClips() {
    if (!isAudioClipEnabled() || _clipsDisabledForSession) return false;
    if (!root || typeof root.Audio !== 'function') return false;
    var proto = (root.location && root.location.protocol) || '';
    return proto === 'http:' || proto === 'https:';
  }

  function isSpeechSupported() {
    return hasSpeechSynthesis() || canUseRemoteClips();
  }

  /* Rule #2: Redact secret/PII values from dynamic inputs WITHOUT harming curated dialogues */
  function scrubDynamicValue(text) {
    if (text === null || text === undefined) return '';
    var out = String(text);
    for (var i = 0; i < DYNAMIC_PII_PATTERNS.length; i++) {
      out = out.replace(DYNAMIC_PII_PATTERNS[i], '');
    }
    return out.replace(/\s{2,}/g, ' ').trim();
  }

  function scrubVars(vars) {
    if (!vars || typeof vars !== 'object') return null;
    var out = {};
    var keys = Object.keys(vars);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      out[k] = scrubDynamicValue(vars[k]);
    }
    return out;
  }

  function resolveSingleDialogue(key, safeVars, langOverride) {
    var i18n = getI18n();
    if (i18n && i18n.voice && typeof i18n.voice.getDialogue === 'function') {
      var dlg = i18n.voice.getDialogue(key, safeVars, langOverride);
      if (dlg && dlg.found && dlg.text) {
        return dlg;
      }
    }
    return null;
  }

  function resolveDialogue(key, vars, opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var i18n = getI18n();
    var safeVars = scrubVars(vars);
    var extraKeys = Array.isArray(options.extraKeys) ? options.extraKeys.slice() : [];
    var primary = resolveSingleDialogue(key, safeVars, options.lang);

    var lang = primary
      ? primary.lang
      : ((i18n && typeof i18n.getLang === 'function') ? i18n.getLang() : 'hi');
    var meta = (i18n && typeof i18n.getLocaleMeta === 'function')
      ? i18n.getLocaleMeta(lang)
      : { speechLang: 'hi-IN', fallbackSpeechLang: 'en-IN' };

    var parts = [];
    if (primary && primary.text) {
      parts.push(primary.text);
    } else if (typeof options.fallbackText === 'string' && options.fallbackText.trim()) {
      parts.push(scrubDynamicValue(options.fallbackText));
    }

    for (var i = 0; i < extraKeys.length; i++) {
      var extra = resolveSingleDialogue(extraKeys[i], safeVars, lang);
      if (extra && extra.text) {
        parts.push(extra.text);
      }
    }

    /* Pre-recorded single MP3 clip only matches single-part dialogue without dynamic vars */
    var clipPath = (primary && primary.clipPath && extraKeys.length === 0 && !safeVars)
      ? primary.clipPath
      : null;

    return {
      key: primary ? primary.key : String(key || ''),
      vars: cloneFlatObj(safeVars),
      extraKeys: extraKeys,
      text: parts.join(' '),
      lang: lang,
      speechLang: primary ? primary.speechLang : meta.speechLang,
      fallbackSpeechLang: primary ? primary.fallbackSpeechLang : meta.fallbackSpeechLang,
      clipPath: clipPath
    };
  }

  /* =========================================================================
   * 4. VOICE PICKER (ANDROID CHROME / MIUI / iOS SAFARI BEST-MATCH)
   * ========================================================================= */

  function refreshVoices() {
    if (!hasSpeechSynthesis() || typeof root.speechSynthesis.getVoices !== 'function') {
      _cachedVoices = [];
      return;
    }
    try {
      var v = root.speechSynthesis.getVoices();
      if (Array.isArray(v) && v.length > 0) {
        _cachedVoices = v;
      }
    } catch (_err) {
      _cachedVoices = [];
    }
  }

  function pickBestVoice(speechLang, fallbackSpeechLang) {
    if (_cachedVoices.length === 0) refreshVoices();
    if (_cachedVoices.length === 0) return null;

    var targets = [];
    if (speechLang) targets.push(String(speechLang).toLowerCase());
    if (fallbackSpeechLang) targets.push(String(fallbackSpeechLang).toLowerCase());

    var i, j, tLang, vLang, base;
    /* 1. Exact locale match (e.g. hi-in, en-in) */
    for (i = 0; i < targets.length; i++) {
      tLang = targets[i];
      for (j = 0; j < _cachedVoices.length; j++) {
        vLang = String(_cachedVoices[j].lang || '').toLowerCase().replace('_', '-');
        if (vLang === tLang) return _cachedVoices[j];
      }
    }
    /* 2. Language prefix match (e.g. hi, en) */
    for (i = 0; i < targets.length; i++) {
      base = targets[i].split('-')[0];
      if (!base) continue;
      for (j = 0; j < _cachedVoices.length; j++) {
        vLang = String(_cachedVoices[j].lang || '').toLowerCase().replace('_', '-');
        if (vLang === base || vLang.indexOf(base + '-') === 0) {
          return _cachedVoices[j];
        }
      }
    }
    return null;
  }

  /* =========================================================================
   * 5. DOM BINDING & UI SYNCHRONIZATION (HEADER PILL, CAMERA PILL, STRIPS)
   * ========================================================================= */

  function queryElements() {
    var doc = root && root.document ? root.document : null;
    if (!doc || typeof doc.getElementById !== 'function') return null;
    return {
      doc: doc,
      headerPill: doc.getElementById('ls-voice-pill'),
      headerLabel: doc.getElementById('ls-voice-pill-label'),
      camPill: doc.getElementById('ls-cam-voice-pill'),
      camLabel: doc.getElementById('ls-cam-voice-label'),
      strip: doc.getElementById('ls-voice-strip'),
      caption: doc.getElementById('ls-voice-caption'),
      hintRow: doc.getElementById('ls-voice-hint-row'),
      hintBtn: doc.getElementById('ls-voice-hint-btn'),
      replayBtn: doc.getElementById('ls-voice-replay-btn'),
      camStrip: doc.getElementById('ls-cam-voice-strip'),
      camCaption: doc.getElementById('ls-cam-voice-caption')
    };
  }

  function getVisualState() {
    if (isPermanentlyMuted()) return 'perm_off';
    if (_isRecording && !isEarphoneGuideEnabled()) return 'rec_quiet';
    if (_stepMuted) return 'step_muted';
    if (_isSpeaking) return 'speaking';
    if (!isSpeechSupported()) return 'unsupported';
    if (_needsTapUnlock) return 'needs_tap';
    return 'ready';
  }

  function getStateLabelKey(state) {
    if (state === 'perm_off') return 'voice.pill_perm_off';
    if (state === 'rec_quiet') return 'voice.pill_rec_quiet';
    if (state === 'step_muted') return 'voice.pill_step_muted';
    if (state === 'speaking') return 'voice.pill_speaking';
    if (state === 'needs_tap') return 'voice.pill_tap_unlock';
    return 'voice.pill_ready';
  }

  function applyPillState(pill, labelEl, state, labelText) {
    if (!pill) return;
    pill.classList.remove('is-speaking', 'is-muted', 'is-perm-off', 'is-needs-tap', 'is-rec-quiet');
    if (state === 'speaking') {
      pill.classList.add('is-speaking');
    } else if (state === 'perm_off') {
      pill.classList.add('is-perm-off');
    } else if (state === 'step_muted' || state === 'unsupported') {
      pill.classList.add('is-muted');
    } else if (state === 'rec_quiet') {
      pill.classList.add('is-rec-quiet', 'is-muted');
    } else if (state === 'needs_tap') {
      pill.classList.add('is-needs-tap');
    }

    var isActive = (state === 'speaking' || state === 'ready' || state === 'needs_tap');
    pill.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    if (labelEl) {
      labelEl.textContent = labelText;
    }
  }

  function syncUI() {
    if (!_elements) _elements = queryElements();
    if (!_elements) return;

    var i18n = getI18n();
    var state = getVisualState();
    var labelKey = getStateLabelKey(state);
    var labelText = (i18n && typeof i18n.t === 'function') ? i18n.t(labelKey) : labelKey;

    applyPillState(_elements.headerPill, _elements.headerLabel, state, labelText);
    applyPillState(_elements.camPill, _elements.camLabel, state, labelText);

    var captionText = _lastDialogue ? _lastDialogue.text : '';
    if (_ttsUnsupportedNote && i18n && typeof i18n.t === 'function') {
      var unsup = i18n.t('voice.tts_unsupported');
      captionText = captionText ? (captionText + ' — ' + unsup) : unsup;
    }

    var isCriticalCaption = Boolean(_lastDialogue && _lastDialogue.priority >= PRIORITY.CRITICAL);
    var showCaption = Boolean(captionText) && (!isPermanentlyMuted() || isCriticalCaption);

    if (_elements.caption) {
      _elements.caption.textContent = showCaption ? captionText : '';
    }
    if (_elements.strip) {
      _elements.strip.hidden = !showCaption;
      _elements.strip.setAttribute('aria-live', _isSpeaking ? 'off' : 'polite');
    }
    if (_elements.camCaption) {
      _elements.camCaption.textContent = showCaption ? captionText : '';
    }
    if (_elements.camStrip) {
      var hideCamStrip = !showCaption || (_isRecording && !isEarphoneGuideEnabled() && !isCriticalCaption);
      _elements.camStrip.hidden = hideCamStrip;
    }

    /* 2-mute-in-session hint ("Want Voice Guide always off? Open Settings.") */
    var store = getStore();
    var muteCount = (store && store.settings && typeof store.settings.getVoiceMuteCount === 'function')
      ? store.settings.getVoiceMuteCount()
      : 0;
    var showHint = !isPermanentlyMuted() && muteCount >= MUTE_HINT_THRESHOLD;
    if (_elements.hintRow) {
      _elements.hintRow.hidden = !showHint;
    }
    if (_elements.hintBtn && i18n && typeof i18n.t === 'function') {
      _elements.hintBtn.textContent = i18n.t('voice.mute_hint_2x');
    }
    if (_elements.replayBtn && i18n && typeof i18n.t === 'function') {
      _elements.replayBtn.textContent = i18n.t('voice.replay_btn');
      _elements.replayBtn.disabled = !_lastDialogue || isPermanentlyMuted() || (_isRecording && !isEarphoneGuideEnabled());
    }

    emit('voice:state', {
      state: state,
      speaking: _isSpeaking,
      stepMuted: _stepMuted,
      permanentlyMuted: isPermanentlyMuted(),
      recording: _isRecording,
      needsTapUnlock: _needsTapUnlock,
      speechSupported: isSpeechSupported(),
      caption: showCaption ? captionText : ''
    });
  }

  /* =========================================================================
   * 6. AUDIO PLAYBACK ENGINE (GENERATION-GUARDED, ZERO OVERLAP)
   * ========================================================================= */

  function clearTimers() {
    if (_speakDeferTimer) { clearTimeout(_speakDeferTimer); _speakDeferTimer = null; }
    if (_startWatchTimer) { clearTimeout(_startWatchTimer); _startWatchTimer = null; }
    if (_clipTimer) { clearTimeout(_clipTimer); _clipTimer = null; }
    if (_watchdogTimer) { clearTimeout(_watchdogTimer); _watchdogTimer = null; }
  }

  function stopPlayback(opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    _utteranceSeq += 1;
    clearTimers();

    if (_activeAudio) {
      try {
        _activeAudio.onplay = null;
        _activeAudio.onended = null;
        _activeAudio.onerror = null;
        _activeAudio.onabort = null;
        _activeAudio.pause();
        _activeAudio.src = '';
      } catch (_err) {
        /* ignore */
      }
      _activeAudio = null;
    }

    if (hasSpeechSynthesis()) {
      try {
        root.speechSynthesis.cancel();
      } catch (_err) {
        /* ignore */
      }
    }

    var wasSpeaking = _isSpeaking;
    _isSpeaking = false;
    _currentPriority = 0;

    if (!options.silentSync) {
      syncUI();
    }
    if (wasSpeaking && !options.silentEmit) {
      emit('voice:stop', { reason: options.reason || 'stopped' });
    }
  }

  function finishUtterance(seq, dlg) {
    if (seq !== _utteranceSeq) return;
    clearTimers();
    _activeAudio = null;
    _isSpeaking = false;
    _currentPriority = 0;
    syncUI();
    emit('voice:end', { key: dlg ? dlg.key : null });
  }

  function speakWithWebSpeech(seq, dlg, volume) {
    if (seq !== _utteranceSeq) return;

    if (!hasSpeechSynthesis() || !dlg || !dlg.text) {
      _isSpeaking = false;
      _currentPriority = 0;
      _needsTapUnlock = false;
      if (!hasSpeechSynthesis()) {
        _ttsUnsupportedNote = true;
      }
      syncUI();
      emit('voice:unsupported', { key: dlg ? dlg.key : null, text: dlg ? dlg.text : '' });
      return;
    }

    var launch = function () {
      if (seq !== _utteranceSeq) return;
      try {
        var utter = new root.SpeechSynthesisUtterance(dlg.text);
        var voiceObj = pickBestVoice(dlg.speechLang, dlg.fallbackSpeechLang);
        if (voiceObj) {
          utter.voice = voiceObj;
          utter.lang = voiceObj.lang || dlg.speechLang || 'hi-IN';
        } else {
          utter.lang = dlg.speechLang || 'hi-IN';
        }
        utter.rate = getSpeedRate();
        utter.pitch = 1.0;
        utter.volume = typeof volume === 'number' ? volume : NORMAL_VOLUME;

        var started = false;
        var completed = false;

        var done = function () {
          if (completed || seq !== _utteranceSeq) return;
          completed = true;
          finishUtterance(seq, dlg);
        };

        utter.onstart = function () {
          if (seq !== _utteranceSeq) return;
          started = true;
          if (_startWatchTimer) { clearTimeout(_startWatchTimer); _startWatchTimer = null; }
          _needsTapUnlock = false;
          _ttsUnsupportedNote = false;
          _isSpeaking = true;
          if (_isRecording) _spokeDuringCurrentRec = true;
          syncUI();
        };

        utter.onend = done;

        utter.onerror = function (evt) {
          if (seq !== _utteranceSeq) return;
          var errType = (evt && evt.error) || '';
          if (errType === 'canceled' || errType === 'interrupted') {
            completed = true;
            return;
          }
          completed = true;
          clearTimers();
          _isSpeaking = false;
          _currentPriority = 0;
          if (errType === 'not-allowed' || errType === 'audio-busy') {
            _needsTapUnlock = true;
          }
          syncUI();
        };

        /* Detect silent autoplay blocking without faking an active speaking wave */
        _startWatchTimer = setTimeout(function () {
          if (seq !== _utteranceSeq || started || completed) return;
          if (!_hasUserGesture) {
            _needsTapUnlock = true;
            _isSpeaking = false;
            _currentPriority = 0;
            try { root.speechSynthesis.cancel(); } catch (_e) {}
            syncUI();
          }
        }, START_TIMEOUT_MS);

        /* Watchdog so stalled mobile TTS engines never stick in speaking state */
        var estMs = Math.max(4000, Math.min(30000, Math.round((dlg.text.length * 105) / getSpeedRate())));
        _watchdogTimer = setTimeout(done, estMs);

        root.speechSynthesis.speak(utter);
      } catch (_err) {
        if (seq !== _utteranceSeq) return;
        clearTimers();
        _isSpeaking = false;
        _currentPriority = 0;
        syncUI();
      }
    };

    /* Defer slightly after cancel() to dodge Android Chrome's cancel-then-speak bug */
    _speakDeferTimer = setTimeout(launch, CANCEL_DEFER_MS);
  }

  function playDialogueAudio(dlg) {
    if (!dlg || !dlg.text) return;

    /* Rule #1: strictly cancel previous utterance and advance generation token */
    stopPlayback({ silentSync: true, silentEmit: true, reason: 'preempted' });
    var seq = _utteranceSeq;

    var isCritical = (dlg.priority || PRIORITY.NORMAL) >= PRIORITY.CRITICAL;
    if (isPermanentlyMuted()) {
      syncUI();
      return;
    }
    if (_stepMuted && !isCritical) {
      syncUI();
      return;
    }
    if (_isRecording && !isEarphoneGuideEnabled() && !isCritical) {
      syncUI();
      return;
    }

    /* Before first user gesture on mobile, show subtitle and invite tap instead of failing silently */
    if (!_hasUserGesture && dlg.source !== 'replay' && dlg.source !== 'unmute') {
      _needsTapUnlock = isSpeechSupported();
      _currentPriority = 0;
      syncUI();
      return;
    }

    _currentPriority = dlg.priority || PRIORITY.NORMAL;
    var volume = _isRecording ? EARPHONE_REC_VOLUME : NORMAL_VOLUME;

    var clipPath = dlg.clipPath;
    var tryClip = canUseRemoteClips() && clipPath && !hasOwn(_failedClips, clipPath);

    if (tryClip) {
      try {
        var audio = new root.Audio(clipPath);
        _activeAudio = audio;
        audio.playbackRate = getSpeedRate();
        audio.volume = volume;
        var settled = false;

        var fallbackToTTS = function () {
          if (settled || seq !== _utteranceSeq) return;
          settled = true;
          clearTimers();
          _activeAudio = null;
          _failedClips[clipPath] = true;
          _clipFailStreak += 1;
          if (_clipFailStreak >= CLIP_SESSION_FAIL_LIMIT) {
            _clipsDisabledForSession = true;
          }
          speakWithWebSpeech(seq, dlg, volume);
        };

        audio.onplay = function () {
          if (seq !== _utteranceSeq) return;
          if (_clipTimer) { clearTimeout(_clipTimer); _clipTimer = null; }
          _clipFailStreak = 0;
          _needsTapUnlock = false;
          _ttsUnsupportedNote = false;
          _isSpeaking = true;
          if (_isRecording) _spokeDuringCurrentRec = true;
          syncUI();
        };

        audio.onended = function () {
          if (settled || seq !== _utteranceSeq) return;
          settled = true;
          finishUtterance(seq, dlg);
        };

        audio.onerror = fallbackToTTS;
        audio.onabort = fallbackToTTS;

        _clipTimer = setTimeout(fallbackToTTS, CLIP_LOAD_TIMEOUT_MS);
        var playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(function (err) {
            if (seq !== _utteranceSeq) return;
            if (err && err.name === 'NotAllowedError') {
              settled = true;
              clearTimers();
              _activeAudio = null;
              _isSpeaking = false;
              _currentPriority = 0;
              _needsTapUnlock = true;
              syncUI();
              return;
            }
            fallbackToTTS();
          });
        }
        return;
      } catch (_err) {
        _activeAudio = null;
      }
    }

    speakWithWebSpeech(seq, dlg, volume);
  }

  /* =========================================================================
   * 7. PUBLIC VOICE GUIDE CORE API
   * ========================================================================= */

  function speak(key, vars, opts) {
    if (!_initialized) init();
    var options = (opts && typeof opts === 'object') ? opts : {};
    var priority = typeof options.priority === 'number' ? options.priority : PRIORITY.NORMAL;
    var forceReplay = Boolean(options.forceReplay);
    var source = options.source || 'guide';

    var dlg = resolveDialogue(key, vars, options);
    dlg.priority = priority;
    dlg.source = source;
    dlg.timestamp = Date.now();

    if (!dlg.text) {
      return { ok: false, reason: 'empty_dialogue', key: dlg.key };
    }

    /* Rule #4: Priority check — lower-priority chatter cannot interrupt active alert/critical */
    if (_isSpeaking && priority < _currentPriority && !forceReplay) {
      return { ok: false, reason: 'lower_priority', key: dlg.key };
    }

    /* Rule #3: Standing on the same step will NOT repeat the same message unless explicit replay */
    var sig = (_currentStepId || '') + '|' + dlg.lang + '|' + dlg.key + '|' + dlg.text;
    if (!forceReplay && sig === _spokenSigForStep) {
      _lastDialogue = dlg;
      syncUI();
      return { ok: true, deduped: true, key: dlg.key, text: dlg.text };
    }

    _spokenSigForStep = sig;
    _lastDialogue = dlg;
    _ttsUnsupportedNote = false;

    /* Critical security alerts override current-step mute (still obey permanent mute) */
    if (priority >= PRIORITY.CRITICAL && !isPermanentlyMuted()) {
      _stepMuted = false;
    }

    if (isPermanentlyMuted() || (_stepMuted && priority < PRIORITY.CRITICAL)) {
      syncUI();
      return { ok: true, muted: true, key: dlg.key, text: dlg.text };
    }

    if (_isRecording && !isEarphoneGuideEnabled() && priority < PRIORITY.CRITICAL) {
      syncUI();
      return { ok: true, mutedByRecording: true, key: dlg.key, text: dlg.text };
    }

    playDialogueAudio(dlg);
    emit('voice:speak', { key: dlg.key, text: dlg.text, priority: priority, source: source });
    return { ok: true, key: dlg.key, text: dlg.text };
  }

  function alertWarning(key, vars, opts) {
    var options = (opts && typeof opts === 'object') ? cloneFlatObj(opts) : {};
    options.priority = PRIORITY.ALERT;
    options.forceReplay = true;
    options.source = 'alert';
    return speak(key, vars, options);
  }

  /* Rule #4: Red security alerts (e.g. OTP/Aadhaar/PAN) immediately preempt everything */
  function speakCritical(key, vars, opts) {
    var options = (opts && typeof opts === 'object') ? cloneFlatObj(opts) : {};
    options.priority = PRIORITY.CRITICAL;
    options.forceReplay = true;
    options.source = 'critical';
    return speak(key, vars, options);
  }

  /* Primary screen/step transition: automatically re-enables voice unless permanently muted */
  function enterStep(stepId, key, vars, opts) {
    if (!_initialized) init();
    var options = (opts && typeof opts === 'object') ? cloneFlatObj(opts) : {};
    var normalizedStep = String(stepId || key || 'step');
    var stepChanged = normalizedStep !== _currentStepId;

    if (stepChanged) {
      _currentStepId = normalizedStep;
      _spokenSigForStep = '';
      _stepMuted = false; /* Auto-re-enable on next primary step */
    }

    if (!key) {
      if (stepChanged) stopPlayback({ reason: 'step_enter' });
      return { ok: true, stepId: normalizedStep, stepChanged: stepChanged };
    }

    options.priority = options.priority || PRIORITY.STEP;
    options.forceReplay = Boolean(options.forceReplay);
    options.source = 'step';
    return speak(key, vars, options);
  }

  /* Minor UI micro-actions (zoom slider, typing, toggles) NEVER unmute or repeat audio */
  function notifyMicroAction(key, vars) {
    if (!_initialized) init();
    if (!key) return { ok: false, reason: 'no_key' };
    var dlg = resolveDialogue(key, vars, null);
    if (!dlg.text) return { ok: false, reason: 'empty_dialogue' };
    dlg.priority = PRIORITY.NORMAL;
    dlg.source = 'micro';
    dlg.timestamp = Date.now();
    _lastDialogue = dlg;
    syncUI();
    return { ok: true, captionOnly: true, key: dlg.key, text: dlg.text };
  }

  /* Rule #2: Explicit silent guard for PIN keypad taps */
  function notifyPinDigit() {
    return { ok: true, silent: true };
  }

  /* Tap on top-right Voice Guide pill */
  function toggleCurrentStepMute() {
    if (!_initialized) init();
    _hasUserGesture = true;

    if (isPermanentlyMuted()) {
      openSettingsFromVoice();
      return { ok: true, action: 'open_settings' };
    }

    if (_isRecording && !isEarphoneGuideEnabled()) {
      syncUI();
      return { ok: true, action: 'recording_quiet' };
    }

    if (!isSpeechSupported()) {
      _ttsUnsupportedNote = true;
      syncUI();
      emit('voice:unsupported', { key: _lastDialogue ? _lastDialogue.key : null });
      return { ok: false, action: 'unsupported' };
    }

    if (_needsTapUnlock && !_stepMuted) {
      _needsTapUnlock = false;
      if (_lastDialogue && _lastDialogue.key) {
        return replay();
      }
      syncUI();
      return { ok: true, action: 'unlocked' };
    }

    if (_stepMuted) {
      _stepMuted = false;
      _needsTapUnlock = false;
      if (_lastDialogue && _lastDialogue.key) {
        return speak(_lastDialogue.key, _lastDialogue.vars, {
          extraKeys: _lastDialogue.extraKeys,
          priority: PRIORITY.STEP,
          forceReplay: true,
          source: 'unmute'
        });
      }
      syncUI();
      return { ok: true, action: 'unmuted' };
    }

    _stepMuted = true;
    stopPlayback({ reason: 'pill_mute' });

    var store = getStore();
    var muteCount = 0;
    if (store && store.settings && typeof store.settings.incrementVoiceMuteCount === 'function') {
      muteCount = store.settings.incrementVoiceMuteCount();
    }
    syncUI();
    emit('voice:step_muted', { stepId: _currentStepId, muteCount: muteCount });
    return { ok: true, action: 'step_muted', muteCount: muteCount };
  }

  function replay() {
    if (!_initialized) init();
    _hasUserGesture = true;
    if (!_lastDialogue || !_lastDialogue.key) {
      return { ok: false, reason: 'nothing_to_replay' };
    }
    if (isPermanentlyMuted()) {
      return { ok: false, reason: 'permanently_muted' };
    }
    if (_isRecording && !isEarphoneGuideEnabled()) {
      return { ok: false, reason: 'recording_quiet' };
    }
    if (!isSpeechSupported()) {
      _ttsUnsupportedNote = true;
      syncUI();
      emit('voice:unsupported', { key: _lastDialogue.key });
      return { ok: false, reason: 'unsupported' };
    }

    _stepMuted = false;
    _needsTapUnlock = false;
    return speak(_lastDialogue.key, _lastDialogue.vars, {
      extraKeys: _lastDialogue.extraKeys,
      priority: PRIORITY.ALERT,
      forceReplay: true,
      source: 'replay'
    });
  }

  function setRecordingState(recording) {
    if (!_initialized) init();
    var nextRec = Boolean(recording);
    if (nextRec === _isRecording) {
      syncUI();
      return;
    }
    _isRecording = nextRec;
    if (_isRecording) {
      _spokeDuringCurrentRec = false;
      if (!isEarphoneGuideEnabled()) {
        stopPlayback({ reason: 'recording_started' });
        var silentDlg = resolveDialogue('camera_recording_silent_mode', null, null);
        if (silentDlg.text) {
          silentDlg.priority = PRIORITY.NORMAL;
          silentDlg.source = 'recording_silent';
          silentDlg.timestamp = Date.now();
          _lastDialogue = silentDlg;
        }
        syncUI();
      } else {
        syncUI();
      }
    } else {
      syncUI();
    }
  }

  function wasActiveDuringRecording() {
    return Boolean(_spokeDuringCurrentRec);
  }

  function setPermanentMute(muted) {
    if (!_initialized) init();
    var nextMuted = Boolean(muted);
    var store = getStore();
    if (store && store.settings) {
      if (typeof store.settings.setVoiceSettings === 'function') {
        store.settings.setVoiceSettings({ permanentlyMuted: nextMuted });
      }
      if (!nextMuted && typeof store.settings.resetVoiceMuteCount === 'function') {
        store.settings.resetVoiceMuteCount();
      }
    }
    if (nextMuted) {
      stopPlayback({ reason: 'permanent_mute' });
    } else {
      _stepMuted = false;
      syncUI();
    }
    return { ok: true, permanentlyMuted: nextMuted };
  }

  function openSettingsFromVoice() {
    emit('voice:open_settings', { source: 'voice_pill' });
  }

  /* =========================================================================
   * 8. SEMANTIC GUIDANCE HELPERS FOR DOWNSTREAM CHUNKS (6..12)
   *    Guarantees privacy rules & full status+audit guidance everywhere.
   * ========================================================================= */

  function speakCategoryGuidance(categoryId, isOwnScreen) {
    var i18n = getI18n();
    var voiceKey = isOwnScreen ? 'cat_own_screen' : ('cat_' + (categoryId || 'item'));
    if (i18n && i18n.semantic && typeof i18n.semantic.getCategoryGuidance === 'function') {
      var info = i18n.semantic.getCategoryGuidance(categoryId, isOwnScreen);
      if (info && info.voiceKey) voiceKey = info.voiceKey;
    }
    return speak(voiceKey, null, { priority: PRIORITY.STEP, source: 'category' });
  }

  function speakCameraReady(micState) {
    var key = 'camera_ready_mic_quiet';
    if (micState === 'ok') key = 'camera_ready_mic_ok';
    else if (micState === 'off') key = 'camera_ready_mic_off';
    return enterStep('camera:ready', key, null, { priority: PRIORITY.STEP });
  }

  function speakRecordingStep(stepText) {
    if (!_isRecording) return { ok: false, reason: 'not_recording' };
    var safeStep = scrubDynamicValue(stepText);
    if (!safeStep) return { ok: false, reason: 'empty_step' };
    if (!isEarphoneGuideEnabled()) {
      return notifyMicroAction('camera_recording_earphone_step', { step: safeStep });
    }
    return speak('camera_recording_earphone_step', { step: safeStep }, {
      priority: PRIORITY.STEP,
      forceReplay: true,
      source: 'recording_step'
    });
  }

  /* Privacy-first Result Card narrator: combines status + honest audit alerts + clock note */
  function speakProofResult(proofOrSummary) {
    if (!proofOrSummary || typeof proofOrSummary !== 'object') {
      return { ok: false, reason: 'invalid_proof' };
    }
    /* Rule #2: NEVER leak title, status, or details of a PIN-locked proof */
    if (proofOrSummary.locked === true) {
      return enterStep('pin_gate:proof:' + (proofOrSummary.id || 'locked'), 'pin_gate_guide');
    }

    var status = proofOrSummary.status || 'incomplete';
    var primaryKey = 'result_' + status;
    var extraKeys = [];

    var audioCode = proofOrSummary.audioAuditCode ||
      (proofOrSummary.audioAudit && proofOrSummary.audioAudit.code) || null;
    if (audioCode === 'turned_off_mid') {
      extraKeys.push('result_audit_audio_mid_off');
    } else if (audioCode === 'silent') {
      extraKeys.push('result_audit_audio_silent');
    }

    var lightCode = proofOrSummary.lightAuditCode ||
      (proofOrSummary.lightAudit && proofOrSummary.lightAudit.code) || null;
    if (lightCode === 'turned_off_mid') {
      extraKeys.push('result_audit_light_mid_off');
    }

    if (proofOrSummary.timeSource === 'device_clock' && status === 'live') {
      extraKeys.push('result_device_clock_note');
    }

    var stepId = 'result:' + (proofOrSummary.id || proofOrSummary.matchCode || status);
    return enterStep(stepId, primaryKey, null, {
      extraKeys: extraKeys,
      priority: status === 'changed' ? PRIORITY.ALERT : PRIORITY.STEP
    });
  }

  /* Privacy-first Folder Detail narrator: NEVER speaks locked folder name or contents */
  function speakFolderDetail(safeFolderView) {
    if (!safeFolderView || typeof safeFolderView !== 'object') {
      return { ok: false, reason: 'invalid_folder' };
    }
    if (safeFolderView.locked === true) {
      return enterStep('pin_gate:folder:' + (safeFolderView.id || 'locked'), 'pin_gate_guide');
    }
    var i18n = getI18n();
    var countsText = (i18n && i18n.semantic && typeof i18n.semantic.getFolderCountsText === 'function')
      ? i18n.semantic.getFolderCountsText(safeFolderView.summary)
      : String(safeFolderView.itemCount || 0);
    return enterStep(
      'folder:' + (safeFolderView.id || safeFolderView.matchCode || 'detail'),
      'folder_detail_guide',
      { counts: countsText }
    );
  }

  function speakPinGate(targetKey, isLockedOut) {
    var key = isLockedOut ? 'pin_locked_out' : 'pin_gate_guide';
    return enterStep('pin_gate:' + String(targetKey || 'item'), key, null, {
      priority: isLockedOut ? PRIORITY.ALERT : PRIORITY.STEP
    });
  }

  function getStatus() {
    return {
      initialized: _initialized,
      state: getVisualState(),
      speaking: _isSpeaking,
      stepMuted: _stepMuted,
      permanentlyMuted: isPermanentlyMuted(),
      recording: _isRecording,
      spokeDuringCurrentRec: _spokeDuringCurrentRec,
      hasUserGesture: _hasUserGesture,
      needsTapUnlock: _needsTapUnlock,
      currentStepId: _currentStepId,
      speed: (getSettings().voice && getSettings().voice.speed) || 'normal',
      earphoneGuideDuringRec: isEarphoneGuideEnabled(),
      speechSupported: isSpeechSupported(),
      ttsSupported: hasSpeechSynthesis(),
      clipsAvailable: canUseRemoteClips(),
      lastDialogueKey: _lastDialogue ? _lastDialogue.key : null,
      bakedIntoVideo: false
    };
  }

  /* =========================================================================
   * 9. LIFECYCLE LISTENERS (GESTURE UNLOCK, LANG SYNC, BACKGROUND SILENCE)
   * ========================================================================= */

  function markUserGesture() {
    if (_hasUserGesture) return;
    _hasUserGesture = true;
    if (_needsTapUnlock && !_stepMuted && !isPermanentlyMuted() && !_isRecording) {
      _needsTapUnlock = false;
      syncUI();
    }
  }

  function attachListeners() {
    if (!_elements) _elements = queryElements();
    if (_elements) {
      if (_elements.headerPill && _elements.headerPill.getAttribute('data-ls-voice-bound') !== '1') {
        _elements.headerPill.setAttribute('data-ls-voice-bound', '1');
        _elements.headerPill.addEventListener('click', function () {
          toggleCurrentStepMute();
        });
      }
      if (_elements.camPill && _elements.camPill.getAttribute('data-ls-voice-bound') !== '1') {
        _elements.camPill.setAttribute('data-ls-voice-bound', '1');
        _elements.camPill.addEventListener('click', function () {
          toggleCurrentStepMute();
        });
      }
      if (_elements.replayBtn && _elements.replayBtn.getAttribute('data-ls-voice-bound') !== '1') {
        _elements.replayBtn.setAttribute('data-ls-voice-bound', '1');
        _elements.replayBtn.addEventListener('click', function () {
          replay();
        });
      }
      if (_elements.hintBtn && _elements.hintBtn.getAttribute('data-ls-voice-bound') !== '1') {
        _elements.hintBtn.setAttribute('data-ls-voice-bound', '1');
        _elements.hintBtn.addEventListener('click', function () {
          openSettingsFromVoice();
        });
      }
    }

    if (hasSpeechSynthesis() && !_voicesBound) {
      _voicesBound = true;
      refreshVoices();
      try {
        if (typeof root.speechSynthesis.addEventListener === 'function') {
          root.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
        } else {
          root.speechSynthesis.onvoiceschanged = refreshVoices;
        }
      } catch (_err) {
        /* ignore */
      }
    }

    var store = getStore();
    if (store && typeof store.subscribe === 'function' && _storeUnsubs.length === 0) {
      _storeUnsubs.push(store.subscribe('settings:change', function () {
        if (isPermanentlyMuted()) {
          stopPlayback({ reason: 'settings_muted' });
        } else {
          syncUI();
        }
      }));

      _storeUnsubs.push(store.subscribe('lang:change', function () {
        /* Stop old-language speech cleanly, re-translate subtitle with preserved vars/extraKeys */
        stopPlayback({ silentSync: true, reason: 'lang_changed' });
        if (_lastDialogue && _lastDialogue.key) {
          var updated = resolveDialogue(_lastDialogue.key, _lastDialogue.vars, {
            extraKeys: _lastDialogue.extraKeys
          });
          if (updated.text) {
            updated.priority = _lastDialogue.priority;
            updated.source = _lastDialogue.source;
            updated.timestamp = _lastDialogue.timestamp;
            _lastDialogue = updated;
          }
        }
        syncUI();
      }));

      _storeUnsubs.push(store.subscribe('storage:error', function (payload) {
        if (payload && payload.error === 'quota_exceeded') {
          alertWarning('storage_warning');
        }
      }));
    }

    var i18n = getI18n();
    if (i18n && typeof i18n.onChange === 'function' && !_i18nUnsub) {
      _i18nUnsub = i18n.onChange(function () {
        if (_lastDialogue && _lastDialogue.key) {
          var updated = resolveDialogue(_lastDialogue.key, _lastDialogue.vars, {
            extraKeys: _lastDialogue.extraKeys
          });
          if (updated.text) {
            updated.priority = _lastDialogue.priority;
            updated.source = _lastDialogue.source;
            updated.timestamp = _lastDialogue.timestamp;
            _lastDialogue = updated;
          }
        }
        syncUI();
      });
    }

    if (!_windowListenersAttached && root && typeof root.addEventListener === 'function') {
      _windowListenersAttached = true;

      var silenceHandler = function () {
        stopPlayback({ reason: 'background_or_call' });
      };
      root.addEventListener('pagehide', silenceHandler);
      root.addEventListener('beforeunload', silenceHandler);
      root.addEventListener('blur', silenceHandler);

      if (root.document && typeof root.document.addEventListener === 'function') {
        root.document.addEventListener('visibilitychange', function () {
          if (root.document.hidden) {
            stopPlayback({ reason: 'visibility_hidden' });
          }
        });
        root.document.addEventListener('freeze', silenceHandler);
        root.document.addEventListener('pointerdown', markUserGesture, { capture: true, passive: true });
        root.document.addEventListener('keydown', markUserGesture, { capture: true, passive: true });
      }
    }
  }

  function init() {
    if (_initialized) {
      attachListeners();
      syncUI();
      return { ok: true, alreadyInitialized: true, status: getStatus() };
    }
    _initialized = true;
    attachListeners();
    syncUI();
    return { ok: true, alreadyInitialized: false, status: getStatus() };
  }

  /* =========================================================================
   * 10. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 5..14)
   * ========================================================================= */

  return {
    PRIORITY: PRIORITY,
    VOICE_STATES: VOICE_STATES,
    SPEED_RATES: SPEED_RATES,
    init: init,
    subscribe: subscribe,
    speak: speak,
    alertWarning: alertWarning,
    speakCritical: speakCritical,
    enterStep: enterStep,
    notifyMicroAction: notifyMicroAction,
    notifyPinDigit: notifyPinDigit,
    toggleCurrentStepMute: toggleCurrentStepMute,
    replay: replay,
    stop: stopPlayback,
    setRecordingState: setRecordingState,
    wasActiveDuringRecording: wasActiveDuringRecording,
    setPermanentMute: setPermanentMute,
    openSettingsFromVoice: openSettingsFromVoice,
    speakCategoryGuidance: speakCategoryGuidance,
    speakCameraReady: speakCameraReady,
    speakRecordingStep: speakRecordingStep,
    speakProofResult: speakProofResult,
    speakFolderDetail: speakFolderDetail,
    speakPinGate: speakPinGate,
    getStatus: getStatus,
    isPermanentlyMuted: isPermanentlyMuted,
    isSpeechSupported: isSpeechSupported,
    scrubDynamicValue: scrubDynamicValue,
    syncUI: syncUI
  };
}));
