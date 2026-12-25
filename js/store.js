/**
 * LiveSeal — Chunk 1: Core Data Contract, Rules Engine & Safe Storage
 * Target path in repository: liveseal/js/store.js
 *
 * Design principles:
 * - Zero external dependencies; works via plain <script src="js/store.js"></script>
 *   on GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Single source of truth for all schemas, enums, validation rules, and state transitions.
 * - Language-neutral IDs everywhere (never stores translated strings in persisted records).
 * - Zero hardcoded example data, fake cities, demo PINs, or decorative trust flags.
 * - Safe localStorage metadata store (with QuotaExceeded + corruption + memory-only fallback)
 *   plus separate IndexedDB media blob wrapper (with in-memory Map fallback).
 * - Pub/Sub events so upcoming modules (i18n, voice, camera, result, share, tools, folders)
 *   stay decoupled without clobbering one another.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealStore = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS & IMMUTABLE CONTRACT ENUMS
   * ========================================================================= */

  var SCHEMA_VERSION = 1;
  var STORAGE_KEY = 'liveseal_state_v1';
  var DRAFT_KEY = 'liveseal_draft_v1';
  var UI_CTX_KEY = 'liveseal_ui_ctx_v1';
  var MEDIA_DB_NAME = 'liveseal_media_v1';
  var MEDIA_STORE_NAME = 'blobs';

  var LANGUAGES = Object.freeze(['hi', 'hing', 'en']);
  var THEMES = Object.freeze(['light', 'dark']);
  var RECORD_MODES = Object.freeze(['quick', 'guided']);
  var MODE_MAX_SEC = Object.freeze({ quick: 15, guided: 60 });
  var MIN_DURATION_SEC = 3;

  var CATEGORIES = Object.freeze([
    'item',
    'parcel',
    'room',
    'vehicle',
    'docs',
    'work',
    'other'
  ]);

  /* Neutral guidance keys consumed by i18n.js, home-view.js, camera.js, and voice.js.
   * Phone/screen mirror guidance is NEVER attached to 'item' unless user explicitly
   * enables isOwnScreen === true. */
  var CATEGORY_META = Object.freeze({
    item: Object.freeze({ id: 'item', guidanceKey: 'all_sides', rotateObjectHint: true, allowOwnScreenOption: true }),
    parcel: Object.freeze({ id: 'parcel', guidanceKey: 'parcel_seal', rotateObjectHint: true, allowOwnScreenOption: false }),
    room: Object.freeze({ id: 'room', guidanceKey: 'room_pan', rotateObjectHint: false, allowOwnScreenOption: false }),
    vehicle: Object.freeze({ id: 'vehicle', guidanceKey: 'vehicle_walk', rotateObjectHint: false, allowOwnScreenOption: false }),
    docs: Object.freeze({ id: 'docs', guidanceKey: 'docs_overhead', rotateObjectHint: false, allowOwnScreenOption: false }),
    work: Object.freeze({ id: 'work', guidanceKey: 'work_clear', rotateObjectHint: false, allowOwnScreenOption: true }),
    other: Object.freeze({ id: 'other', guidanceKey: 'general', rotateObjectHint: false, allowOwnScreenOption: true })
  });

  var CHECKLIST_STEP_IDS = Object.freeze([
    'all_sides',
    'seal_condition',
    'working_test',
    'label_id',
    'final_handover'
  ]);

  var STATUSES = Object.freeze(['live', 'incomplete', 'offline', 'changed', 'decided']);
  var STATUS_BADGE_MAP = Object.freeze({
    live: 'green',
    incomplete: 'amber',
    offline: 'slate',
    changed: 'red',
    decided: 'blue'
  });

  var DECISION_OUTCOMES = Object.freeze(['approved', 'reRecord']);
  var CAMERA_FACINGS = Object.freeze(['environment', 'user', 'fallback_canvas']);
  var TIME_SOURCES = Object.freeze(['device_clock', 'server_utc']);
  var MEDIA_STATES = Object.freeze(['available', 'receipt_only', 'expired', 'missing']);
  var AUDIO_AUDIT_CODES = Object.freeze(['off', 'turned_off_mid', 'silent', 'recorded', 'fallback_on']);
  var LIGHT_AUDIT_CODES = Object.freeze(['off', 'turned_off_mid', 'on_browser_only']);
  var REQUEST_STATUSES = Object.freeze(['open', 'fulfilled', 'flagged_suspicious', 'cancelled']);
  var TIMELINE_TYPES = Object.freeze([
    'start',
    'code',
    'step',
    'angle',
    'audio_change',
    'light_change',
    'interrupted',
    'end',
    'sealed'
  ]);

  var RETENTION_DAYS_OPTIONS = Object.freeze([7, 14, 30]);
  var MAX_VIEWS_OPTIONS = Object.freeze([null, 2, 5]);

  var VOICE_SPEEDS = Object.freeze(['slow', 'normal']);
  var QUALITY_PROFILES = Object.freeze({
    balanced: Object.freeze({ id: 'balanced', videoBitsPerSecond: 900000, audioBitsPerSecond: 64000 }),
    light: Object.freeze({ id: 'light', videoBitsPerSecond: 500000, audioBitsPerSecond: 48000 })
  });

  var PIN_LENGTH = 6;
  var PIN_MAX_ATTEMPTS = 5;
  var PIN_LOCKOUT_MS = 15 * 60 * 1000;

  var MATCH_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; /* Excludes 0/O, 1/I */
  var MATCH_CODE_PREFIX = 'LS-';
  var MATCH_CODE_LENGTH = 3;

  var APPROX_QUOTA_BYTES = 5 * 1024 * 1024;
  var STORAGE_WARN_RATIO = 0.75;
  var STORAGE_FULL_RATIO = 0.92;
  var MAX_THUMBNAIL_CHARS = 65000; /* ~48 KB compressed JPEG data URL cap */
  var MAX_CUSTOM_TITLE_LEN = 60;
  var MAX_CUSTOM_NOTE_LEN = 240;
  var MAX_CUSTOM_STEPS = 5;
  var MAX_FOLDER_NAME_LEN = 60;
  var MAX_FLAG_REASON_LEN = 160;
  var MAX_ASPECT_LABEL_LEN = 12;
  var AUDIO_SILENT_THRESHOLD = 0.015;
  var MAX_TIMELINE_EVENTS = 60;
  var MAX_CHUNKS = 12;

  /* Neutral Stage-2 backend config hook (no hardcoded third-party domain). */
  var BACKEND_DEFAULT = Object.freeze({
    enabled: false,
    mode: 'browser_only',
    apiBaseUrl: null
  });

  var CONSTANTS = Object.freeze({
    SCHEMA_VERSION: SCHEMA_VERSION,
    STORAGE_KEY: STORAGE_KEY,
    DRAFT_KEY: DRAFT_KEY,
    UI_CTX_KEY: UI_CTX_KEY,
    MEDIA_DB_NAME: MEDIA_DB_NAME,
    MEDIA_STORE_NAME: MEDIA_STORE_NAME,
    LANGUAGES: LANGUAGES,
    THEMES: THEMES,
    CATEGORIES: CATEGORIES,
    CATEGORY_META: CATEGORY_META,
    CHECKLIST_STEP_IDS: CHECKLIST_STEP_IDS,
    RECORD_MODES: RECORD_MODES,
    MODE_MAX_SEC: MODE_MAX_SEC,
    MIN_DURATION_SEC: MIN_DURATION_SEC,
    STATUSES: STATUSES,
    STATUS_BADGE_MAP: STATUS_BADGE_MAP,
    DECISION_OUTCOMES: DECISION_OUTCOMES,
    CAMERA_FACINGS: CAMERA_FACINGS,
    TIME_SOURCES: TIME_SOURCES,
    MEDIA_STATES: MEDIA_STATES,
    AUDIO_AUDIT_CODES: AUDIO_AUDIT_CODES,
    LIGHT_AUDIT_CODES: LIGHT_AUDIT_CODES,
    REQUEST_STATUSES: REQUEST_STATUSES,
    TIMELINE_TYPES: TIMELINE_TYPES,
    RETENTION_DAYS_OPTIONS: RETENTION_DAYS_OPTIONS,
    MAX_VIEWS_OPTIONS: MAX_VIEWS_OPTIONS,
    VOICE_SPEEDS: VOICE_SPEEDS,
    QUALITY_PROFILES: QUALITY_PROFILES,
    PIN_LENGTH: PIN_LENGTH,
    PIN_MAX_ATTEMPTS: PIN_MAX_ATTEMPTS,
    PIN_LOCKOUT_MS: PIN_LOCKOUT_MS,
    MATCH_CODE_ALPHABET: MATCH_CODE_ALPHABET,
    MATCH_CODE_PREFIX: MATCH_CODE_PREFIX,
    MATCH_CODE_LENGTH: MATCH_CODE_LENGTH,
    APPROX_QUOTA_BYTES: APPROX_QUOTA_BYTES,
    STORAGE_WARN_RATIO: STORAGE_WARN_RATIO,
    STORAGE_FULL_RATIO: STORAGE_FULL_RATIO,
    MAX_THUMBNAIL_CHARS: MAX_THUMBNAIL_CHARS,
    MAX_CUSTOM_TITLE_LEN: MAX_CUSTOM_TITLE_LEN,
    MAX_CUSTOM_NOTE_LEN: MAX_CUSTOM_NOTE_LEN,
    MAX_CUSTOM_STEPS: MAX_CUSTOM_STEPS,
    MAX_FOLDER_NAME_LEN: MAX_FOLDER_NAME_LEN,
    MAX_FLAG_REASON_LEN: MAX_FLAG_REASON_LEN,
    AUDIO_SILENT_THRESHOLD: AUDIO_SILENT_THRESHOLD,
    BACKEND_DEFAULT: BACKEND_DEFAULT
  });

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE (NOT ALL PERSISTED)
   * ========================================================================= */

  var _state = null;
  var _initialized = false;
  var _storageMode = 'localStorage'; /* 'localStorage' | 'memory_only' */
  var _memoryStore = Object.create(null); /* Fallback when localStorage is blocked */
  var _memoryMedia = new Map(); /* Fallback when IndexedDB is unavailable */
  var _idbPromise = null;
  var _listeners = Object.create(null);

  /* Session-only RAM unlocks: NEVER persisted to localStorage.
   * Two-layer PIN rule: unlocking a folder NEVER unlocks proofs inside it. */
  var _sessionUnlockedProofs = new Set();
  var _sessionUnlockedFolders = new Set();
  var _sessionVoiceMuteCount = 0;
  var _onlineListenersAttached = false;
  var _storageListenerAttached = false;
  var _onlineStatus = true;

  /* =========================================================================
   * 3. CORE UTILITIES (ZERO DEPENDENCIES, DEFENSIVE)
   * ========================================================================= */

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isPlainObject(val) {
    return val !== null && typeof val === 'object' && !Array.isArray(val);
  }

  function isFiniteNum(val) {
    return typeof val === 'number' && isFinite(val);
  }

  function clamp(num, min, max) {
    var n = isFiniteNum(num) ? num : min;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function clone(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) {
      var arr = new Array(obj.length);
      for (var i = 0; i < obj.length; i++) {
        arr[i] = clone(obj[i]);
      }
      return arr;
    }
    var out = {};
    var keys = Object.keys(obj);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      out[k] = clone(obj[k]);
    }
    return out;
  }

  function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/`/g, '&#96;');
  }

  function sanitizeText(str, maxLen) {
    if (str === null || str === undefined) return '';
    var limit = isFiniteNum(maxLen) && maxLen > 0 ? Math.floor(maxLen) : MAX_CUSTOM_TITLE_LEN;
    var cleaned = String(str)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length > limit) {
      cleaned = cleaned.slice(0, limit).trim();
    }
    return cleaned;
  }

  function normalizeHex(str, minLen) {
    if (typeof str !== 'string') return null;
    var cleaned = str.trim().toLowerCase();
    var min = isFiniteNum(minLen) ? minLen : 16;
    if (cleaned.length < min || cleaned.length > 128) return null;
    if (!/^[0-9a-f]+$/.test(cleaned)) return null;
    return cleaned;
  }

  function isValidToken(str, minLen, maxLen) {
    if (typeof str !== 'string') return false;
    var min = isFiniteNum(minLen) ? minLen : 4;
    var max = isFiniteNum(maxLen) ? maxLen : 80;
    if (str.length < min || str.length > max) return false;
    return /^[A-Za-z0-9_-]+$/.test(str);
  }

  function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    var maxLen = Math.max(a.length, b.length);
    var diff = a.length ^ b.length;
    for (var i = 0; i < maxLen; i++) {
      var ca = i < a.length ? a.charCodeAt(i) : 0;
      var cb = i < b.length ? b.charCodeAt(i) : 0;
      diff |= (ca ^ cb);
    }
    return diff === 0;
  }

  function getRandomBytes(length) {
    var out = new Uint8Array(length);
    var cryptoObj = root && root.crypto ? root.crypto : null;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      cryptoObj.getRandomValues(out);
      return out;
    }
    for (var i = 0; i < length; i++) {
      out[i] = Math.floor(Math.random() * 256);
    }
    return out;
  }

  function bytesToHex(bytes) {
    var hex = '';
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i].toString(16);
      hex += (b.length === 1 ? '0' : '') + b;
    }
    return hex;
  }

  function generateId(prefix) {
    var safePrefix = sanitizeText(prefix || 'id', 10).replace(/[^A-Za-z0-9_-]/g, '') || 'id';
    return safePrefix + '_' + Date.now().toString(36) + '_' + bytesToHex(getRandomBytes(6));
  }

  function generateSecretToken(byteLen) {
    var len = isFiniteNum(byteLen) && byteLen >= 12 ? Math.floor(byteLen) : 16;
    return bytesToHex(getRandomBytes(len));
  }

  function generateVerificationCode() {
    /* Always 4 clear digits in range 1000..9999 */
    var bytes = getRandomBytes(4);
    var val = (((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3]) >>> 0;
    return String(1000 + (val % 9000));
  }

  function collectExistingMatchCodes(stateRef) {
    var set = new Set();
    var s = stateRef || _state;
    if (!s) return set;
    var i;
    for (i = 0; i < s.proofs.length; i++) {
      if (s.proofs[i].matchCode) set.add(s.proofs[i].matchCode.toUpperCase());
    }
    for (i = 0; i < s.requests.length; i++) {
      if (s.requests[i].matchCode) set.add(s.requests[i].matchCode.toUpperCase());
    }
    for (i = 0; i < s.folders.length; i++) {
      if (s.folders[i].matchCode) set.add(s.folders[i].matchCode.toUpperCase());
    }
    return set;
  }

  function generateMatchCode(existingCodes) {
    var used = existingCodes instanceof Set ? existingCodes : collectExistingMatchCodes();
    var alphaLen = MATCH_CODE_ALPHABET.length;
    var codeLen = MATCH_CODE_LENGTH;
    for (var attempt = 0; attempt < 64; attempt++) {
      /* Slightly expand code length if local collision pool fills up */
      var curLen = attempt < 40 ? codeLen : codeLen + 1;
      var bytes = getRandomBytes(curLen);
      var suffix = '';
      for (var i = 0; i < curLen; i++) {
        suffix += MATCH_CODE_ALPHABET.charAt(bytes[i] % alphaLen);
      }
      var candidate = MATCH_CODE_PREFIX + suffix;
      if (!used.has(candidate)) return candidate;
    }
    return MATCH_CODE_PREFIX + bytesToHex(getRandomBytes(3)).toUpperCase();
  }

  function normalizeMatchCode(code) {
    if (typeof code !== 'string') return null;
    var c = code.trim().toUpperCase();
    if (!/^LS-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ0-9]{3,8}$/.test(c)) return null;
    return c;
  }

  /* Returns language-neutral timestamp pieces so i18n.js renders pure hi/hing/en
   * without leaking English "pm" into Hindi mode. */
  function formatLocalTimestampParts(ts) {
    var ms = isFiniteNum(ts) ? ts : Date.now();
    var d = new Date(ms);
    if (isNaN(d.getTime())) d = new Date();
    var h24 = d.getHours();
    var h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    return {
      timestampMs: d.getTime(),
      year: d.getFullYear(),
      monthIndex: d.getMonth(), /* 0..11 */
      day: d.getDate(),
      hour24: h24,
      hour12: h12,
      minute: d.getMinutes(),
      second: d.getSeconds(),
      period: h24 < 12 ? 'am' : 'pm'
    };
  }

  function getBaseUrl(overrideBaseUrl) {
    if (typeof overrideBaseUrl === 'string' && overrideBaseUrl.trim()) {
      return overrideBaseUrl.trim().split('#')[0];
    }
    if (root && root.location && typeof root.location.href === 'string') {
      return root.location.href.split('#')[0];
    }
    return '';
  }

  function buildPublicProofLink(matchCode, baseUrl) {
    var code = normalizeMatchCode(matchCode);
    if (!code) return null;
    return getBaseUrl(baseUrl) + '#p=' + encodeURIComponent(code);
  }

  function buildSenderRequestLink(reqId, senderToken, baseUrl) {
    if (!isValidToken(reqId) || !isValidToken(senderToken, 8, 128)) return null;
    return getBaseUrl(baseUrl) + '#r=' + encodeURIComponent(reqId) + '&s=' + encodeURIComponent(senderToken);
  }

  function buildBuyerRequestLink(reqId, buyerKey, baseUrl) {
    if (!isValidToken(reqId) || !isValidToken(buyerKey, 8, 128)) return null;
    return getBaseUrl(baseUrl) + '#r=' + encodeURIComponent(reqId) + '&k=' + encodeURIComponent(buyerKey);
  }

  function buildFolderLink(folderMatchCode, baseUrl) {
    var code = normalizeMatchCode(folderMatchCode);
    if (!code) return null;
    return getBaseUrl(baseUrl) + '#f=' + encodeURIComponent(code);
  }

  function safeDecode(val) {
    try {
      return decodeURIComponent(val);
    } catch (_e) {
      return null;
    }
  }

  function parseAppHash(hashStr) {
    var raw = typeof hashStr === 'string'
      ? hashStr
      : (root && root.location && typeof root.location.hash === 'string' ? root.location.hash : '');
    raw = raw.replace(/^#/, '').trim();
    if (!raw) return { type: 'none' };

    var parts = raw.split('&');
    var params = Object.create(null);
    for (var i = 0; i < parts.length; i++) {
      var idx = parts[i].indexOf('=');
      if (idx <= 0) return { type: 'invalid' };
      var k = safeDecode(parts[i].slice(0, idx));
      var v = safeDecode(parts[i].slice(idx + 1));
      if (k === null || v === null) return { type: 'invalid' };
      if (hasOwn(params, k)) return { type: 'invalid' }; /* Reject duplicate keys */
      params[k] = v;
    }

    var keys = Object.keys(params);
    if (keys.length === 1 && hasOwn(params, 'p')) {
      var pCode = normalizeMatchCode(params.p);
      return pCode ? { type: 'proof', matchCode: pCode } : { type: 'invalid' };
    }
    if (keys.length === 1 && hasOwn(params, 'f')) {
      var fCode = normalizeMatchCode(params.f);
      return fCode ? { type: 'folder', matchCode: fCode } : { type: 'invalid' };
    }
    if (keys.length === 2 && hasOwn(params, 'r')) {
      /* Security rule: never accept both sender (s) and buyer (k) in same URL */
      var hasS = hasOwn(params, 's');
      var hasK = hasOwn(params, 'k');
      if (hasS && hasK) return { type: 'invalid' };
      if (!isValidToken(params.r)) return { type: 'invalid' };
      if (hasS && isValidToken(params.s, 8, 128)) {
        return { type: 'request_sender', reqId: params.r, senderToken: params.s };
      }
      if (hasK && isValidToken(params.k, 8, 128)) {
        return { type: 'request_buyer', reqId: params.r, buyerKey: params.k };
      }
    }
    return { type: 'invalid' };
  }

  /* =========================================================================
   * 4. PUB / SUB EVENT BUS
   * ========================================================================= */

  function subscribe(eventName, fn) {
    if (typeof eventName !== 'string' || typeof fn !== 'function') {
      return function () {};
    }
    if (!hasOwn(_listeners, eventName)) {
      _listeners[eventName] = [];
    }
    _listeners[eventName].push(fn);
    return function unsubscribe() {
      var list = _listeners[eventName];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  function emit(eventName, payload) {
    var list = _listeners[eventName];
    if (!list || list.length === 0) return;
    var snapshot = list.slice();
    for (var i = 0; i < snapshot.length; i++) {
      try {
        snapshot[i](payload);
      } catch (_err) {
        /* Isolate subscriber errors so one broken listener cannot stall others */
      }
    }
  }

  /* =========================================================================
   * 5. NORMALIZERS & VALIDATORS
   * ========================================================================= */

  function normalizeEnum(val, allowed, fallback) {
    for (var i = 0; i < allowed.length; i++) {
      if (allowed[i] === val) return val;
    }
    return fallback;
  }

  function normalizeRetentionDays(val) {
    var n = Number(val);
    return normalizeEnum(n, RETENTION_DAYS_OPTIONS, 7);
  }

  function normalizeMaxViews(val) {
    if (val === null || val === undefined || val === '' || val === 'unlimited') return null;
    var n = Number(val);
    return normalizeEnum(n, [2, 5], null);
  }

  function normalizePinMeta(raw) {
    if (!isPlainObject(raw) || !raw.enabled) {
      return { enabled: false, hash: null, salt: null, version: 1 };
    }
    /* Security guard: strictly refuse raw 6-digit plaintext PIN inside hash slot */
    if (typeof raw.hash !== 'string' || /^\d{6}$/.test(raw.hash.trim())) {
      return { enabled: false, hash: null, salt: null, version: 1 };
    }
    var hash = normalizeHex(raw.hash, 32);
    var salt = normalizeHex(raw.salt, 8);
    if (!hash || !salt) {
      return { enabled: false, hash: null, salt: null, version: 1 };
    }
    return { enabled: true, hash: hash, salt: salt, version: 1 };
  }

  function isValidHashedPinMeta(raw) {
    var norm = normalizePinMeta(raw);
    return norm.enabled === true;
  }

  function normalizeThumbnail(val) {
    if (typeof val !== 'string' || !val) return { ok: true, value: null };
    var trimmed = val.trim();
    /* Allow only image/jpeg, image/png, image/webp data URLs */
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
      return { ok: false, value: null, error: 'invalid_thumbnail_format' };
    }
    if (trimmed.length > MAX_THUMBNAIL_CHARS) {
      return { ok: false, value: null, error: 'thumbnail_too_large' };
    }
    return { ok: true, value: trimmed };
  }

  function sanitizeStepIds(list, mode) {
    if (mode === 'quick' || !Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length && out.length < MAX_CUSTOM_STEPS; i++) {
      var id = list[i];
      if (CHECKLIST_STEP_IDS.indexOf(id) !== -1 && out.indexOf(id) === -1) {
        out.push(id);
      }
    }
    return out;
  }

  function sanitizeCustomSteps(list, mode, maxRemaining) {
    if (mode === 'quick' || !Array.isArray(list)) return [];
    var cap = isFiniteNum(maxRemaining) ? Math.max(0, Math.floor(maxRemaining)) : MAX_CUSTOM_STEPS;
    var out = [];
    for (var i = 0; i < list.length && out.length < cap; i++) {
      var txt = sanitizeText(list[i], MAX_CUSTOM_TITLE_LEN);
      if (txt && out.indexOf(txt) === -1) {
        out.push(txt);
      }
    }
    return out;
  }

  function deriveAudioAuditCode(raw) {
    if (!isPlainObject(raw) || !raw.enabledAtStart) return 'off';
    if (raw.turnedOffMidRec) return 'turned_off_mid';
    if (raw.micActive) {
      var lvl = isFiniteNum(raw.maxLevel) ? raw.maxLevel : 0;
      return lvl < AUDIO_SILENT_THRESHOLD ? 'silent' : 'recorded';
    }
    return 'fallback_on';
  }

  function normalizeAudioAudit(raw) {
    var src = isPlainObject(raw) ? raw : {};
    var enabledAtStart = Boolean(src.enabledAtStart);
    var turnedOffMidRec = enabledAtStart ? Boolean(src.turnedOffMidRec) : false;
    var turnedOnMidRec = !enabledAtStart ? Boolean(src.turnedOnMidRec) : false;
    var micActive = Boolean(src.micActive);
    var maxLevel = clamp(isFiniteNum(src.maxLevel) ? src.maxLevel : 0, 0, 1);
    var silentGestureUsed = Boolean(src.silentGestureUsed);
    var obj = {
      enabledAtStart: enabledAtStart,
      turnedOffMidRec: turnedOffMidRec,
      turnedOnMidRec: turnedOnMidRec,
      micActive: micActive,
      maxLevel: Math.round(maxLevel * 1000) / 1000,
      silentGestureUsed: silentGestureUsed,
      code: 'off'
    };
    obj.code = deriveAudioAuditCode(obj);
    return obj;
  }

  function deriveLightAuditCode(raw) {
    if (!isPlainObject(raw) || !raw.enabledAtStart) return 'off';
    if (raw.turnedOffMidRec) return 'turned_off_mid';
    return 'on_browser_only';
  }

  function normalizeLightAudit(raw) {
    var src = isPlainObject(raw) ? raw : {};
    var enabledAtStart = Boolean(src.enabledAtStart);
    var turnedOffMidRec = enabledAtStart ? Boolean(src.turnedOffMidRec) : false;
    var turnedOnMidRec = !enabledAtStart ? Boolean(src.turnedOnMidRec) : false;
    var obj = {
      enabledAtStart: enabledAtStart,
      turnedOffMidRec: turnedOffMidRec,
      turnedOnMidRec: turnedOnMidRec,
      code: 'off'
    };
    obj.code = deriveLightAuditCode(obj);
    return obj;
  }

  function normalizeCityEstimate(raw) {
    var src = isPlainObject(raw) ? raw : {};
    var enabled = Boolean(src.enabled);
    if (!enabled) {
      return { enabled: false, status: 'off', label: null };
    }
    var status = normalizeEnum(src.status, ['requires_backend', 'resolved'], 'requires_backend');
    /* Never keep a fake/empty city label when backend resolution hasn't happened */
    var label = (status === 'resolved' && typeof src.label === 'string')
      ? sanitizeText(src.label, 48) || null
      : null;
    if (status === 'resolved' && !label) {
      status = 'requires_backend';
    }
    return { enabled: true, status: status, label: label };
  }

  function sanitizeChunks(chunks, durationSec) {
    if (!Array.isArray(chunks) || chunks.length === 0) return [];
    var dur = Math.max(0, Math.floor(isFiniteNum(durationSec) ? durationSec : 0));
    var out = [];
    var prevEnd = 0;
    for (var i = 0; i < chunks.length && out.length < MAX_CHUNKS; i++) {
      var c = chunks[i];
      if (!isPlainObject(c)) continue;
      var rawStart = isFiniteNum(c.startSec) ? Math.floor(c.startSec) : prevEnd;
      var startSec = clamp(Math.max(rawStart, prevEnd), 0, dur);
      var rawEnd = isFiniteNum(c.endSec) ? Math.floor(c.endSec) : startSec;
      var endSec = clamp(Math.max(rawEnd, startSec), startSec, dur);
      prevEnd = endSec;
      out.push({
        index: out.length + 1,
        startSec: startSec,
        endSec: endSec,
        hashHex: normalizeHex(c.hashHex, 16),
        status: normalizeEnum(c.status, ['ok', 'tampered', 'missing'], 'ok')
      });
    }
    return out;
  }

  function sanitizeTimeline(events, durationSec, mode, status, baseStatus) {
    if (!Array.isArray(events) || events.length === 0) return [];
    var dur = Math.max(0, Math.floor(isFiniteNum(durationSec) ? durationSec : 0));
    var allowSealed = status === 'live' || (status === 'decided' && baseStatus === 'live');
    var out = [];
    for (var i = 0; i < events.length && out.length < MAX_TIMELINE_EVENTS; i++) {
      var e = events[i];
      if (!isPlainObject(e)) continue;
      var type = normalizeEnum(e.type, TIMELINE_TYPES, null);
      if (!type) continue;
      if (mode === 'quick' && type === 'step') continue;
      if (!allowSealed && type === 'sealed') continue;
      var sec = clamp(isFiniteNum(e.sec) ? Math.floor(e.sec) : 0, 0, dur);
      var item = { sec: sec, type: type };
      if (typeof e.stepId === 'string' && CHECKLIST_STEP_IDS.indexOf(e.stepId) !== -1) {
        item.stepId = e.stepId;
      }
      if (typeof e.label === 'string') {
        var cleanLabel = sanitizeText(e.label, 48);
        if (cleanLabel) item.label = cleanLabel;
      }
      out.push(item);
    }
    out.sort(function (a, b) {
      if (a.sec !== b.sec) return a.sec - b.sec;
      var order = TIMELINE_TYPES;
      return order.indexOf(a.type) - order.indexOf(b.type);
    });
    return out;
  }

  function normalizeDecision(raw) {
    if (!isPlainObject(raw)) return null;
    var outcome = normalizeEnum(raw.outcome, DECISION_OUTCOMES, null);
    if (!outcome) return null;
    return {
      outcome: outcome,
      decidedAt: isFiniteNum(raw.decidedAt) ? Math.floor(raw.decidedAt) : Date.now(),
      via: 'buyer_key',
      timeSource: normalizeEnum(raw.timeSource, TIME_SOURCES, 'device_clock')
    };
  }

  function defaultSettings() {
    return {
      lang: 'hi',
      theme: 'light',
      voice: {
        permanentlyMuted: false,
        speed: 'normal',
        earphoneGuideDuringRec: false,
        audioClipEnabled: true
      },
      quality: 'balanced',
      defaultCityEnabled: false,
      defaultRetentionDays: 7
    };
  }

  function normalizeSettings(raw) {
    var d = defaultSettings();
    var src = isPlainObject(raw) ? raw : {};
    var voiceSrc = isPlainObject(src.voice) ? src.voice : {};
    return {
      lang: normalizeEnum(src.lang, LANGUAGES, d.lang),
      theme: normalizeEnum(src.theme, THEMES, d.theme),
      voice: {
        permanentlyMuted: Boolean(voiceSrc.permanentlyMuted),
        speed: normalizeEnum(voiceSrc.speed, VOICE_SPEEDS, d.voice.speed),
        earphoneGuideDuringRec: Boolean(voiceSrc.earphoneGuideDuringRec),
        audioClipEnabled: hasOwn(voiceSrc, 'audioClipEnabled') ? Boolean(voiceSrc.audioClipEnabled) : true
      },
      quality: normalizeEnum(src.quality, ['balanced', 'light'], d.quality),
      defaultCityEnabled: Boolean(src.defaultCityEnabled),
      defaultRetentionDays: normalizeRetentionDays(src.defaultRetentionDays)
    };
  }

  function normalizeBackendConfig(raw) {
    var src = isPlainObject(raw) ? raw : {};
    var url = null;
    if (typeof src.apiBaseUrl === 'string' && src.apiBaseUrl.trim()) {
      var trimmed = src.apiBaseUrl.trim().replace(/\/+$/, '');
      if (/^https:\/\/[^\s]+$/i.test(trimmed)) {
        url = trimmed;
      }
    }
    var enabled = Boolean(src.enabled && url);
    return {
      enabled: enabled,
      mode: enabled ? 'server_connected' : 'browser_only',
      apiBaseUrl: url
    };
  }

  function normalizePinLockEntry(raw) {
    var src = isPlainObject(raw) ? raw : {};
    var failedAttempts = clamp(isFiniteNum(src.failedAttempts) ? Math.floor(src.failedAttempts) : 0, 0, PIN_MAX_ATTEMPTS);
    var lockedUntil = (isFiniteNum(src.lockedUntil) && src.lockedUntil > 0) ? Math.floor(src.lockedUntil) : null;
    return { failedAttempts: failedAttempts, lockedUntil: lockedUntil };
  }

  function normalizeProof(raw) {
    if (!isPlainObject(raw) || typeof raw.id !== 'string' || !isValidToken(raw.id)) return null;
    var matchCode = normalizeMatchCode(raw.matchCode);
    if (!matchCode) return null;

    var mode = normalizeEnum(raw.mode, RECORD_MODES, 'quick');
    var maxSec = MODE_MAX_SEC[mode];
    var durationSec = clamp(isFiniteNum(raw.durationSec) ? Math.floor(raw.durationSec) : 0, 0, maxSec);
    var categoryId = normalizeEnum(raw.categoryId, CATEGORIES, 'item');
    var createdAt = isFiniteNum(raw.createdAt) ? Math.floor(raw.createdAt) : Date.now();
    var stepIds = sanitizeStepIds(raw.stepIds, mode);
    var customSteps = sanitizeCustomSteps(raw.customSteps, mode, MAX_CUSTOM_STEPS - stepIds.length);
    var decision = normalizeDecision(raw.decision);

    var rawBase = normalizeEnum(raw.baseStatus, ['live', 'incomplete', 'offline', 'changed'], null);
    var status = normalizeEnum(raw.status, STATUSES, 'incomplete');
    /* Enforce strict status integrity rules */
    if (status === 'live' && durationSec < MIN_DURATION_SEC) {
      status = 'incomplete';
    }
    if (status === 'decided' && !decision) {
      status = rawBase || 'incomplete';
    }
    var baseStatus = status === 'decided' ? (rawBase || 'live') : status;
    if (baseStatus === 'live' && durationSec < MIN_DURATION_SEC) {
      baseStatus = 'incomplete';
      if (status !== 'decided') status = 'incomplete';
    }

    var retSrc = isPlainObject(raw.retention) ? raw.retention : {};
    var days = normalizeRetentionDays(retSrc.days);
    var maxViews = normalizeMaxViews(retSrc.maxViews);
    var expiresAt = isFiniteNum(retSrc.expiresAt)
      ? Math.floor(retSrc.expiresAt)
      : createdAt + (days * 86400000);
    var viewsUsed = clamp(isFiniteNum(retSrc.viewsUsed) ? Math.floor(retSrc.viewsUsed) : 0, 0, maxViews !== null ? maxViews : 999999);
    var lockedByRequest = Boolean(retSrc.lockedByRequest);

    var thumbRes = normalizeThumbnail(raw.thumbnail);
    var videoWidth = isFiniteNum(raw.videoWidth) && raw.videoWidth > 0 ? Math.floor(raw.videoWidth) : null;
    var videoHeight = isFiniteNum(raw.videoHeight) && raw.videoHeight > 0 ? Math.floor(raw.videoHeight) : null;
    var aspectRatio = typeof raw.aspectRatio === 'string'
      ? sanitizeText(raw.aspectRatio, MAX_ASPECT_LABEL_LEN) || null
      : null;

    var codeStr = (typeof raw.verificationCode === 'string' && /^\d{4}$/.test(raw.verificationCode))
      ? raw.verificationCode
      : null;

    var mediaState = normalizeEnum(raw.mediaState, MEDIA_STATES, 'missing');
    if (status === 'incomplete' && mediaState === 'available' && durationSec === 0) {
      mediaState = 'missing';
    }

    return {
      id: raw.id,
      matchCode: matchCode,
      categoryId: categoryId,
      customTitle: sanitizeText(raw.customTitle, MAX_CUSTOM_TITLE_LEN),
      isOwnScreen: Boolean(raw.isOwnScreen),
      mode: mode,
      stepIds: stepIds,
      customSteps: customSteps,
      verificationCode: codeStr,
      durationSec: durationSec,
      createdAt: createdAt,
      timeSource: normalizeEnum(raw.timeSource, TIME_SOURCES, 'device_clock'),
      status: status,
      baseStatus: baseStatus,
      tamperReason: status === 'changed' ? sanitizeText(raw.tamperReason, MAX_FLAG_REASON_LEN) || null : null,
      interrupted: Boolean(raw.interrupted),
      cameraFacing: normalizeEnum(raw.cameraFacing, CAMERA_FACINGS, 'environment'),
      isMirrored: false, /* Saved output is never mirrored */
      videoWidth: videoWidth,
      videoHeight: videoHeight,
      aspectRatio: aspectRatio,
      mediaState: mediaState,
      mediaExpiredAt: isFiniteNum(raw.mediaExpiredAt) ? Math.floor(raw.mediaExpiredAt) : null,
      mediaExpiredReason: normalizeEnum(raw.mediaExpiredReason, ['time', 'views'], null),
      thumbnail: thumbRes.value,
      audioAudit: normalizeAudioAudit(raw.audioAudit),
      lightAudit: normalizeLightAudit(raw.lightAudit),
      voiceGuideDuringRec: Boolean(raw.voiceGuideDuringRec),
      cityEstimate: normalizeCityEstimate(raw.cityEstimate),
      chunks: sanitizeChunks(raw.chunks, durationSec),
      timeline: sanitizeTimeline(raw.timeline, durationSec, mode, status, baseStatus),
      receiptHash: normalizeHex(raw.receiptHash, 16),
      videoHash: normalizeHex(raw.videoHash, 16),
      requestId: (typeof raw.requestId === 'string' && isValidToken(raw.requestId)) ? raw.requestId : null,
      retention: {
        days: days,
        maxViews: maxViews,
        expiresAt: expiresAt,
        viewsUsed: viewsUsed,
        lockedByRequest: lockedByRequest
      },
      pin: normalizePinMeta(raw.pin),
      decision: decision
    };
  }

  function normalizeRequest(raw) {
    if (!isPlainObject(raw) || typeof raw.id !== 'string' || !isValidToken(raw.id)) return null;
    var matchCode = normalizeMatchCode(raw.matchCode);
    if (!matchCode) return null;
    if (!isValidToken(raw.buyerKey, 8, 128) || !isValidToken(raw.senderToken, 8, 128)) return null;
    var retSrc = isPlainObject(raw.retention) ? raw.retention : {};
    var sensitiveMatches = [];
    if (Array.isArray(raw.sensitiveMatches)) {
      for (var i = 0; i < raw.sensitiveMatches.length && sensitiveMatches.length < 10; i++) {
        var m = sanitizeText(raw.sensitiveMatches[i], 32);
        if (m && sensitiveMatches.indexOf(m) === -1) sensitiveMatches.push(m);
      }
    }
    var stepIds = sanitizeStepIds(raw.stepIds, 'guided');
    var customSteps = sanitizeCustomSteps(raw.customSteps, 'guided', MAX_CUSTOM_STEPS - stepIds.length);
    var status = normalizeEnum(raw.status, REQUEST_STATUSES, 'open');
    return {
      id: raw.id,
      matchCode: matchCode,
      categoryId: normalizeEnum(raw.categoryId, CATEGORIES, 'item'),
      customTitle: sanitizeText(raw.customTitle, MAX_CUSTOM_TITLE_LEN),
      isOwnScreen: Boolean(raw.isOwnScreen),
      stepIds: stepIds,
      customSteps: customSteps,
      customNote: sanitizeText(raw.customNote, MAX_CUSTOM_NOTE_LEN),
      sensitiveFlag: Boolean(raw.sensitiveFlag || sensitiveMatches.length > 0),
      sensitiveMatches: sensitiveMatches,
      retention: {
        days: normalizeRetentionDays(retSrc.days),
        maxViews: normalizeMaxViews(retSrc.maxViews)
      },
      defaultPin: normalizePinMeta(raw.defaultPin),
      buyerKey: raw.buyerKey,
      senderToken: raw.senderToken,
      createdAt: isFiniteNum(raw.createdAt) ? Math.floor(raw.createdAt) : Date.now(),
      linkedProofId: (typeof raw.linkedProofId === 'string' && isValidToken(raw.linkedProofId)) ? raw.linkedProofId : null,
      status: status,
      flaggedReason: status === 'flagged_suspicious' ? sanitizeText(raw.flaggedReason, MAX_FLAG_REASON_LEN) || null : null,
      flaggedAt: status === 'flagged_suspicious' && isFiniteNum(raw.flaggedAt) ? Math.floor(raw.flaggedAt) : null
    };
  }

  function normalizeFolder(raw, validProofIds) {
    if (!isPlainObject(raw) || typeof raw.id !== 'string' || !isValidToken(raw.id)) return null;
    var matchCode = normalizeMatchCode(raw.matchCode);
    if (!matchCode) return null;
    var proofIds = [];
    if (Array.isArray(raw.proofIds)) {
      for (var i = 0; i < raw.proofIds.length; i++) {
        var pid = raw.proofIds[i];
        if (typeof pid !== 'string' || !isValidToken(pid)) continue;
        if (validProofIds && !validProofIds.has(pid)) continue;
        if (proofIds.indexOf(pid) === -1) proofIds.push(pid);
      }
    }
    var createdAt = isFiniteNum(raw.createdAt) ? Math.floor(raw.createdAt) : Date.now();
    return {
      id: raw.id,
      matchCode: matchCode,
      name: sanitizeText(raw.name, MAX_FOLDER_NAME_LEN) || 'Case',
      createdAt: createdAt,
      updatedAt: isFiniteNum(raw.updatedAt) ? Math.floor(raw.updatedAt) : createdAt,
      proofIds: proofIds,
      pin: normalizePinMeta(raw.pin)
    };
  }

  function createEmptyState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      settings: defaultSettings(),
      backend: clone(BACKEND_DEFAULT),
      proofs: [],
      requests: [],
      folders: [],
      pinLocks: {}
    };
  }

  function migrateState(raw) {
    /* Future schema upgrades plug in here without wiping user records */
    if (!isPlainObject(raw)) return createEmptyState();
    return raw;
  }

  function normalizeState(raw) {
    var migrated = migrateState(raw);
    var out = createEmptyState();
    out.settings = normalizeSettings(migrated.settings);
    out.backend = normalizeBackendConfig(migrated.backend);

    var seenProofIds = new Set();
    if (Array.isArray(migrated.proofs)) {
      for (var i = 0; i < migrated.proofs.length; i++) {
        var p = normalizeProof(migrated.proofs[i]);
        if (p && !seenProofIds.has(p.id)) {
          seenProofIds.add(p.id);
          out.proofs.push(p);
        }
      }
    }

    var seenReqIds = new Set();
    if (Array.isArray(migrated.requests)) {
      for (var j = 0; j < migrated.requests.length; j++) {
        var r = normalizeRequest(migrated.requests[j]);
        if (r && !seenReqIds.has(r.id)) {
          if (r.linkedProofId && !seenProofIds.has(r.linkedProofId)) {
            r.linkedProofId = null;
          }
          seenReqIds.add(r.id);
          out.requests.push(r);
        }
      }
    }

    var seenFolderIds = new Set();
    if (Array.isArray(migrated.folders)) {
      for (var k = 0; k < migrated.folders.length; k++) {
        var f = normalizeFolder(migrated.folders[k], seenProofIds);
        if (f && !seenFolderIds.has(f.id)) {
          seenFolderIds.add(f.id);
          out.folders.push(f);
        }
      }
    }

    if (isPlainObject(migrated.pinLocks)) {
      var lockKeys = Object.keys(migrated.pinLocks);
      for (var m = 0; m < lockKeys.length; m++) {
        var lk = lockKeys[m];
        if (!/^(proof|folder):[A-Za-z0-9_-]+$/.test(lk)) continue;
        var entry = normalizePinLockEntry(migrated.pinLocks[lk]);
        if (entry.failedAttempts > 0 || entry.lockedUntil !== null) {
          out.pinLocks[lk] = entry;
        }
      }
    }

    return out;
  }

  /* =========================================================================
   * 6. SAFE LOCALSTORAGE ADAPTER (WITH QUOTA & MEMORY FALLBACK)
   * ========================================================================= */

  function detectLocalStorage() {
    try {
      if (!root || !root.localStorage) return false;
      var testKey = '__liveseal_ls_probe__';
      root.localStorage.setItem(testKey, '1');
      root.localStorage.removeItem(testKey);
      return true;
    } catch (_err) {
      return false;
    }
  }

  function isQuotaError(err) {
    if (!err) return false;
    var name = err.name || '';
    var code = err.code;
    return name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      code === 22 ||
      code === 1014;
  }

  function rawGet(key) {
    if (_storageMode === 'localStorage') {
      try {
        return root.localStorage.getItem(key);
      } catch (_err) {
        return hasOwn(_memoryStore, key) ? _memoryStore[key] : null;
      }
    }
    return hasOwn(_memoryStore, key) ? _memoryStore[key] : null;
  }

  function rawSet(key, value) {
    if (_storageMode === 'localStorage') {
      try {
        root.localStorage.setItem(key, value);
        return { ok: true };
      } catch (err) {
        var code = isQuotaError(err) ? 'quota_exceeded' : 'storage_write_failed';
        emit('storage:error', { key: key, error: code });
        return { ok: false, error: code };
      }
    }
    _memoryStore[key] = value;
    return { ok: true, memoryOnly: true };
  }

  function rawRemove(key) {
    if (_storageMode === 'localStorage') {
      try {
        root.localStorage.removeItem(key);
      } catch (_err) {
        /* ignore */
      }
    }
    delete _memoryStore[key];
  }

  function utf16Bytes(str) {
    return typeof str === 'string' ? str.length * 2 : 0;
  }

  function getStorageHealth() {
    var sStr = rawGet(STORAGE_KEY) || '';
    var dStr = rawGet(DRAFT_KEY) || '';
    var uStr = rawGet(UI_CTX_KEY) || '';
    var totalAppBytes = utf16Bytes(sStr) + utf16Bytes(dStr) + utf16Bytes(uStr);
    var totalAllBytes = totalAppBytes;

    if (_storageMode === 'localStorage') {
      try {
        var sum = 0;
        for (var i = 0; i < root.localStorage.length; i++) {
          var k = root.localStorage.key(i);
          if (k === null) continue;
          var v = root.localStorage.getItem(k);
          sum += utf16Bytes(k) + utf16Bytes(v);
        }
        totalAllBytes = sum;
      } catch (_err) {
        /* keep app byte estimate */
      }
    }

    var ratio = totalAllBytes / APPROX_QUOTA_BYTES;
    var status = 'ok';
    if (_storageMode !== 'localStorage') {
      status = 'unavailable';
    } else if (ratio >= STORAGE_FULL_RATIO) {
      status = 'full';
    } else if (ratio >= STORAGE_WARN_RATIO) {
      status = 'warning';
    }

    return {
      available: _storageMode === 'localStorage',
      mode: _storageMode,
      appBytes: totalAppBytes,
      usedBytes: totalAllBytes,
      quotaApproxBytes: APPROX_QUOTA_BYTES,
      percentUsed: Math.min(100, Math.round(ratio * 100)),
      nearLimit: status === 'warning' || status === 'full',
      status: status,
      keys: {
        state: utf16Bytes(sStr),
        draft: utf16Bytes(dStr),
        uiCtx: utf16Bytes(uStr)
      }
    };
  }

  function persistState() {
    var serialized;
    try {
      serialized = JSON.stringify(_state);
    } catch (_err) {
      emit('storage:error', { key: STORAGE_KEY, error: 'serialize_failed' });
      return { ok: false, error: 'serialize_failed' };
    }
    return rawSet(STORAGE_KEY, serialized);
  }

  /* Atomically commit mutated candidate state; rolls back cleanly on quota error! */
  function commitState(nextState, eventList) {
    var prevState = _state;
    _state = nextState;
    var writeRes = persistState();
    if (!writeRes.ok) {
      _state = prevState;
      return writeRes;
    }
    if (Array.isArray(eventList)) {
      for (var i = 0; i < eventList.length; i++) {
        emit(eventList[i].name, eventList[i].payload);
      }
    }
    emit('state:change', { version: _state.schemaVersion });
    return { ok: true, memoryOnly: Boolean(writeRes.memoryOnly) };
  }

  function loadPersistedState() {
    var raw = rawGet(STORAGE_KEY);
    if (!raw) return createEmptyState();
    try {
      return normalizeState(JSON.parse(raw));
    } catch (_err) {
      emit('storage:error', { key: STORAGE_KEY, error: 'corrupted_state_recovered' });
      return createEmptyState();
    }
  }

  /* =========================================================================
   * 7. INDEXEDDB MEDIA BLOB STORE (WITH IN-MEMORY MAP FALLBACK)
   * ========================================================================= */

  function hasIndexedDB() {
    return Boolean(root && root.indexedDB && typeof root.indexedDB.open === 'function');
  }

  function openMediaDB() {
    if (!hasIndexedDB()) return Promise.resolve(null);
    if (_idbPromise) return _idbPromise;

    _idbPromise = new Promise(function (resolve) {
      var settled = false;
      function done(db) {
        if (!settled) {
          settled = true;
          resolve(db);
        }
      }
      try {
        var req = root.indexedDB.open(MEDIA_DB_NAME, 1);
        req.onupgradeneeded = function (evt) {
          var db = evt.target.result;
          if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
            db.createObjectStore(MEDIA_STORE_NAME);
          }
        };
        req.onsuccess = function (evt) {
          var db = evt.target.result;
          db.onversionchange = function () {
            try { db.close(); } catch (_e) {}
            _idbPromise = null;
          };
          done(db);
        };
        req.onerror = function () {
          _idbPromise = null;
          done(null);
        };
        req.onblocked = function () {
          done(null);
        };
      } catch (_err) {
        _idbPromise = null;
        done(null);
      }
    });

    return _idbPromise;
  }

  function saveMediaBlob(proofId, blob) {
    if (!isValidToken(proofId) || !blob) {
      return Promise.resolve({ ok: false, error: 'invalid_media_input' });
    }
    return openMediaDB().then(function (db) {
      if (!db) {
        _memoryMedia.set(proofId, blob);
        return { ok: true, storage: 'memory_only' };
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
          var store = tx.objectStore(MEDIA_STORE_NAME);
          store.put(blob, proofId);
          tx.oncomplete = function () {
            resolve({ ok: true, storage: 'indexeddb' });
          };
          tx.onerror = function () {
            var code = isQuotaError(tx.error) ? 'quota_exceeded' : 'media_write_failed';
            emit('storage:error', { key: MEDIA_DB_NAME, error: code });
            resolve({ ok: false, error: code });
          };
          tx.onabort = function () {
            var code = isQuotaError(tx.error) ? 'quota_exceeded' : 'media_write_aborted';
            resolve({ ok: false, error: code });
          };
        } catch (err) {
          var code = isQuotaError(err) ? 'quota_exceeded' : 'media_write_failed';
          resolve({ ok: false, error: code });
        }
      });
    });
  }

  function getMediaBlob(proofId) {
    if (!isValidToken(proofId)) {
      return Promise.resolve({ ok: false, blob: null, error: 'invalid_id' });
    }
    return openMediaDB().then(function (db) {
      if (!db) {
        var memBlob = _memoryMedia.get(proofId) || null;
        return { ok: Boolean(memBlob), blob: memBlob, storage: 'memory_only' };
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
          var req = tx.objectStore(MEDIA_STORE_NAME).get(proofId);
          req.onsuccess = function () {
            var found = req.result || _memoryMedia.get(proofId) || null;
            resolve({ ok: Boolean(found), blob: found, storage: 'indexeddb' });
          };
          req.onerror = function () {
            resolve({ ok: false, blob: null, error: 'media_read_failed' });
          };
        } catch (_err) {
          resolve({ ok: false, blob: null, error: 'media_read_failed' });
        }
      });
    });
  }

  function deleteMediaBlob(proofId) {
    _memoryMedia.delete(proofId);
    if (!isValidToken(proofId)) return Promise.resolve({ ok: false, error: 'invalid_id' });
    return openMediaDB().then(function (db) {
      if (!db) return { ok: true, storage: 'memory_only' };
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
          tx.objectStore(MEDIA_STORE_NAME).delete(proofId);
          tx.oncomplete = function () { resolve({ ok: true, storage: 'indexeddb' }); };
          tx.onerror = function () { resolve({ ok: false, error: 'media_delete_failed' }); };
        } catch (_err) {
          resolve({ ok: false, error: 'media_delete_failed' });
        }
      });
    });
  }

  function clearAllMediaBlobs() {
    _memoryMedia.clear();
    return openMediaDB().then(function (db) {
      if (!db) return { ok: true, storage: 'memory_only' };
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
          tx.objectStore(MEDIA_STORE_NAME).clear();
          tx.oncomplete = function () { resolve({ ok: true, storage: 'indexeddb' }); };
          tx.onerror = function () { resolve({ ok: false, error: 'media_clear_failed' }); };
        } catch (_err) {
          resolve({ ok: false, error: 'media_clear_failed' });
        }
      });
    });
  }

  function hasMediaStore() {
    return hasIndexedDB();
  }

  /* =========================================================================
   * 8. CONNECTIVITY & CROSS-TAB LISTENERS
   * ========================================================================= */

  function readBrowserOnline() {
    if (root && root.navigator && typeof root.navigator.onLine === 'boolean') {
      return root.navigator.onLine;
    }
    return true;
  }

  function isOnline() {
    return _onlineStatus;
  }

  function attachWindowListeners() {
    if (!root || typeof root.addEventListener !== 'function') return;

    if (!_onlineListenersAttached) {
      _onlineListenersAttached = true;
      var handleConn = function () {
        var next = readBrowserOnline();
        if (next !== _onlineStatus) {
          _onlineStatus = next;
          emit('connectivity:change', { online: _onlineStatus });
        }
      };
      root.addEventListener('online', handleConn);
      root.addEventListener('offline', handleConn);
    }

    if (!_storageListenerAttached) {
      _storageListenerAttached = true;
      root.addEventListener('storage', function (evt) {
        if (!evt || evt.key !== STORAGE_KEY) return;
        _state = loadPersistedState();
        /* Drop session unlocks for items that no longer exist or had PIN removed */
        _sessionUnlockedProofs.forEach(function (pid) {
          var pi = findProofIdx(pid);
          if (pi === -1 || !_state.proofs[pi].pin || !_state.proofs[pi].pin.enabled) {
            _sessionUnlockedProofs.delete(pid);
          }
        });
        _sessionUnlockedFolders.forEach(function (fid) {
          var fi = findFolderIdx(fid);
          if (fi === -1 || !_state.folders[fi].pin || !_state.folders[fi].pin.enabled) {
            _sessionUnlockedFolders.delete(fid);
          }
        });
        emit('state:change', { source: 'cross_tab', version: _state.schemaVersion });
      });
    }
  }

  function ensureInitialized() {
    if (!_initialized) {
      init();
    }
  }

  function init() {
    if (_initialized) {
      return {
        ok: true,
        alreadyInitialized: true,
        storageMode: _storageMode,
        online: _onlineStatus
      };
    }
    _storageMode = detectLocalStorage() ? 'localStorage' : 'memory_only';
    _onlineStatus = readBrowserOnline();
    _state = loadPersistedState();
    _initialized = true;
    attachWindowListeners();
    if (_storageMode === 'localStorage') {
      persistState(); /* Ensure migrated clean structure exists */
    }
    return {
      ok: true,
      alreadyInitialized: false,
      storageMode: _storageMode,
      online: _onlineStatus,
      storageHealth: getStorageHealth()
    };
  }

  /* =========================================================================
   * 9. INTERNAL FINDERS & PIN SECURITY (TWO-LAYER, 5-TRY / 15-MIN LOCKOUT)
   * ========================================================================= */

  function findProofIdx(id) {
    for (var i = 0; i < _state.proofs.length; i++) {
      if (_state.proofs[i].id === id) return i;
    }
    return -1;
  }

  function findProofIndex(id) {
    return findProofIdx(id) !== -1;
  }

  function findRequestIdx(id) {
    for (var i = 0; i < _state.requests.length; i++) {
      if (_state.requests[i].id === id) return i;
    }
    return -1;
  }

  function findFolderIdx(id) {
    for (var i = 0; i < _state.folders.length; i++) {
      if (_state.folders[i].id === id) return i;
    }
    return -1;
  }


  function getTargetKey(type, id) {
    if (type !== 'proof' && type !== 'folder') return null;
    if (!isValidToken(id)) return null;
    return type + ':' + id;
  }

  function getPinLockStatus(type, id, nowMs) {
    ensureInitialized();
    var key = getTargetKey(type, id);
    if (!key) return { valid: false, locked: false, failedAttempts: 0, remainingAttempts: PIN_MAX_ATTEMPTS, lockedUntil: null, remainingMs: 0 };
    var now = isFiniteNum(nowMs) ? nowMs : Date.now();
    var entry = hasOwn(_state.pinLocks, key) ? _state.pinLocks[key] : { failedAttempts: 0, lockedUntil: null };
    var isLocked = entry.lockedUntil !== null && now < entry.lockedUntil;
    /* Auto-clear expired lockout */
    if (entry.lockedUntil !== null && now >= entry.lockedUntil) {
      var nextState = clone(_state);
      delete nextState.pinLocks[key];
      commitState(nextState, [{ name: 'pin:lock_change', payload: { type: type, id: id, locked: false } }]);
      return { valid: true, locked: false, failedAttempts: 0, remainingAttempts: PIN_MAX_ATTEMPTS, lockedUntil: null, remainingMs: 0 };
    }
    return {
      valid: true,
      locked: isLocked,
      failedAttempts: entry.failedAttempts,
      remainingAttempts: Math.max(0, PIN_MAX_ATTEMPTS - entry.failedAttempts),
      lockedUntil: isLocked ? entry.lockedUntil : null,
      remainingMs: isLocked ? Math.max(0, entry.lockedUntil - now) : 0
    };
  }

  function registerPinFailure(type, id, nowMs) {
    ensureInitialized();
    var key = getTargetKey(type, id);
    if (!key) return { ok: false, error: 'invalid_target' };
    var now = isFiniteNum(nowMs) ? nowMs : Date.now();
    var curStatus = getPinLockStatus(type, id, now);
    if (curStatus.locked) {
      return {
        ok: true,
        locked: true,
        failedAttempts: curStatus.failedAttempts,
        remainingAttempts: 0,
        lockedUntil: curStatus.lockedUntil,
        remainingMs: curStatus.remainingMs
      };
    }
    var nextAttempts = Math.min(PIN_MAX_ATTEMPTS, curStatus.failedAttempts + 1);
    var lockedUntil = nextAttempts >= PIN_MAX_ATTEMPTS ? now + PIN_LOCKOUT_MS : null;
    var nextState = clone(_state);
    nextState.pinLocks[key] = { failedAttempts: nextAttempts, lockedUntil: lockedUntil };
    var res = commitState(nextState, [
      { name: 'pin:lock_change', payload: { type: type, id: id, locked: Boolean(lockedUntil), failedAttempts: nextAttempts } }
    ]);
    if (!res.ok) return res;
    return {
      ok: true,
      locked: Boolean(lockedUntil),
      failedAttempts: nextAttempts,
      remainingAttempts: Math.max(0, PIN_MAX_ATTEMPTS - nextAttempts),
      lockedUntil: lockedUntil,
      remainingMs: lockedUntil ? PIN_LOCKOUT_MS : 0
    };
  }

  function resetPinLock(type, id) {
    ensureInitialized();
    var key = getTargetKey(type, id);
    if (!key) return { ok: false, error: 'invalid_target' };
    if (!hasOwn(_state.pinLocks, key)) return { ok: true };
    var nextState = clone(_state);
    delete nextState.pinLocks[key];
    return commitState(nextState, [
      { name: 'pin:lock_change', payload: { type: type, id: id, locked: false, failedAttempts: 0 } }
    ]);
  }

  /* Two-layer rule: unlocking 'folder' NEVER unlocks individual 'proof' records inside it */
  function unlockInSession(type, id) {
    if (!isValidToken(id)) return false;
    if (type === 'proof') {
      _sessionUnlockedProofs.add(id);
      emit('pin:lock_change', { type: 'proof', id: id, sessionUnlocked: true });
      return true;
    }
    if (type === 'folder') {
      _sessionUnlockedFolders.add(id);
      emit('pin:lock_change', { type: 'folder', id: id, sessionUnlocked: true });
      return true;
    }
    return false;
  }

  function lockInSession(type, id) {
    if (type === 'proof') {
      _sessionUnlockedProofs.delete(id);
      emit('pin:lock_change', { type: 'proof', id: id, sessionUnlocked: false });
      return true;
    }
    if (type === 'folder') {
      _sessionUnlockedFolders.delete(id);
      emit('pin:lock_change', { type: 'folder', id: id, sessionUnlocked: false });
      return true;
    }
    return false;
  }

  function isUnlockedInSession(type, id) {
    if (type === 'proof') return _sessionUnlockedProofs.has(id);
    if (type === 'folder') return _sessionUnlockedFolders.has(id);
    return false;
  }

  function clearSessionUnlocks() {
    _sessionUnlockedProofs.clear();
    _sessionUnlockedFolders.clear();
    emit('pin:lock_change', { clearedAll: true });
  }

  /* =========================================================================
   * 10. SETTINGS & VOICE SESSION HELPERS
   * ========================================================================= */

  function getSettings() {
    ensureInitialized();
    return clone(_state.settings);
  }

  function updateSettings(patch) {
    ensureInitialized();
    if (!isPlainObject(patch)) return { ok: false, error: 'invalid_patch' };
    var prev = _state.settings;
    var merged = clone(prev);
    if (hasOwn(patch, 'lang')) merged.lang = patch.lang;
    if (hasOwn(patch, 'theme')) merged.theme = patch.theme;
    if (hasOwn(patch, 'quality')) merged.quality = patch.quality;
    if (hasOwn(patch, 'defaultCityEnabled')) merged.defaultCityEnabled = patch.defaultCityEnabled;
    if (hasOwn(patch, 'defaultRetentionDays')) merged.defaultRetentionDays = patch.defaultRetentionDays;
    if (isPlainObject(patch.voice)) {
      if (hasOwn(patch.voice, 'permanentlyMuted')) merged.voice.permanentlyMuted = patch.voice.permanentlyMuted;
      if (hasOwn(patch.voice, 'speed')) merged.voice.speed = patch.voice.speed;
      if (hasOwn(patch.voice, 'earphoneGuideDuringRec')) merged.voice.earphoneGuideDuringRec = patch.voice.earphoneGuideDuringRec;
      if (hasOwn(patch.voice, 'audioClipEnabled')) merged.voice.audioClipEnabled = patch.voice.audioClipEnabled;
    }
    var normalized = normalizeSettings(merged);
    var nextState = clone(_state);
    nextState.settings = normalized;

    var events = [];
    if (normalized.lang !== prev.lang) {
      events.push({ name: 'lang:change', payload: { lang: normalized.lang, previous: prev.lang } });
    }
    if (normalized.theme !== prev.theme) {
      events.push({ name: 'theme:change', payload: { theme: normalized.theme, previous: prev.theme } });
    }
    if (JSON.stringify(normalized) !== JSON.stringify(prev)) {
      events.push({ name: 'settings:change', payload: clone(normalized) });
    }
    if (events.length === 0) return { ok: true, settings: clone(normalized), changed: false };
    var res = commitState(nextState, events);
    if (!res.ok) return res;
    return { ok: true, settings: clone(normalized), changed: true };
  }

  function setLanguage(lang) {
    if (LANGUAGES.indexOf(lang) === -1) return { ok: false, error: 'invalid_language' };
    return updateSettings({ lang: lang });
  }

  function setTheme(theme) {
    if (THEMES.indexOf(theme) === -1) return { ok: false, error: 'invalid_theme' };
    return updateSettings({ theme: theme });
  }

  function setVoiceSettings(voicePatch) {
    if (!isPlainObject(voicePatch)) return { ok: false, error: 'invalid_voice_patch' };
    return updateSettings({ voice: voicePatch });
  }

  function incrementVoiceMuteCount() {
    _sessionVoiceMuteCount += 1;
    return _sessionVoiceMuteCount;
  }

  function getVoiceMuteCount() {
    return _sessionVoiceMuteCount;
  }

  function resetVoiceMuteCount() {
    _sessionVoiceMuteCount = 0;
  }

  /* =========================================================================
   * 11. PROOFS MODULE (SINGLE-SOURCE STATUS, RETENTION, DECISIONS, PRIVACY)
   * ========================================================================= */

  function getRetentionInfo(proofOrId, nowMs) {
    ensureInitialized();
    var p = typeof proofOrId === 'string' ? _state.proofs[findProofIdx(proofOrId)] : proofOrId;
    if (!p || !isPlainObject(p.retention)) {
      return {
        valid: false,
        expired: false,
        reason: 'none',
        days: 7,
        daysRemaining: 0,
        maxViews: null,
        viewsUsed: 0,
        viewsRemaining: null,
        hasDualRule: false,
        expiresAt: null,
        lockedByRequest: false
      };
    }
    var now = isFiniteNum(nowMs) ? nowMs : Date.now();
    var ret = p.retention;
    var timeExpired = now >= ret.expiresAt;
    var viewsExpired = ret.maxViews !== null && ret.viewsUsed >= ret.maxViews;
    var expired = timeExpired || viewsExpired || p.mediaState === 'expired';
    var reason = 'none';
    if (timeExpired) reason = 'time';
    else if (viewsExpired) reason = 'views';
    else if (p.mediaState === 'expired' && p.mediaExpiredReason) reason = p.mediaExpiredReason;
    return {
      valid: true,
      expired: expired,
      reason: reason,
      days: ret.days,
      daysRemaining: Math.max(0, Math.ceil((ret.expiresAt - now) / 86400000)),
      maxViews: ret.maxViews,
      viewsUsed: ret.viewsUsed,
      viewsRemaining: ret.maxViews !== null ? Math.max(0, ret.maxViews - ret.viewsUsed) : null,
      hasDualRule: ret.maxViews !== null,
      expiresAt: ret.expiresAt,
      lockedByRequest: Boolean(ret.lockedByRequest)
    };
  }

  function isProofLockedForViewer(proof) {
    return Boolean(proof && proof.pin && proof.pin.enabled && !isUnlockedInSession('proof', proof.id));
  }

  function getProofSafeSummary(proofOrId, nowMs) {
    ensureInitialized();
    var p = typeof proofOrId === 'string' ? _state.proofs[findProofIdx(proofOrId)] : proofOrId;
    if (!p) return null;
    if (isProofLockedForViewer(p)) {
      /* Privacy invariant: never leak title, category, thumbnail, length, or timestamps when PIN-locked */
      return {
        id: p.id,
        matchCode: p.matchCode,
        locked: true,
        pinEnabled: true,
        status: null,
        badgeColor: null,
        categoryId: null,
        customTitle: null,
        thumbnail: null,
        durationSec: null,
        createdAt: null,
        mediaState: 'locked',
        canCompare: false
      };
    }
    var retInfo = getRetentionInfo(p, nowMs);
    var hasThumb = Boolean(p.thumbnail);
    var canCompare = hasThumb && !retInfo.expired && p.mediaState !== 'expired';
    return {
      id: p.id,
      matchCode: p.matchCode,
      locked: false,
      pinEnabled: Boolean(p.pin && p.pin.enabled),
      status: p.status,
      baseStatus: p.baseStatus,
      badgeColor: STATUS_BADGE_MAP[p.status] || 'amber',
      categoryId: p.categoryId,
      customTitle: p.customTitle,
      isOwnScreen: p.isOwnScreen,
      mode: p.mode,
      durationSec: p.durationSec,
      createdAt: p.createdAt,
      timeSource: p.timeSource,
      cameraFacing: p.cameraFacing,
      aspectRatio: p.aspectRatio,
      videoWidth: p.videoWidth,
      videoHeight: p.videoHeight,
      thumbnail: p.thumbnail,
      mediaState: retInfo.expired ? 'expired' : p.mediaState,
      retention: retInfo,
      decision: p.decision ? clone(p.decision) : null,
      audioAuditCode: p.audioAudit.code,
      lightAuditCode: p.lightAudit.code,
      voiceGuideDuringRec: p.voiceGuideDuringRec,
      requestId: p.requestId,
      canCompare: canCompare
    };
  }

  function createProof(input) {
    ensureInitialized();
    if (!isPlainObject(input)) return { ok: false, error: 'invalid_proof_input' };

    var now = isFiniteNum(input.createdAt) ? Math.floor(input.createdAt) : Date.now();
    var mode = normalizeEnum(input.mode, RECORD_MODES, 'quick');
    var maxSec = MODE_MAX_SEC[mode];
    var durationSec = clamp(isFiniteNum(input.durationSec) ? Math.floor(input.durationSec) : 0, 0, maxSec);

    /* Linked request inheritance (retention locked, optional incoming default PIN) */
    var reqIdx = (typeof input.requestId === 'string' && isValidToken(input.requestId))
      ? findRequestIdx(input.requestId)
      : -1;
    var linkedReq = reqIdx !== -1 ? _state.requests[reqIdx] : null;
    if (linkedReq && linkedReq.status === 'flagged_suspicious') {
      return { ok: false, error: 'request_flagged_suspicious' };
    }
    if (linkedReq && linkedReq.status === 'cancelled') {
      return { ok: false, error: 'request_cancelled' };
    }

    var categoryId = normalizeEnum(
      input.categoryId || (linkedReq ? linkedReq.categoryId : null),
      CATEGORIES,
      'item'
    );
    var customTitle = sanitizeText(
      hasOwn(input, 'customTitle') ? input.customTitle : (linkedReq ? linkedReq.customTitle : ''),
      MAX_CUSTOM_TITLE_LEN
    );
    var isOwnScreen = hasOwn(input, 'isOwnScreen')
      ? Boolean(input.isOwnScreen)
      : Boolean(linkedReq ? linkedReq.isOwnScreen : false);

    /* Strict status derivation priority (impossible to fake green 'live') */
    var onlineAtCapture = hasOwn(input, 'isOnline') ? Boolean(input.isOnline) : isOnline();
    var status;
    if (input.tampered === true || input.status === 'changed') {
      status = 'changed';
    } else if (input.interrupted === true || durationSec < MIN_DURATION_SEC || input.status === 'incomplete') {
      status = 'incomplete';
    } else if (!onlineAtCapture || input.recordedOffline === true || input.status === 'offline') {
      status = 'offline';
    } else {
      status = 'live';
    }

    var stepIds = sanitizeStepIds(
      hasOwn(input, 'stepIds') ? input.stepIds : (linkedReq ? linkedReq.stepIds : []),
      mode
    );
    var customSteps = sanitizeCustomSteps(
      hasOwn(input, 'customSteps') ? input.customSteps : (linkedReq ? linkedReq.customSteps : []),
      mode,
      MAX_CUSTOM_STEPS - stepIds.length
    );

    var retentionDays = linkedReq
      ? linkedReq.retention.days
      : normalizeRetentionDays(input.retentionDays || _state.settings.defaultRetentionDays);
    var maxViews = linkedReq
      ? linkedReq.retention.maxViews
      : normalizeMaxViews(input.maxViews);

    var thumbCheck = normalizeThumbnail(input.thumbnail);
    var pinMeta = linkedReq && linkedReq.defaultPin && linkedReq.defaultPin.enabled
      ? clone(linkedReq.defaultPin)
      : normalizePinMeta(input.pin);

    var id = generateId('pf');
    var matchCode = generateMatchCode(collectExistingMatchCodes(_state));
    var verificationCode = (typeof input.verificationCode === 'string' && /^\d{4}$/.test(input.verificationCode))
      ? input.verificationCode
      : null;

    var rawCandidate = {
      id: id,
      matchCode: matchCode,
      categoryId: categoryId,
      customTitle: customTitle,
      isOwnScreen: isOwnScreen,
      mode: mode,
      stepIds: stepIds,
      customSteps: customSteps,
      verificationCode: verificationCode,
      durationSec: durationSec,
      createdAt: now,
      timeSource: normalizeEnum(input.timeSource, TIME_SOURCES, 'device_clock'),
      status: status,
      baseStatus: status,
      tamperReason: status === 'changed' ? (input.tamperReason || 'integrity_mismatch') : null,
      interrupted: Boolean(input.interrupted),
      cameraFacing: normalizeEnum(input.cameraFacing, CAMERA_FACINGS, 'environment'),
      isMirrored: false,
      videoWidth: input.videoWidth,
      videoHeight: input.videoHeight,
      aspectRatio: input.aspectRatio,
      mediaState: input.mediaState || (input.hasBlob ? 'available' : 'missing'),
      thumbnail: thumbCheck.value,
      audioAudit: input.audioAudit,
      lightAudit: input.lightAudit,
      voiceGuideDuringRec: Boolean(input.voiceGuideDuringRec),
      cityEstimate: input.cityEstimate,
      chunks: input.chunks,
      timeline: input.timeline,
      receiptHash: input.receiptHash,
      videoHash: input.videoHash,
      requestId: linkedReq ? linkedReq.id : null,
      retention: {
        days: retentionDays,
        maxViews: maxViews,
        expiresAt: now + (retentionDays * 86400000),
        viewsUsed: 0,
        lockedByRequest: Boolean(linkedReq)
      },
      pin: pinMeta,
      decision: null
    };

    var proof = normalizeProof(rawCandidate);
    if (!proof) return { ok: false, error: 'proof_normalization_failed' };

    var nextState = clone(_state);
    nextState.proofs.unshift(proof);
    var events = [{ name: 'proof:change', payload: { action: 'create', id: proof.id, status: proof.status } }];

    if (linkedReq) {
      var nReqIdx = -1;
      for (var i = 0; i < nextState.requests.length; i++) {
        if (nextState.requests[i].id === linkedReq.id) { nReqIdx = i; break; }
      }
      if (nReqIdx !== -1) {
        nextState.requests[nReqIdx].linkedProofId = proof.id;
        /* Only mark fulfilled once a valid live proof is sealed; incomplete/offline allows retry */
        if (proof.status === 'live') {
          nextState.requests[nReqIdx].status = 'fulfilled';
        }
        events.push({ name: 'request:change', payload: { action: 'link_proof', id: linkedReq.id, proofId: proof.id } });
      }
    }

    var res = commitState(nextState, events);
    if (!res.ok) return res;

    var out = { ok: true, proof: clone(proof) };
    if (!thumbCheck.ok) {
      out.warning = thumbCheck.error;
    }
    return out;
  }

  function getProof(id) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return null;
    return clone(_state.proofs[idx]);
  }

  function getProofByMatchCode(code) {
    ensureInitialized();
    var norm = normalizeMatchCode(code);
    if (!norm) return null;
    for (var i = 0; i < _state.proofs.length; i++) {
      if (_state.proofs[i].matchCode === norm) return clone(_state.proofs[i]);
    }
    return null;
  }

  function listProofs(filter) {
    ensureInitialized();
    var f = isPlainObject(filter) ? filter : {};
    var out = [];
    for (var i = 0; i < _state.proofs.length; i++) {
      var p = _state.proofs[i];
      if (f.status && p.status !== f.status) continue;
      if (f.categoryId && p.categoryId !== f.categoryId) continue;
      if (f.requestId && p.requestId !== f.requestId) continue;
      out.push(clone(p));
    }
    return out;
  }

  function listComparableProofs(nowMs) {
    ensureInitialized();
    var out = [];
    for (var i = 0; i < _state.proofs.length; i++) {
      var summary = getProofSafeSummary(_state.proofs[i], nowMs);
      if (summary && summary.canCompare) out.push(summary);
    }
    return out;
  }

  /* Only editable metadata BEFORE/outside locked evidence (never alters status, chunks, time, or decision!) */
  function updateProofMeta(id, patch) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return { ok: false, error: 'proof_not_found' };
    if (!isPlainObject(patch)) return { ok: false, error: 'invalid_patch' };

    var nextState = clone(_state);
    var p = nextState.proofs[idx];
    if (hasOwn(patch, 'customTitle')) {
      p.customTitle = sanitizeText(patch.customTitle, MAX_CUSTOM_TITLE_LEN);
    }
    if (hasOwn(patch, 'videoHash')) {
      if (p.videoHash) return { ok: false, error: 'hash_already_sealed' };
      var vh = normalizeHex(patch.videoHash, 16);
      if (!vh) return { ok: false, error: 'invalid_hash' };
      p.videoHash = vh;
    }
    if (hasOwn(patch, 'receiptHash')) {
      if (p.receiptHash) return { ok: false, error: 'hash_already_sealed' };
      var rh = normalizeHex(patch.receiptHash, 16);
      if (!rh) return { ok: false, error: 'invalid_hash' };
      p.receiptHash = rh;
    }
    if (hasOwn(patch, 'mediaState')) {
      p.mediaState = normalizeEnum(patch.mediaState, MEDIA_STATES, p.mediaState);
    }
    var warning = null;
    if (hasOwn(patch, 'thumbnail')) {
      var tc = normalizeThumbnail(patch.thumbnail);
      if (tc.ok) {
        p.thumbnail = tc.value;
      } else {
        warning = tc.error;
      }
    }

    var res = commitState(nextState, [{ name: 'proof:change', payload: { action: 'update_meta', id: id } }]);
    if (!res.ok) return res;
    var out = { ok: true, proof: clone(p) };
    if (warning) out.warning = warning;
    return out;
  }

  /* Strict status lock: 'decided' cannot revert, 'changed' cannot turn back into 'live' */
  function setProofStatus(id, newStatus, meta) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return { ok: false, error: 'proof_not_found' };
    if (STATUSES.indexOf(newStatus) === -1) return { ok: false, error: 'invalid_status' };

    var cur = _state.proofs[idx];
    if (cur.status === 'decided') {
      return { ok: false, error: 'decision_locked' };
    }
    if (cur.status === 'changed' && newStatus === 'live') {
      return { ok: false, error: 'tampered_cannot_revert_to_live' };
    }
    if ((cur.status === 'offline' || cur.status === 'incomplete') && newStatus === 'live') {
      return { ok: false, error: 'non_live_cannot_promote_to_live' };
    }
    if (newStatus === 'live' && cur.durationSec < MIN_DURATION_SEC) {
      return { ok: false, error: 'duration_too_short_for_live' };
    }
    if (newStatus === 'decided') {
      return { ok: false, error: 'use_record_decision' };
    }

    var nextState = clone(_state);
    var p = nextState.proofs[idx];
    p.status = newStatus;
    p.baseStatus = newStatus;
    if (newStatus === 'changed') {
      p.tamperReason = isPlainObject(meta) ? (sanitizeText(meta.reason, MAX_FLAG_REASON_LEN) || 'integrity_mismatch') : 'integrity_mismatch';
      /* Strip 'sealed' dot from tampered proof timeline */
      p.timeline = sanitizeTimeline(p.timeline, p.durationSec, p.mode, p.status, p.baseStatus);
    }
    var res = commitState(nextState, [{ name: 'proof:change', payload: { action: 'status', id: id, status: newStatus } }]);
    if (!res.ok) return res;
    return { ok: true, proof: clone(p) };
  }

  function markProofTampered(id, reason) {
    return setProofStatus(id, 'changed', { reason: reason || 'integrity_mismatch' });
  }

  /* Does NOT auto-unlock session; caller (share-qr.js) decides whether creator stays unlocked. */
  function setProofPin(id, pinMeta) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return { ok: false, error: 'proof_not_found' };
    if (!isValidHashedPinMeta(pinMeta)) {
      return { ok: false, error: 'invalid_hashed_pin' };
    }
    var nextState = clone(_state);
    nextState.proofs[idx].pin = normalizePinMeta(pinMeta);
    delete nextState.pinLocks['proof:' + id];
    var res = commitState(nextState, [
      { name: 'proof:change', payload: { action: 'pin_set', id: id } },
      { name: 'pin:lock_change', payload: { type: 'proof', id: id, pinEnabled: true } }
    ]);
    if (!res.ok) return res;
    return { ok: true, pinEnabled: true };
  }

  function removeProofPin(id) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return { ok: false, error: 'proof_not_found' };
    var nextState = clone(_state);
    nextState.proofs[idx].pin = { enabled: false, hash: null, salt: null, version: 1 };
    delete nextState.pinLocks['proof:' + id];
    _sessionUnlockedProofs.delete(id);
    var res = commitState(nextState, [
      { name: 'proof:change', payload: { action: 'pin_removed', id: id } },
      { name: 'pin:lock_change', payload: { type: 'proof', id: id, pinEnabled: false } }
    ]);
    if (!res.ok) return res;
    return { ok: true, pinEnabled: false };
  }

  function canDecideProof(id, providedBuyerKey) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return { allowed: false, reason: 'proof_not_found' };
    var p = _state.proofs[idx];
    if (p.status === 'decided' || p.decision) return { allowed: false, reason: 'already_decided' };
    if (p.status !== 'live') return { allowed: false, reason: 'status_not_live' };
    if (!p.requestId) return { allowed: false, reason: 'no_linked_request' };
    var rIdx = findRequestIdx(p.requestId);
    if (rIdx === -1) return { allowed: false, reason: 'request_not_found' };
    var req = _state.requests[rIdx];
    if (!providedBuyerKey || !safeEqual(req.buyerKey, String(providedBuyerKey))) {
      return { allowed: false, reason: 'invalid_buyer_key' };
    }
    return { allowed: true, reason: 'ok' };
  }

  function recordDecision(id, outcome, providedBuyerKey, opts) {
    ensureInitialized();
    var check = canDecideProof(id, providedBuyerKey);
    if (!check.allowed) return { ok: false, error: check.reason };
    if (DECISION_OUTCOMES.indexOf(outcome) === -1) return { ok: false, error: 'invalid_outcome' };

    var idx = findProofIdx(id);
    var options = isPlainObject(opts) ? opts : {};
    var decidedAt = isFiniteNum(options.decidedAt) ? Math.floor(options.decidedAt) : Date.now();
    var timeSource = normalizeEnum(options.timeSource, TIME_SOURCES, 'device_clock');

    var nextState = clone(_state);
    var p = nextState.proofs[idx];
    p.baseStatus = p.status;
    p.status = 'decided';
    p.decision = {
      outcome: outcome,
      decidedAt: decidedAt,
      via: 'buyer_key',
      timeSource: timeSource
    };
    var res = commitState(nextState, [
      { name: 'proof:change', payload: { action: 'decided', id: id, outcome: outcome } }
    ]);
    if (!res.ok) return res;
    return { ok: true, proof: clone(p) };
  }

  function updateProofRetention(id, patch) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return { ok: false, error: 'proof_not_found' };
    if (!isPlainObject(patch)) return { ok: false, error: 'invalid_patch' };

    var cur = _state.proofs[idx];
    /* Strict rule: requester-issued retention cannot be altered by sender */
    if (cur.retention.lockedByRequest) {
      return { ok: false, error: 'retention_locked_by_request' };
    }

    var nextState = clone(_state);
    var p = nextState.proofs[idx];
    if (hasOwn(patch, 'days')) {
      p.retention.days = normalizeRetentionDays(patch.days);
      p.retention.expiresAt = p.createdAt + (p.retention.days * 86400000);
    }
    if (hasOwn(patch, 'maxViews')) {
      p.retention.maxViews = normalizeMaxViews(patch.maxViews);
    }
    var res = commitState(nextState, [{ name: 'proof:change', payload: { action: 'retention_updated', id: id } }]);
    if (!res.ok) return res;
    return { ok: true, retention: getRetentionInfo(p) };
  }

  /* Defaults countView=false so owner preview checks never exhaust a 2-view limit */
  function recordProofView(id, opts) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return { ok: false, error: 'proof_not_found' };
    var options = isPlainObject(opts) ? opts : {};
    var now = isFiniteNum(options.nowMs) ? options.nowMs : Date.now();
    var info = getRetentionInfo(_state.proofs[idx], now);

    if (!options.countView || info.maxViews === null || info.expired) {
      return { ok: true, counted: false, retention: info };
    }

    var nextState = clone(_state);
    var p = nextState.proofs[idx];
    p.retention.viewsUsed = Math.min(p.retention.maxViews, p.retention.viewsUsed + 1);
    var hitViewLimit = false;
    if (p.retention.viewsUsed >= p.retention.maxViews) {
      p.mediaState = 'expired';
      p.mediaExpiredAt = now;
      p.mediaExpiredReason = 'views';
      hitViewLimit = true;
    }
    var res = commitState(nextState, [{ name: 'proof:change', payload: { action: 'view_counted', id: id, expired: hitViewLimit } }]);
    if (!res.ok) return res;
    if (hitViewLimit) deleteMediaBlob(id);
    return { ok: true, counted: true, retention: getRetentionInfo(p, now) };
  }

  /* Privacy-safe lookup for Check Old Copy (Rule #7: never leaks locked metadata!) */
  function findProofByVideoHash(videoHashHex) {
    ensureInitialized();
    var norm = normalizeHex(videoHashHex, 16);
    if (!norm) return { found: false, error: 'invalid_hash' };
    for (var i = 0; i < _state.proofs.length; i++) {
      var p = _state.proofs[i];
      if (p.videoHash && safeEqual(p.videoHash, norm)) {
        var locked = isProofLockedForViewer(p);
        if (locked) {
          return {
            found: true,
            locked: true,
            proofId: p.id,
            matchCode: p.matchCode,
            status: null,
            categoryId: null,
            customTitle: null,
            thumbnail: null,
            createdAt: null
          };
        }
        return {
          found: true,
          locked: false,
          proofId: p.id,
          matchCode: p.matchCode,
          status: p.status,
          baseStatus: p.baseStatus,
          categoryId: p.categoryId,
          customTitle: p.customTitle,
          thumbnail: p.thumbnail,
          createdAt: p.createdAt,
          durationSec: p.durationSec
        };
      }
    }
    return { found: false };
  }

  /* Lightweight ~1 KB receipt object (excludes buyerKey, PIN hash/salt, and raw media blob) */
  function exportProofReceipt(id) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return null;
    var p = _state.proofs[idx];
    if (isProofLockedForViewer(p)) {
      return {
        receiptVersion: SCHEMA_VERSION,
        matchCode: p.matchCode,
        locked: true
      };
    }
    return {
      receiptVersion: SCHEMA_VERSION,
      id: p.id,
      matchCode: p.matchCode,
      categoryId: p.categoryId,
      customTitle: p.customTitle,
      mode: p.mode,
      durationSec: p.durationSec,
      createdAt: p.createdAt,
      timeSource: p.timeSource,
      status: p.status,
      baseStatus: p.baseStatus,
      cameraFacing: p.cameraFacing,
      audioAuditCode: p.audioAudit.code,
      lightAuditCode: p.lightAudit.code,
      voiceGuideDuringRec: p.voiceGuideDuringRec,
      receiptHash: p.receiptHash,
      videoHash: p.videoHash,
      chunks: clone(p.chunks),
      timeline: clone(p.timeline),
      retention: {
        days: p.retention.days,
        maxViews: p.retention.maxViews,
        expiresAt: p.retention.expiresAt,
        lockedByRequest: p.retention.lockedByRequest
      },
      decision: p.decision ? clone(p.decision) : null
    };
  }

  function deleteProof(id) {
    ensureInitialized();
    var idx = findProofIdx(id);
    if (idx === -1) return { ok: false, error: 'proof_not_found' };

    var nextState = clone(_state);
    nextState.proofs.splice(idx, 1);
    delete nextState.pinLocks['proof:' + id];
    _sessionUnlockedProofs.delete(id);

    /* Remove dangling references from folders and requests */
    var i, j;
    for (i = 0; i < nextState.folders.length; i++) {
      var arr = nextState.folders[i].proofIds;
      j = arr.indexOf(id);
      if (j !== -1) {
        arr.splice(j, 1);
        nextState.folders[i].updatedAt = Date.now();
      }
    }
    for (i = 0; i < nextState.requests.length; i++) {
      if (nextState.requests[i].linkedProofId === id) {
        nextState.requests[i].linkedProofId = null;
        if (nextState.requests[i].status === 'fulfilled') {
          nextState.requests[i].status = 'open';
        }
      }
    }

    var res = commitState(nextState, [
      { name: 'proof:change', payload: { action: 'delete', id: id } },
      { name: 'folder:change', payload: { action: 'pruned', proofId: id } }
    ]);
    if (!res.ok) return res;
    deleteMediaBlob(id);
    return { ok: true };
  }

  /* =========================================================================
   * 12. REQUESTS MODULE (2 SEPARATE LINKS: SENDER TOKEN & BUYER SECRET KEY)
   * ========================================================================= */

  function createRequest(input) {
    ensureInitialized();
    if (!isPlainObject(input)) return { ok: false, error: 'invalid_request_input' };

    var stepIds = sanitizeStepIds(input.stepIds, 'guided');
    var customSteps = sanitizeCustomSteps(input.customSteps, 'guided', MAX_CUSTOM_STEPS - stepIds.length);
    var defaultPin = input.defaultPin ? normalizePinMeta(input.defaultPin) : { enabled: false, hash: null, salt: null, version: 1 };
    if (input.defaultPin && input.defaultPin.enabled && !defaultPin.enabled) {
      return { ok: false, error: 'invalid_hashed_pin' };
    }

    var req = normalizeRequest({
      id: generateId('rq'),
      matchCode: generateMatchCode(collectExistingMatchCodes(_state)),
      categoryId: input.categoryId,
      customTitle: input.customTitle,
      isOwnScreen: input.isOwnScreen,
      stepIds: stepIds,
      customSteps: customSteps,
      customNote: input.customNote,
      sensitiveFlag: input.sensitiveFlag,
      sensitiveMatches: input.sensitiveMatches,
      retention: {
        days: input.retentionDays || _state.settings.defaultRetentionDays,
        maxViews: input.maxViews
      },
      defaultPin: defaultPin,
      buyerKey: generateSecretToken(16),
      senderToken: generateSecretToken(16),
      createdAt: Date.now(),
      linkedProofId: null,
      status: 'open'
    });

    if (!req) return { ok: false, error: 'request_normalization_failed' };

    var nextState = clone(_state);
    nextState.requests.unshift(req);
    var res = commitState(nextState, [{ name: 'request:change', payload: { action: 'create', id: req.id } }]);
    if (!res.ok) return res;
    return { ok: true, request: clone(req) };
  }

  function getRequest(id) {
    ensureInitialized();
    var idx = findRequestIdx(id);
    return idx === -1 ? null : clone(_state.requests[idx]);
  }

  function getRequestBySenderToken(reqId, senderToken) {
    ensureInitialized();
    var idx = findRequestIdx(reqId);
    if (idx === -1) return null;
    var req = _state.requests[idx];
    if (!safeEqual(req.senderToken, String(senderToken || ''))) return null;
    /* Strip buyerKey so sender view never sees private approval key */
    var safe = clone(req);
    delete safe.buyerKey;
    return safe;
  }

  function getRequestByBuyerKey(reqId, buyerKey) {
    ensureInitialized();
    var idx = findRequestIdx(reqId);
    if (idx === -1) return null;
    var req = _state.requests[idx];
    if (!safeEqual(req.buyerKey, String(buyerKey || ''))) return null;
    return clone(req);
  }

  function listRequests() {
    ensureInitialized();
    return clone(_state.requests);
  }

  function flagRequestSuspicious(id, reason) {
    ensureInitialized();
    var idx = findRequestIdx(id);
    if (idx === -1) return { ok: false, error: 'request_not_found' };
    var nextState = clone(_state);
    nextState.requests[idx].status = 'flagged_suspicious';
    nextState.requests[idx].flaggedReason = sanitizeText(reason, MAX_FLAG_REASON_LEN) || 'user_flagged';
    nextState.requests[idx].flaggedAt = Date.now();
    var res = commitState(nextState, [{ name: 'request:change', payload: { action: 'flagged', id: id } }]);
    if (!res.ok) return res;
    return { ok: true, request: clone(nextState.requests[idx]) };
  }

  function cancelRequest(id) {
    ensureInitialized();
    var idx = findRequestIdx(id);
    if (idx === -1) return { ok: false, error: 'request_not_found' };
    var nextState = clone(_state);
    nextState.requests[idx].status = 'cancelled';
    var res = commitState(nextState, [{ name: 'request:change', payload: { action: 'cancelled', id: id } }]);
    if (!res.ok) return res;
    return { ok: true, request: clone(nextState.requests[idx]) };
  }

  function linkProofToRequest(reqId, proofId) {
    ensureInitialized();
    var rIdx = findRequestIdx(reqId);
    var pIdx = findProofIdx(proofId);
    if (rIdx === -1) return { ok: false, error: 'request_not_found' };
    if (pIdx === -1) return { ok: false, error: 'proof_not_found' };
    if (_state.requests[rIdx].status === 'flagged_suspicious' || _state.requests[rIdx].status === 'cancelled') {
      return { ok: false, error: 'request_not_open' };
    }
    var nextState = clone(_state);
    nextState.requests[rIdx].linkedProofId = proofId;
    nextState.proofs[pIdx].requestId = reqId;
    if (nextState.proofs[pIdx].status === 'live') {
      nextState.requests[rIdx].status = 'fulfilled';
    }
    var res = commitState(nextState, [
      { name: 'request:change', payload: { action: 'link_proof', id: reqId, proofId: proofId } },
      { name: 'proof:change', payload: { action: 'linked_request', id: proofId, requestId: reqId } }
    ]);
    if (!res.ok) return res;
    return { ok: true };
  }

  function deleteRequest(id) {
    ensureInitialized();
    var idx = findRequestIdx(id);
    if (idx === -1) return { ok: false, error: 'request_not_found' };
    var nextState = clone(_state);
    nextState.requests.splice(idx, 1);
    var res = commitState(nextState, [{ name: 'request:change', payload: { action: 'delete', id: id } }]);
    if (!res.ok) return res;
    return { ok: true };
  }

  /* =========================================================================
   * 13. CASE FOLDERS MODULE (HONEST COUNTS + TWO-LAYER PIN)
   * ========================================================================= */

  function createFolder(input) {
    ensureInitialized();
    if (!isPlainObject(input)) return { ok: false, error: 'invalid_folder_input' };
    var name = sanitizeText(input.name, MAX_FOLDER_NAME_LEN);
    if (!name) return { ok: false, error: 'folder_name_required' };
    var pin = input.pin ? normalizePinMeta(input.pin) : { enabled: false, hash: null, salt: null, version: 1 };
    if (input.pin && input.pin.enabled && !pin.enabled) {
      return { ok: false, error: 'invalid_hashed_pin' };
    }
    var validSet = new Set();
    for (var i = 0; i < _state.proofs.length; i++) validSet.add(_state.proofs[i].id);

    var now = Date.now();
    var folder = normalizeFolder({
      id: generateId('fd'),
      matchCode: generateMatchCode(collectExistingMatchCodes(_state)),
      name: name,
      createdAt: now,
      updatedAt: now,
      proofIds: Array.isArray(input.proofIds) ? input.proofIds : [],
      pin: pin
    }, validSet);

    if (!folder) return { ok: false, error: 'folder_normalization_failed' };
    var nextState = clone(_state);
    nextState.folders.unshift(folder);
    var res = commitState(nextState, [{ name: 'folder:change', payload: { action: 'create', id: folder.id } }]);
    if (!res.ok) return res;
    return { ok: true, folder: clone(folder) };
  }

  function getFolder(id) {
    ensureInitialized();
    var idx = findFolderIdx(id);
    return idx === -1 ? null : clone(_state.folders[idx]);
  }

  function getFolderByMatchCode(code) {
    ensureInitialized();
    var norm = normalizeMatchCode(code);
    if (!norm) return null;
    for (var i = 0; i < _state.folders.length; i++) {
      if (_state.folders[i].matchCode === norm) return clone(_state.folders[i]);
    }
    return null;
  }

  function listFolders() {
    ensureInitialized();
    return clone(_state.folders);
  }

  function updateFolder(id, patch) {
    ensureInitialized();
    var idx = findFolderIdx(id);
    if (idx === -1) return { ok: false, error: 'folder_not_found' };
    if (!isPlainObject(patch)) return { ok: false, error: 'invalid_patch' };
    var nextState = clone(_state);
    if (hasOwn(patch, 'name')) {
      var name = sanitizeText(patch.name, MAX_FOLDER_NAME_LEN);
      if (!name) return { ok: false, error: 'folder_name_required' };
      nextState.folders[idx].name = name;
    }
    nextState.folders[idx].updatedAt = Date.now();
    var res = commitState(nextState, [{ name: 'folder:change', payload: { action: 'update', id: id } }]);
    if (!res.ok) return res;
    return { ok: true, folder: clone(nextState.folders[idx]) };
  }

  /* Does NOT auto-unlock session; caller (request-folder.js) decides whether creator stays unlocked. */
  function setFolderPin(id, pinMeta) {
    ensureInitialized();
    var idx = findFolderIdx(id);
    if (idx === -1) return { ok: false, error: 'folder_not_found' };
    if (!isValidHashedPinMeta(pinMeta)) return { ok: false, error: 'invalid_hashed_pin' };
    var nextState = clone(_state);
    nextState.folders[idx].pin = normalizePinMeta(pinMeta);
    nextState.folders[idx].updatedAt = Date.now();
    delete nextState.pinLocks['folder:' + id];
    var res = commitState(nextState, [
      { name: 'folder:change', payload: { action: 'pin_set', id: id } },
      { name: 'pin:lock_change', payload: { type: 'folder', id: id, pinEnabled: true } }
    ]);
    if (!res.ok) return res;
    return { ok: true, pinEnabled: true };
  }

  function removeFolderPin(id) {
    ensureInitialized();
    var idx = findFolderIdx(id);
    if (idx === -1) return { ok: false, error: 'folder_not_found' };
    var nextState = clone(_state);
    nextState.folders[idx].pin = { enabled: false, hash: null, salt: null, version: 1 };
    nextState.folders[idx].updatedAt = Date.now();
    delete nextState.pinLocks['folder:' + id];
    _sessionUnlockedFolders.delete(id);
    var res = commitState(nextState, [
      { name: 'folder:change', payload: { action: 'pin_removed', id: id } },
      { name: 'pin:lock_change', payload: { type: 'folder', id: id, pinEnabled: false } }
    ]);
    if (!res.ok) return res;
    return { ok: true, pinEnabled: false };
  }

  /* Adding to a folder NEVER alters the proof's independent status or retention */
  function addProofToFolder(folderId, proofId) {
    ensureInitialized();
    var fIdx = findFolderIdx(folderId);
    if (fIdx === -1) return { ok: false, error: 'folder_not_found' };
    if (!findProofIndex(proofId)) return { ok: false, error: 'proof_not_found' };
    var nextState = clone(_state);
    var arr = nextState.folders[fIdx].proofIds;
    if (arr.indexOf(proofId) !== -1) {
      return { ok: true, alreadyMember: true, folder: clone(nextState.folders[fIdx]) };
    }
    arr.push(proofId);
    nextState.folders[fIdx].updatedAt = Date.now();
    var res = commitState(nextState, [{ name: 'folder:change', payload: { action: 'add_proof', id: folderId, proofId: proofId } }]);
    if (!res.ok) return res;
    return { ok: true, alreadyMember: false, folder: clone(nextState.folders[fIdx]) };
  }

  function removeProofFromFolder(folderId, proofId) {
    ensureInitialized();
    var fIdx = findFolderIdx(folderId);
    if (fIdx === -1) return { ok: false, error: 'folder_not_found' };
    var nextState = clone(_state);
    var arr = nextState.folders[fIdx].proofIds;
    var pos = arr.indexOf(proofId);
    if (pos === -1) return { ok: true, removed: false, folder: clone(nextState.folders[fIdx]) };
    arr.splice(pos, 1);
    nextState.folders[fIdx].updatedAt = Date.now();
    var res = commitState(nextState, [{ name: 'folder:change', payload: { action: 'remove_proof', id: folderId, proofId: proofId } }]);
    if (!res.ok) return res;
    return { ok: true, removed: true, folder: clone(nextState.folders[fIdx]) };
  }

  function getFolderSummary(folderId, nowMs) {
    ensureInitialized();
    var idx = findFolderIdx(folderId);
    if (idx === -1) return null;
    var f = _state.folders[idx];
    var counts = {
      total: 0,
      live: 0,
      incomplete: 0,
      offline: 0,
      changed: 0,
      decided: 0,
      expired: 0,
      lockedCount: 0,
      hasIssues: false,
      allLiveClean: false,
      allTrusted: false
    };
    for (var i = 0; i < f.proofIds.length; i++) {
      var pIdx = findProofIdx(f.proofIds[i]);
      if (pIdx === -1) continue;
      var p = _state.proofs[pIdx];
      counts.total += 1;
      counts[p.status] += 1;
      var ret = getRetentionInfo(p, nowMs);
      if (ret.expired || p.mediaState === 'expired') counts.expired += 1;
      if (p.pin && p.pin.enabled) counts.lockedCount += 1;
    }
    counts.hasIssues = (counts.incomplete + counts.offline + counts.changed + counts.expired) > 0;
    counts.allLiveClean = counts.total > 0 && counts.live === counts.total && counts.expired === 0;
    counts.allTrusted = counts.total > 0 && (counts.live + counts.decided) === counts.total && counts.expired === 0;
    return counts;
  }

  /* Two-layer privacy view: locked folder hides name & contents; unlocked folder
   * STILL returns locked:true summaries for any individually PIN-locked proof inside. */
  function getFolderSafeView(folderId, nowMs) {
    ensureInitialized();
    var idx = findFolderIdx(folderId);
    if (idx === -1) return null;
    var f = _state.folders[idx];
    var folderLocked = Boolean(f.pin && f.pin.enabled && !isUnlockedInSession('folder', f.id));
    if (folderLocked) {
      return {
        id: f.id,
        matchCode: f.matchCode,
        locked: true,
        pinEnabled: true,
        name: null,
        itemCount: f.proofIds.length,
        summary: null,
        items: []
      };
    }
    var items = [];
    for (var i = 0; i < f.proofIds.length; i++) {
      var s = getProofSafeSummary(f.proofIds[i], nowMs);
      if (s) items.push(s);
    }
    return {
      id: f.id,
      matchCode: f.matchCode,
      locked: false,
      pinEnabled: Boolean(f.pin && f.pin.enabled),
      name: f.name,
      createdAt: f.createdAt,
      updatedAt: f.updatedAt,
      itemCount: items.length,
      summary: getFolderSummary(f.id, nowMs),
      items: items
    };
  }

  /* Deleting a folder NEVER deletes the proofs stored inside it */
  function deleteFolder(id) {
    ensureInitialized();
    var idx = findFolderIdx(id);
    if (idx === -1) return { ok: false, error: 'folder_not_found' };
    var nextState = clone(_state);
    nextState.folders.splice(idx, 1);
    delete nextState.pinLocks['folder:' + id];
    _sessionUnlockedFolders.delete(id);
    var res = commitState(nextState, [{ name: 'folder:change', payload: { action: 'delete', id: id } }]);
    if (!res.ok) return res;
    return { ok: true };
  }

  /* =========================================================================
   * 14. DRAFTS & UI CONTEXT RECOVERY (CALL / FILE-PICKER SURVIVAL)
   * ========================================================================= */

  function saveDraft(draft) {
    ensureInitialized();
    if (!isPlainObject(draft)) return { ok: false, error: 'invalid_draft' };
    var payload = {
      savedAt: Date.now(),
      categoryId: normalizeEnum(draft.categoryId, CATEGORIES, 'item'),
      customTitle: sanitizeText(draft.customTitle, MAX_CUSTOM_TITLE_LEN),
      isOwnScreen: Boolean(draft.isOwnScreen),
      mode: normalizeEnum(draft.mode, RECORD_MODES, 'quick'),
      requestId: (typeof draft.requestId === 'string' && isValidToken(draft.requestId)) ? draft.requestId : null,
      verificationCode: (typeof draft.verificationCode === 'string' && /^\d{4}$/.test(draft.verificationCode))
        ? draft.verificationCode
        : null,
      elapsedSec: clamp(isFiniteNum(draft.elapsedSec) ? Math.floor(draft.elapsedSec) : 0, 0, MODE_MAX_SEC.guided),
      reason: sanitizeText(draft.reason, 48) || 'interrupted',
      cameraFacing: normalizeEnum(draft.cameraFacing, CAMERA_FACINGS, 'environment')
    };
    try {
      return rawSet(DRAFT_KEY, JSON.stringify(payload));
    } catch (_err) {
      return { ok: false, error: 'draft_serialize_failed' };
    }
  }

  function loadDraft() {
    ensureInitialized();
    var raw = rawGet(DRAFT_KEY);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? parsed : null;
    } catch (_err) {
      return null;
    }
  }

  function hasDraft() {
    return loadDraft() !== null;
  }

  function clearDraft() {
    ensureInitialized();
    rawRemove(DRAFT_KEY);
    return { ok: true };
  }

  function saveUiContext(ctx) {
    ensureInitialized();
    if (!isPlainObject(ctx)) return { ok: false, error: 'invalid_ui_ctx' };
    try {
      return rawSet(UI_CTX_KEY, JSON.stringify(ctx));
    } catch (_err) {
      return { ok: false, error: 'ui_ctx_serialize_failed' };
    }
  }

  function loadUiContext() {
    ensureInitialized();
    var raw = rawGet(UI_CTX_KEY);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? parsed : null;
    } catch (_err) {
      return null;
    }
  }

  function clearUiContext() {
    ensureInitialized();
    rawRemove(UI_CTX_KEY);
    return { ok: true };
  }

  /* =========================================================================
   * 15. LIFECYCLE: EXPIRY PRUNING, BACKEND HOOK & FULL RESET
   * ========================================================================= */

  function pruneExpiredMedia(nowMs, opts) {
    ensureInitialized();
    var now = isFiniteNum(nowMs) ? nowMs : Date.now();
    var options = isPlainObject(opts) ? opts : {};
    var keepThumbnail = hasOwn(options, 'keepThumbnail') ? Boolean(options.keepThumbnail) : true;
    var prunedIds = [];
    var nextState = clone(_state);

    for (var i = 0; i < nextState.proofs.length; i++) {
      var p = nextState.proofs[i];
      if (p.mediaState === 'expired') continue;
      var ret = getRetentionInfo(p, now);
      if (ret.expired) {
        p.mediaState = 'expired';
        p.mediaExpiredAt = now;
        p.mediaExpiredReason = ret.reason === 'views' ? 'views' : 'time';
        if (!keepThumbnail) p.thumbnail = null;
        prunedIds.push(p.id);
      }
    }

    if (prunedIds.length === 0) {
      return Promise.resolve({ ok: true, prunedIds: [], count: 0 });
    }

    var res = commitState(nextState, [
      { name: 'proof:change', payload: { action: 'expired_pruned', ids: prunedIds } }
    ]);
    if (!res.ok) {
      return Promise.resolve(res);
    }

    return Promise.all(prunedIds.map(function (pid) {
      return deleteMediaBlob(pid);
    })).then(function () {
      return { ok: true, prunedIds: prunedIds, count: prunedIds.length };
    });
  }

  function getBackendConfig() {
    ensureInitialized();
    return clone(_state.backend);
  }

  function setBackendConfig(patch) {
    ensureInitialized();
    if (!isPlainObject(patch)) return { ok: false, error: 'invalid_patch' };
    var nextState = clone(_state);
    var merged = {
      enabled: hasOwn(patch, 'enabled') ? Boolean(patch.enabled) : nextState.backend.enabled,
      apiBaseUrl: hasOwn(patch, 'apiBaseUrl') ? patch.apiBaseUrl : nextState.backend.apiBaseUrl
    };
    if (merged.enabled && (typeof merged.apiBaseUrl !== 'string' || !/^https:\/\/[^\s]+$/i.test(merged.apiBaseUrl.trim()))) {
      return { ok: false, error: 'https_backend_url_required' };
    }
    nextState.backend = normalizeBackendConfig(merged);
    var res = commitState(nextState, [{ name: 'settings:change', payload: { backend: clone(nextState.backend) } }]);
    if (!res.ok) return res;
    return { ok: true, backend: clone(nextState.backend) };
  }

  function resetAllData() {
    ensureInitialized();
    rawRemove(STORAGE_KEY);
    rawRemove(DRAFT_KEY);
    rawRemove(UI_CTX_KEY);
    _sessionUnlockedProofs.clear();
    _sessionUnlockedFolders.clear();
    _sessionVoiceMuteCount = 0;
    _state = createEmptyState();
    var writeRes = persistState();
    emit('pin:lock_change', { clearedAll: true });
    emit('lang:change', { lang: _state.settings.lang });
    emit('theme:change', { theme: _state.settings.theme });
    emit('settings:change', clone(_state.settings));
    emit('proof:change', { action: 'reset_all' });
    emit('request:change', { action: 'reset_all' });
    emit('folder:change', { action: 'reset_all' });
    emit('state:change', { action: 'reset_all' });
    return clearAllMediaBlobs().then(function () {
      return { ok: writeRes.ok, storageHealth: getStorageHealth() };
    });
  }

  function getStateSnapshot() {
    ensureInitialized();
    return clone(_state);
  }

  /* =========================================================================
   * 16. PUBLIC API SURFACE (CONTRACT FOR CHUNKS 2..14)
   * ========================================================================= */

  return {
    CONSTANTS: CONSTANTS,
    init: init,
    getState: getStateSnapshot,
    getStorageHealth: getStorageHealth,
    isOnline: isOnline,
    subscribe: subscribe,

    utils: {
      escapeHTML: escapeHTML,
      sanitizeText: sanitizeText,
      normalizeHex: normalizeHex,
      isValidToken: isValidToken,
      safeEqual: safeEqual,
      clamp: clamp,
      clone: clone,
      generateId: generateId,
      generateSecretToken: generateSecretToken,
      generateMatchCode: generateMatchCode,
      normalizeMatchCode: normalizeMatchCode,
      generateVerificationCode: generateVerificationCode,
      formatLocalTimestampParts: formatLocalTimestampParts,
      buildPublicProofLink: buildPublicProofLink,
      buildSenderRequestLink: buildSenderRequestLink,
      buildBuyerRequestLink: buildBuyerRequestLink,
      buildFolderLink: buildFolderLink,
      parseAppHash: parseAppHash,
      deriveAudioAuditCode: deriveAudioAuditCode,
      deriveLightAuditCode: deriveLightAuditCode,
      sanitizeChunks: sanitizeChunks,
      sanitizeTimeline: sanitizeTimeline
    },

    settings: {
      getSettings: getSettings,
      updateSettings: updateSettings,
      setLanguage: setLanguage,
      setTheme: setTheme,
      setVoiceSettings: setVoiceSettings,
      incrementVoiceMuteCount: incrementVoiceMuteCount,
      getVoiceMuteCount: getVoiceMuteCount,
      resetVoiceMuteCount: resetVoiceMuteCount
    },

    proofs: {
      createProof: createProof,
      getProof: getProof,
      getProofByMatchCode: getProofByMatchCode,
      listProofs: listProofs,
      listComparableProofs: listComparableProofs,
      updateProofMeta: updateProofMeta,
      setProofStatus: setProofStatus,
      markProofTampered: markProofTampered,
      setProofPin: setProofPin,
      removeProofPin: removeProofPin,
      canDecideProof: canDecideProof,
      recordDecision: recordDecision,
      updateProofRetention: updateProofRetention,
      recordProofView: recordProofView,
      getRetentionInfo: getRetentionInfo,
      getProofSafeSummary: getProofSafeSummary,
      findProofByVideoHash: findProofByVideoHash,
      exportProofReceipt: exportProofReceipt,
      deleteProof: deleteProof
    },

    requests: {
      createRequest: createRequest,
      getRequest: getRequest,
      getRequestBySenderToken: getRequestBySenderToken,
      getRequestByBuyerKey: getRequestByBuyerKey,
      listRequests: listRequests,
      flagRequestSuspicious: flagRequestSuspicious,
      cancelRequest: cancelRequest,
      linkProofToRequest: linkProofToRequest,
      deleteRequest: deleteRequest
    },

    folders: {
      createFolder: createFolder,
      getFolder: getFolder,
      getFolderByMatchCode: getFolderByMatchCode,
      listFolders: listFolders,
      updateFolder: updateFolder,
      setFolderPin: setFolderPin,
      removeFolderPin: removeFolderPin,
      addProofToFolder: addProofToFolder,
      removeProofFromFolder: removeProofFromFolder,
      getFolderSummary: getFolderSummary,
      getFolderSafeView: getFolderSafeView,
      deleteFolder: deleteFolder
    },

    pinSecurity: {
      getTargetKey: getTargetKey,
      getPinLockStatus: getPinLockStatus,
      registerPinFailure: registerPinFailure,
      resetPinLock: resetPinLock,
      unlockInSession: unlockInSession,
      lockInSession: lockInSession,
      isUnlockedInSession: isUnlockedInSession,
      clearSessionUnlocks: clearSessionUnlocks
    },

    drafts: {
      saveDraft: saveDraft,
      loadDraft: loadDraft,
      hasDraft: hasDraft,
      clearDraft: clearDraft,
      saveUiContext: saveUiContext,
      loadUiContext: loadUiContext,
      clearUiContext: clearUiContext
    },

    media: {
      saveMediaBlob: saveMediaBlob,
      getMediaBlob: getMediaBlob,
      deleteMediaBlob: deleteMediaBlob,
      clearAllMediaBlobs: clearAllMediaBlobs,
      hasMediaStore: hasMediaStore
    },

    lifecycle: {
      pruneExpiredMedia: pruneExpiredMedia,
      getBackendConfig: getBackendConfig,
      setBackendConfig: setBackendConfig,
      resetAllData: resetAllData
    }
  };
}));
