/**
 * LiveSeal — Chunk 13: Master Application Bootstrapper, Deep-Link Router
 *                      & Runtime Self-Diagnostics
 * Target path in repository: liveseal/js/app.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Deterministic ordered initialization of all LiveSeal modules (Chunks 1..12)
 *   with isolated error guards so #ls-splash NEVER hangs on any device.
 * - Full deep-link dispatcher for all 4 LiveSeal link formats:
 *   1. #p=LS-XXX                  -> Public view-only proof (counts view, PIN-gated)
 *   2. #f=LS-XXX                  -> Case Folder view (two-layer PIN-gated)
 *   3. #r=<reqId>&s=<senderToken> -> Sender live recording flow (sensitive-word gated)
 *   4. #r=<reqId>&k=<buyerKey>    -> Private Buyer Key 2-second hold approval view
 * - Low-RAM Android tab-reload recovery for primary views (e.g. Check Old Copy file
 *   picker reload) without ever bypassing PIN gates.
 * - Periodic & foreground auto-expiry pruning (deletes expired media blobs while
 *   keeping verification receipts intact) + built-in runDiagnostics() self-test.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealApp = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS & DIAGNOSTIC VECTORS
   * ========================================================================= */

  var APP_VERSION = '1.0.0';
  var EXPIRY_SWEEP_INTERVAL_MS = 5 * 60 * 1000; /* 5 minutes */
  var UI_CONTEXT_MAX_AGE_MS = 10 * 60 * 1000;   /* 10 minutes */
  var SAFE_RESTORE_TABS = Object.freeze(['home', 'request', 'folders', 'check']);
  var NIST_SHA256_ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

  var REQUIRED_MODULES = Object.freeze([
    'LiveSealStore',
    'LiveSealI18n',
    'LiveSealVoice',
    'LiveSealCryptoQR',
    'LiveSealShell',
    'LiveSealHome',
    'LiveSealCamera',
    'LiveSealResult',
    'LiveSealShareQR',
    'LiveSealTools',
    'LiveSealRequestFolder'
  ]);

  /* =========================================================================
   * 2. INTERNAL RUNTIME STATE
   * ========================================================================= */

  var _initialized = false;
  var _bootErrors = [];
  var _unsubs = [];
  var _expiryTimer = null;
  var _pruningInFlight = false;
  var _globalGuardsAttached = false;
  var _listeners = Object.create(null);

  /* =========================================================================
   * 3. MODULE BRIDGES & SAFE HELPERS
   * ========================================================================= */

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function getMod(name) {
    return (root && root[name]) ? root[name] : null;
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
    return function unsubscribeApp() {
      var list = _listeners[eventName];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  function safeCallInit(modName) {
    var mod = getMod(modName);
    if (!mod) {
      _bootErrors.push(modName + ':missing');
      return { ok: false, missing: true };
    }
    if (typeof mod.init !== 'function') {
      return { ok: true, noInit: true };
    }
    try {
      var res = mod.init();
      return { ok: true, result: res };
    } catch (err) {
      _bootErrors.push(modName + ':' + (err && err.message ? err.message : 'init_failed'));
      return { ok: false, error: err };
    }
  }

  function forceHideSplash() {
    var shell = getMod('LiveSealShell');
    if (shell && typeof shell.hideSplash === 'function') {
      try {
        shell.hideSplash();
        return;
      } catch (_err) {}
    }
    try {
      if (root && root.document) {
        var splash = root.document.getElementById('ls-splash');
        if (splash) {
          splash.classList.add('is-hidden');
          splash.setAttribute('aria-hidden', 'true');
        }
      }
    } catch (_err2) {}
  }

  /* =========================================================================
   * 4. EXPIRY PRUNING & STORAGE HEALTH CHECK
   * ========================================================================= */

  function runExpirySweep() {
    if (_pruningInFlight) return Promise.resolve({ ok: true, skipped: true });
    var store = getMod('LiveSealStore');
    if (!store || !store.lifecycle || typeof store.lifecycle.pruneExpiredMedia !== 'function') {
      return Promise.resolve({ ok: true, skipped: true });
    }
    _pruningInFlight = true;
    try {
      var res = store.lifecycle.pruneExpiredMedia();
      if (res && typeof res.then === 'function') {
        return res.then(function (out) {
          _pruningInFlight = false;
          return out || { ok: true };
        }, function () {
          _pruningInFlight = false;
          return { ok: false };
        });
      }
      _pruningInFlight = false;
      return Promise.resolve(res || { ok: true });
    } catch (_err) {
      _pruningInFlight = false;
      return Promise.resolve({ ok: false });
    }
  }

  function checkStartupStorageHealth() {
    var store = getMod('LiveSealStore');
    var shell = getMod('LiveSealShell');
    var i18n = getMod('LiveSealI18n');
    if (!store || typeof store.getStorageHealth !== 'function') return null;

    var health = store.getStorageHealth();
    if (health && health.status === 'full' && shell && typeof shell.showToast === 'function') {
      var msg = (i18n && typeof i18n.t === 'function')
        ? i18n.t('settings.storage_full', { percent: health.percentUsed || 95 })
        : 'Storage nearly full';
      shell.showToast(msg, { type: 'error' });
    }
    return health;
  }

  function startPeriodicExpiryTimer() {
    if (_expiryTimer) return;
    _expiryTimer = setInterval(function () {
      if (root && root.document && root.document.hidden) return;
      runExpirySweep();
    }, EXPIRY_SWEEP_INTERVAL_MS);
  }

  /* =========================================================================
   * 5. NORMALIZED DEEP-LINK HASH PARSER & DISPATCHER
   *    Supports: #p=LS-XXX | #f=LS-XXX | #r=id&s=token | #r=id&k=buyerKey
   * ========================================================================= */

  function parseRawHashFallback(hashStr) {
    var raw = typeof hashStr === 'string'
      ? hashStr
      : ((root && root.location && typeof root.location.hash === 'string') ? root.location.hash : '');
    var trimmed = raw.replace(/^#/, '').trim();
    if (!trimmed) return { type: 'none' };

    var parts = trimmed.split('&');
    var map = Object.create(null);
    for (var i = 0; i < parts.length; i++) {
      var eq = parts[i].indexOf('=');
      if (eq === -1) continue;
      var k = parts[i].slice(0, eq).trim();
      var v = parts[i].slice(eq + 1).trim();
      try {
        v = decodeURIComponent(v);
      } catch (_err) {}
      if (k) map[k] = v;
    }

    if (map.p) {
      return { type: 'proof', matchCode: map.p };
    }
    if (map.f) {
      return { type: 'folder', matchCode: map.f };
    }
    if (map.r && map.s) {
      return { type: 'request_sender', requestId: map.r, senderToken: map.s };
    }
    if (map.r && map.k) {
      return { type: 'request_buyer', requestId: map.r, buyerKey: map.k };
    }
    return { type: 'invalid' };
  }

  function normalizeParsedRoute(parsed, rawHashStr) {
    if (!parsed || typeof parsed !== 'object' || !parsed.type) {
      return parseRawHashFallback(rawHashStr);
    }

    var t = String(parsed.type);
    if (t === 'none' || t === 'invalid') {
      return { type: t };
    }

    if (t === 'proof') {
      var pCode = parsed.matchCode || parsed.code || parsed.id || parsed.p || '';
      return pCode ? { type: 'proof', matchCode: String(pCode) } : { type: 'invalid' };
    }

    if (t === 'folder') {
      var fCode = parsed.matchCode || parsed.code || parsed.id || parsed.f || '';
      return fCode ? { type: 'folder', matchCode: String(fCode) } : { type: 'invalid' };
    }

    if (t === 'request_sender' || t === 'sender' || (t === 'request' && (parsed.senderToken || parsed.token || parsed.s))) {
      var srId = parsed.requestId || parsed.reqId || parsed.id || parsed.r || '';
      var sTok = parsed.senderToken || parsed.token || parsed.s || '';
      return (srId && sTok)
        ? { type: 'request_sender', requestId: String(srId), senderToken: String(sTok) }
        : { type: 'invalid' };
    }

    if (t === 'request_buyer' || t === 'buyer' || (t === 'request' && (parsed.buyerKey || parsed.key || parsed.k))) {
      var brId = parsed.requestId || parsed.reqId || parsed.id || parsed.r || '';
      var bKey = parsed.buyerKey || parsed.key || parsed.k || '';
      return (brId && bKey)
        ? { type: 'request_buyer', requestId: String(brId), buyerKey: String(bKey) }
        : { type: 'invalid' };
    }

    return parseRawHashFallback(rawHashStr);
  }

  function dispatchRoute(routeObj) {
    var route = normalizeParsedRoute(routeObj, null);
    if (!route || route.type === 'none') {
      return { ok: false, handled: false, type: 'none' };
    }

    var shell = getMod('LiveSealShell');
    if (shell && typeof shell.isRecordingLocked === 'function' && shell.isRecordingLocked()) {
      var i18n = getMod('LiveSealI18n');
      if (shell.showToast) {
        shell.showToast(i18n ? i18n.t('cam.settings_locked') : 'Settings locked while recording', { type: 'error' });
      }
      return { ok: false, handled: true, error: 'recording_locked' };
    }

    if (route.type === 'invalid') {
      if (shell && typeof shell.showError === 'function') shell.showError('invalid_link');
      return { ok: false, handled: true, type: 'invalid' };
    }

    if (route.type === 'proof') {
      var resMod = getMod('LiveSealResult');
      if (resMod && typeof resMod.openByMatchCode === 'function') {
        var rOut = resMod.openByMatchCode(route.matchCode, { countView: true });
        emit('app:route_dispatched', { route: route, result: rOut });
        return { ok: Boolean(rOut && rOut.ok), handled: true, type: 'proof', result: rOut };
      }
      return { ok: false, handled: false, error: 'result_module_missing' };
    }

    if (route.type === 'folder') {
      var rfMod = getMod('LiveSealRequestFolder');
      if (rfMod && typeof rfMod.openFolderByMatchCode === 'function') {
        var fOut = rfMod.openFolderByMatchCode(route.matchCode);
        emit('app:route_dispatched', { route: route, result: fOut });
        return { ok: Boolean(fOut && fOut.ok), handled: true, type: 'folder', result: fOut };
      }
      return { ok: false, handled: false, error: 'folder_module_missing' };
    }

    if (route.type === 'request_sender') {
      var rfSender = getMod('LiveSealRequestFolder');
      if (rfSender && typeof rfSender.openSenderLink === 'function') {
        var sOut = rfSender.openSenderLink(route.requestId, route.senderToken);
        emit('app:route_dispatched', { route: route, result: sOut });
        return { ok: true, handled: true, type: 'request_sender', result: sOut };
      }
      return { ok: false, handled: false, error: 'request_module_missing' };
    }

    if (route.type === 'request_buyer') {
      var rfBuyer = getMod('LiveSealRequestFolder');
      if (rfBuyer && typeof rfBuyer.openBuyerLink === 'function') {
        var bOut = rfBuyer.openBuyerLink(route.requestId, route.buyerKey);
        emit('app:route_dispatched', { route: route, result: bOut });
        return { ok: Boolean(bOut && bOut.ok), handled: true, type: 'request_buyer', result: bOut };
      }
      return { ok: false, handled: false, error: 'request_module_missing' };
    }

    return { ok: false, handled: false, type: 'none' };
  }

  function openHash(hashStr) {
    var raw = typeof hashStr === 'string'
      ? hashStr
      : ((root && root.location && typeof root.location.hash === 'string') ? root.location.hash : '');
    if (!raw || raw === '#') return { ok: false, handled: false, type: 'none' };

    var store = getMod('LiveSealStore');
    var parsed = (store && store.utils && typeof store.utils.parseAppHash === 'function')
      ? store.utils.parseAppHash(raw)
      : parseRawHashFallback(raw);

    return dispatchRoute(normalizeParsedRoute(parsed, raw));
  }

  /* =========================================================================
   * 6. LOW-RAM ANDROID TAB-RELOAD CONTEXT RESTORATION
   * ========================================================================= */

  function restoreSafeInitialView() {
    var store = getMod('LiveSealStore');
    var shell = getMod('LiveSealShell');
    var home = getMod('LiveSealHome');
    if (!shell || typeof shell.navigate !== 'function') return;

    var ctx = (store && store.drafts && typeof store.drafts.loadUiContext === 'function')
      ? store.drafts.loadUiContext()
      : null;

    var isRecent = Boolean(ctx && typeof ctx.savedAt === 'number' &&
      (Date.now() - ctx.savedAt) <= UI_CONTEXT_MAX_AGE_MS);

    if (isRecent && ctx.view && SAFE_RESTORE_TABS.indexOf(ctx.view) !== -1 && ctx.view !== 'home') {
      shell.navigate(ctx.view, null, { replaceHistory: true, triggerVoice: false });
      return;
    }

    /* Default landing: Home view + interrupted draft check */
    var hasDraft = Boolean(home && typeof home.refreshDraftBanner === 'function' && home.refreshDraftBanner({ announceVoice: false }));
    shell.navigate('home', null, {
      replaceHistory: true,
      triggerVoice: !hasDraft
    });
    if (hasDraft && home && typeof home.refreshDraftBanner === 'function') {
      home.refreshDraftBanner({ announceVoice: true });
    }
  }

  /* =========================================================================
   * 7. GLOBAL SAFETY GUARDS & EVENT SUBSCRIPTIONS
   * ========================================================================= */

  function attachGlobalListeners() {
    if (_unsubs.length === 0) {
      var shell = getMod('LiveSealShell');
      if (shell && typeof shell.subscribe === 'function') {
        _unsubs.push(shell.subscribe('route:hash', function (parsed) {
          dispatchRoute(parsed);
        }));
      }
    }

    if (!_globalGuardsAttached && root && typeof root.addEventListener === 'function') {
      _globalGuardsAttached = true;

      if (root.document && typeof root.document.addEventListener === 'function') {
        root.document.addEventListener('visibilitychange', function () {
          if (!root.document.hidden) {
            runExpirySweep();
            var shellRef = getMod('LiveSealShell');
            if (shellRef && typeof shellRef.syncConnectivity === 'function') {
              shellRef.syncConnectivity();
            }
          }
        });
      }

      /* Prevent uncaught errors from locking splash or breaking subsequent taps */
      root.addEventListener('error', function () {
        forceHideSplash();
      });
      root.addEventListener('unhandledrejection', function () {
        forceHideSplash();
      });
    }
  }

  /* =========================================================================
   * 8. SELF-DIAGNOSTICS (CONSOLE / RELEASE VERIFICATION)
   * ========================================================================= */

  function runDiagnostics() {
    var modulesStatus = {};
    var missingModules = [];
    for (var i = 0; i < REQUIRED_MODULES.length; i++) {
      var name = REQUIRED_MODULES[i];
      var present = Boolean(getMod(name));
      modulesStatus[name] = present;
      if (!present) missingModules.push(name);
    }

    var i18n = getMod('LiveSealI18n');
    var i18nAudit = (i18n && typeof i18n.auditDictionary === 'function')
      ? i18n.auditDictionary()
      : { ok: false, reason: 'i18n_missing' };

    var cryptoQR = getMod('LiveSealCryptoQR');
    var shaSelfOk = false;
    var qrSelfOk = false;
    var chunksSelfOk = false;

    if (cryptoQR) {
      try {
        if (cryptoQR.sha256 && typeof cryptoQR.sha256.stringSync === 'function') {
          shaSelfOk = cryptoQR.sha256.stringSync('abc') === NIST_SHA256_ABC;
        }
        if (cryptoQR.qr && typeof cryptoQR.qr.encode === 'function') {
          var qrTest = cryptoQR.qr.encode('https://liveseal.app/#p=LS-100');
          qrSelfOk = Boolean(qrTest && qrTest.ok && qrTest.size >= 21);
        }
        if (cryptoQR.chunks && typeof cryptoQR.chunks.buildChunks === 'function' &&
            typeof cryptoQR.chunks.verifyChunks === 'function') {
          var sampleChunks = cryptoQR.chunks.buildChunks(15, { seedHash: NIST_SHA256_ABC });
          var chkVer = cryptoQR.chunks.verifyChunks(sampleChunks, 15);
          chunksSelfOk = Boolean(chkVer && chkVer.valid && sampleChunks.length >= 2);
        }
      } catch (_err) {}
    }

    var store = getMod('LiveSealStore');
    var storageHealth = (store && typeof store.getStorageHealth === 'function')
      ? store.getStorageHealth()
      : null;

    var voice = getMod('LiveSealVoice');
    var voiceStatus = (voice && typeof voice.getStatus === 'function')
      ? voice.getStatus()
      : null;

    var allOk = missingModules.length === 0 &&
      _bootErrors.length === 0 &&
      Boolean(i18nAudit && i18nAudit.ok) &&
      shaSelfOk &&
      qrSelfOk &&
      chunksSelfOk;

    return {
      ok: allOk,
      version: APP_VERSION,
      initialized: _initialized,
      missingModules: missingModules,
      bootErrors: _bootErrors.slice(),
      modules: modulesStatus,
      i18nAudit: i18nAudit,
      cryptoSelfTest: {
        sha256NistAbc: shaSelfOk,
        isoQrEncode: qrSelfOk,
        monotonicChunks: chunksSelfOk
      },
      storageHealth: storageHealth,
      voiceStatus: voiceStatus
    };
  }

  /* =========================================================================
   * 9. MASTER BOOTSTRAP ENTRYPOINT
   * ========================================================================= */

  function init() {
    if (_initialized) {
      forceHideSplash();
      return { ok: true, alreadyInitialized: true, version: APP_VERSION };
    }
    _initialized = true;
    _bootErrors = [];

    try {
      /* 1. Core Foundation (Chunks 1..5) */
      safeCallInit('LiveSealStore');
      safeCallInit('LiveSealI18n');
      safeCallInit('LiveSealVoice');

      /* 2. App Shell & Theme/i18n Application (Chunk 6) */
      safeCallInit('LiveSealShell');

      var i18n = getMod('LiveSealI18n');
      if (i18n && typeof i18n.applyDOM === 'function' && root && root.document) {
        try { i18n.applyDOM(root.document); } catch (_eDom) {}
      }

      /* 3. Views, Camera, Playback, Share/QR, Tools, Requests & Folders (Chunks 7..12) */
      safeCallInit('LiveSealHome');
      safeCallInit('LiveSealCamera');
      safeCallInit('LiveSealResult');
      safeCallInit('LiveSealShareQR');
      safeCallInit('LiveSealTools');
      safeCallInit('LiveSealRequestFolder');

      /* 4. Global Deep-Link Router, Foreground Pruning & Safety Guards */
      attachGlobalListeners();
      runExpirySweep();
      startPeriodicExpiryTimer();
      checkStartupStorageHealth();

      /* 5. Route initial hash deep-link or restore safe view */
      var hashOutcome = openHash();
      if (!hashOutcome || !hashOutcome.handled) {
        restoreSafeInitialView();
      }
    } catch (bootErr) {
      _bootErrors.push('app:' + (bootErr && bootErr.message ? bootErr.message : 'boot_error'));
    }

    /* Guarantee splash screen ALWAYS dismisses cleanly */
    forceHideSplash();
    emit('app:ready', { version: APP_VERSION, bootErrors: _bootErrors.slice() });

    return {
      ok: _bootErrors.length === 0,
      alreadyInitialized: false,
      version: APP_VERSION,
      bootErrors: _bootErrors.slice()
    };
  }

  /* Automatic DOM-ready bootstrap in browser environments */
  if (root && root.document && typeof root.document.addEventListener === 'function') {
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', function () {
        init();
      });
    } else {
      init();
    }
  }

  /* =========================================================================
   * 10. PUBLIC API SURFACE (FINAL ORCHESTRATOR CONTRACT)
   * ========================================================================= */

  return {
    VERSION: APP_VERSION,
    init: init,
    subscribe: subscribe,
    openHash: openHash,
    dispatchRoute: dispatchRoute,
    runExpirySweep: runExpirySweep,
    runDiagnostics: runDiagnostics
  };
}));
