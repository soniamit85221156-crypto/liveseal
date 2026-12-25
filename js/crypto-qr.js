/**
 * LiveSeal — Chunk 5: SHA-256 Engine, Monotonic Chunk Math, Genuine ISO QR,
 *                     Sensitive-Word Filter & 6-Digit PIN Security
 * Target path in repository: liveseal/js/crypto-qr.js
 *
 * Design principles:
 * - Zero external dependencies; strict ES5 syntax for maximum compatibility across
 *   GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - Real FIPS 180-4 SHA-256: uses WebCrypto (crypto.subtle) when available, with a
 *   streaming incremental pure-JS fallback so hashing works even on file:// or HTTP
 *   and handles large video files in 1 MB slices without freezing budget Android UIs.
 * - Strictly monotonic video chunk builder (MIN_DURATION_SEC = 3): mathematically
 *   impossible to produce inverted intervals such as Part 3 (0:02-0:01).
 * - Genuine ISO/IEC 18004 QR Code generator (Byte mode, Error Correction Level L,
 *   Versions 1..10 up to 271 UTF-8 bytes, GF(256) Reed-Solomon, BCH format & version
 *   bits, 8-mask penalty evaluation) for crisp canvas/SVG rendering scannable by any phone.
 * - Multi-language sensitive-request detector (English, Hinglish & Hindi Devanagari)
 *   covering OTP, password, PIN, CVV, bank, account, Aadhaar, PAN, card & pasted IDs.
 * - Salted iterated SHA-256 6-digit PIN hashing integrated with LiveSealStore.pinSecurity
 *   (5 wrong attempts -> 15-minute lockout, two-layer folder/proof isolation).
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealCryptoQR = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. CONSTANTS & HELPERS
   * ========================================================================= */

  var MIN_DURATION_SEC = 3;
  var PIN_LENGTH = 6;
  var PIN_HASH_ROUNDS = 1000;
  var BLOB_SLICE_BYTES = 1024 * 1024;          /* 1 MB slices for non-blocking pure-JS file hashing */
  var WEBCRYPTO_MAX_SINGLE_BYTES = 32 * 1024 * 1024;
  var QR_MAX_BYTES = 271;                      /* Version 10, Error Correction Level L, Byte mode */

  function getStore() {
    return root && root.LiveSealStore ? root.LiveSealStore : null;
  }

  function safeEqual(a, b) {
    var store = getStore();
    if (store && store.utils && typeof store.utils.safeEqual === 'function') {
      return store.utils.safeEqual(a, b);
    }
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
      var b = (bytes[i] & 0xFF).toString(16);
      hex += (b.length === 1 ? '0' : '') + b;
    }
    return hex;
  }

  /* Pure-JS UTF-8 encoder with surrogate-pair support (fallback when TextEncoder absent) */
  function utf8ToBytes(str) {
    var s = str === null || str === undefined ? '' : String(str);
    if (root && typeof root.TextEncoder === 'function') {
      try {
        return new root.TextEncoder().encode(s);
      } catch (_err) {
        /* fall through to pure JS */
      }
    }
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      } else if (code >= 0xD800 && code <= 0xDBFF && (i + 1) < s.length) {
        var next = s.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          var cp = 0x10000 + (((code - 0xD800) << 10) | (next - 0xDC00));
          out.push(
            0xF0 | (cp >> 18),
            0x80 | ((cp >> 12) & 0x3F),
            0x80 | ((cp >> 6) & 0x3F),
            0x80 | (cp & 0x3F)
          );
          i += 1;
        } else {
          out.push(0xEF, 0xBF, 0xBD);
        }
      } else {
        out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      }
    }
    return new Uint8Array(out);
  }

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView && ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (Array.isArray(input)) return new Uint8Array(input);
    if (typeof input === 'string') return utf8ToBytes(input);
    return new Uint8Array(0);
  }

  /* =========================================================================
   * 2. FIPS 180-4 SHA-256 ENGINE (STREAMING PURE-JS + WEBCRYPTO)
   * ========================================================================= */

  var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function createSha256Hasher() {
    var h0 = 0x6a09e667;
    var h1 = 0xbb67ae85;
    var h2 = 0x3c6ef372;
    var h3 = 0xa54ff53a;
    var h4 = 0x510e527f;
    var h5 = 0x9b05688c;
    var h6 = 0x1f83d9ab;
    var h7 = 0x5be0cd19;

    var buf = new Uint8Array(64);
    var w = new Int32Array(64);
    var bufLen = 0;
    var totalBytes = 0;
    var finalized = false;
    var cachedBytes = null;
    var cachedHex = null;

    function compress(block) {
      var i, j, s0, s1, S0, S1, ch, maj, t1, t2;
      for (i = 0; i < 16; i++) {
        j = i << 2;
        w[i] = (block[j] << 24) | (block[j + 1] << 16) | (block[j + 2] << 8) | block[j + 3];
      }
      for (i = 16; i < 64; i++) {
        var v15 = w[i - 15];
        var v2 = w[i - 2];
        s0 = ((v15 >>> 7) | (v15 << 25)) ^ ((v15 >>> 18) | (v15 << 14)) ^ (v15 >>> 3);
        s1 = ((v2 >>> 17) | (v2 << 15)) ^ ((v2 >>> 19) | (v2 << 13)) ^ (v2 >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }

      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i++) {
        S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        ch = (e & f) ^ ((~e) & g);
        t1 = (h + S1 + ch + SHA256_K[i] + w[i]) | 0;
        S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        maj = (a & b) ^ (a & c) ^ (b & c);
        t2 = (S0 + maj) | 0;

        h = g; g = f; f = e;
        e = (d + t1) | 0;
        d = c; c = b; b = a;
        a = (t1 + t2) | 0;
      }

      h0 = (h0 + a) | 0;
      h1 = (h1 + b) | 0;
      h2 = (h2 + c) | 0;
      h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0;
      h5 = (h5 + f) | 0;
      h6 = (h6 + g) | 0;
      h7 = (h7 + h) | 0;
    }

    function pushBytes(bytes, countTowardTotal) {
      var n = bytes.length;
      if (countTowardTotal) totalBytes += n;
      var pos = 0;
      while (pos < n) {
        var space = 64 - bufLen;
        var take = (n - pos) < space ? (n - pos) : space;
        for (var i = 0; i < take; i++) {
          buf[bufLen + i] = bytes[pos + i];
        }
        bufLen += take;
        pos += take;
        if (bufLen === 64) {
          compress(buf);
          bufLen = 0;
        }
      }
    }

    function update(chunk) {
      if (finalized) return apiHasher;
      pushBytes(toUint8Array(chunk), true);
      return apiHasher;
    }

    function finalize() {
      if (finalized) return;
      finalized = true;

      var bitLenHi = Math.floor(totalBytes / 0x20000000) >>> 0;
      var bitLenLo = ((totalBytes & 0x1FFFFFFF) << 3) >>> 0;
      var rem = (bufLen + 1) % 64;
      var zeroLen = rem <= 56 ? (56 - rem) : (120 - rem);
      var pad = new Uint8Array(1 + zeroLen + 8);
      pad[0] = 0x80;
      var o = 1 + zeroLen;
      pad[o] = (bitLenHi >>> 24) & 0xFF;
      pad[o + 1] = (bitLenHi >>> 16) & 0xFF;
      pad[o + 2] = (bitLenHi >>> 8) & 0xFF;
      pad[o + 3] = bitLenHi & 0xFF;
      pad[o + 4] = (bitLenLo >>> 24) & 0xFF;
      pad[o + 5] = (bitLenLo >>> 16) & 0xFF;
      pad[o + 6] = (bitLenLo >>> 8) & 0xFF;
      pad[o + 7] = bitLenLo & 0xFF;
      pushBytes(pad, false);

      var words = [h0, h1, h2, h3, h4, h5, h6, h7];
      cachedBytes = new Uint8Array(32);
      for (var i = 0; i < 8; i++) {
        var v = words[i] >>> 0;
        cachedBytes[i * 4] = (v >>> 24) & 0xFF;
        cachedBytes[i * 4 + 1] = (v >>> 16) & 0xFF;
        cachedBytes[i * 4 + 2] = (v >>> 8) & 0xFF;
        cachedBytes[i * 4 + 3] = v & 0xFF;
      }
      cachedHex = bytesToHex(cachedBytes);
    }

    var apiHasher = {
      update: update,
      digestBytes: function () {
        finalize();
        return new Uint8Array(cachedBytes);
      },
      digestHex: function () {
        finalize();
        return cachedHex;
      }
    };
    return apiHasher;
  }

  function hasWebCryptoSha256() {
    return Boolean(root && root.crypto && root.crypto.subtle && typeof root.crypto.subtle.digest === 'function');
  }

  function sha256BytesSync(input) {
    return createSha256Hasher().update(toUint8Array(input)).digestHex();
  }

  function sha256StringSync(str) {
    return sha256BytesSync(utf8ToBytes(str));
  }

  function sha256Bytes(input) {
    var bytes = toUint8Array(input);
    if (hasWebCryptoSha256()) {
      try {
        return root.crypto.subtle.digest('SHA-256', bytes).then(function (ab) {
          return bytesToHex(new Uint8Array(ab));
        }, function () {
          return sha256BytesSync(bytes);
        });
      } catch (_err) {
        /* fall back to pure JS */
      }
    }
    return Promise.resolve(sha256BytesSync(bytes));
  }

  function sha256String(str) {
    return sha256Bytes(utf8ToBytes(str));
  }

  function readBlobSliceAsBytes(sliceBlob) {
    if (typeof sliceBlob.arrayBuffer === 'function') {
      return sliceBlob.arrayBuffer().then(function (ab) {
        return new Uint8Array(ab);
      });
    }
    if (root && typeof root.FileReader === 'function') {
      return new Promise(function (resolve, reject) {
        try {
          var reader = new root.FileReader();
          reader.onload = function () {
            resolve(new Uint8Array(reader.result));
          };
          reader.onerror = function () {
            reject(new Error('file_read_failed'));
          };
          reader.readAsArrayBuffer(sliceBlob);
        } catch (err) {
          reject(err);
        }
      });
    }
    return Promise.reject(new Error('file_read_failed'));
  }

  /* Non-blocking SHA-256 for Blob/File (native WebCrypto or 1 MB streaming pure-JS slices) */
  function sha256Blob(blobOrFile, onProgress) {
    var notify = typeof onProgress === 'function' ? onProgress : function () {};
    if (!blobOrFile || typeof blobOrFile.size !== 'number' || typeof blobOrFile.slice !== 'function') {
      return Promise.resolve({ ok: false, error: 'file_read_failed' });
    }
    var size = blobOrFile.size;
    notify(0);

    if (hasWebCryptoSha256() && size <= WEBCRYPTO_MAX_SINGLE_BYTES) {
      return readBlobSliceAsBytes(blobOrFile).then(function (bytes) {
        notify(50);
        return sha256Bytes(bytes).then(function (hashHex) {
          notify(100);
          return { ok: true, hashHex: hashHex, sizeBytes: size, method: 'webcrypto' };
        });
      }, function () {
        return { ok: false, error: 'file_read_failed' };
      });
    }

    /* Streaming pure-JS path: yields between 1 MB slices so phone UI stays responsive */
    var hasher = createSha256Hasher();
    var offset = 0;

    return new Promise(function (resolve) {
      function nextSlice() {
        if (offset >= size) {
          notify(100);
          resolve({ ok: true, hashHex: hasher.digestHex(), sizeBytes: size, method: 'pure_js_stream' });
          return;
        }
        var end = Math.min(size, offset + BLOB_SLICE_BYTES);
        var slice = blobOrFile.slice(offset, end);
        readBlobSliceAsBytes(slice).then(function (bytes) {
          hasher.update(bytes);
          offset = end;
          notify(size > 0 ? Math.min(99, Math.round((offset / size) * 100)) : 100);
          setTimeout(nextSlice, 0);
        }, function () {
          resolve({ ok: false, error: 'file_read_failed' });
        });
      }
      nextSlice();
    });
  }

  function verifyFileHash(blobOrFile, expectedHashHex, onProgress) {
    var cleanExpected = typeof expectedHashHex === 'string' ? expectedHashHex.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(cleanExpected)) {
      return Promise.resolve({ ok: false, matched: false, error: 'invalid_hash' });
    }
    return sha256Blob(blobOrFile, onProgress).then(function (res) {
      if (!res.ok) return { ok: false, matched: false, error: res.error };
      return {
        ok: true,
        matched: safeEqual(res.hashHex, cleanExpected),
        hashHex: res.hashHex,
        sizeBytes: res.sizeBytes,
        method: res.method
      };
    });
  }

  /* Deterministic canonical JSON stringifier (sorted keys) for cross-device receipt hashes */
  function canonicalStringify(val) {
    if (val === null || val === undefined) return 'null';
    if (typeof val === 'number') return isFinite(val) ? String(val) : 'null';
    if (typeof val === 'boolean' || typeof val === 'string') return JSON.stringify(val);
    if (Array.isArray(val)) {
      var arrParts = [];
      for (var i = 0; i < val.length; i++) {
        arrParts.push(canonicalStringify(val[i]));
      }
      return '[' + arrParts.join(',') + ']';
    }
    if (typeof val === 'object') {
      var keys = Object.keys(val).sort();
      var objParts = [];
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        if (val[k] === undefined) continue;
        objParts.push(JSON.stringify(k) + ':' + canonicalStringify(val[k]));
      }
      return '{' + objParts.join(',') + '}';
    }
    return 'null';
  }

  function computeReceiptHash(obj) {
    return sha256StringSync('liveseal:receipt:v1:' + canonicalStringify(obj));
  }

  function computeProofReceiptHash(proof) {
    if (!proof || typeof proof !== 'object') return null;
    var core = {
      id: proof.id || null,
      matchCode: proof.matchCode || null,
      categoryId: proof.categoryId || 'item',
      mode: proof.mode || 'quick',
      verificationCode: proof.verificationCode || null,
      durationSec: typeof proof.durationSec === 'number' ? Math.floor(proof.durationSec) : 0,
      createdAt: typeof proof.createdAt === 'number' ? Math.floor(proof.createdAt) : 0,
      timeSource: proof.timeSource || 'device_clock',
      cameraFacing: proof.cameraFacing || 'environment',
      audioAuditCode: (proof.audioAudit && proof.audioAudit.code) || proof.audioAuditCode || 'off',
      lightAuditCode: (proof.lightAudit && proof.lightAudit.code) || proof.lightAuditCode || 'off',
      voiceGuideDuringRec: Boolean(proof.voiceGuideDuringRec),
      videoHash: proof.videoHash || null,
      chunks: Array.isArray(proof.chunks) ? proof.chunks : []
    };
    return computeReceiptHash(core);
  }

  /* =========================================================================
   * 3. STRICTLY MONOTONIC CHUNK MATH & CONTINUITY VERIFIER
   *    Mathematically guarantees 0 <= startSec < endSec <= durationSec (never 0:02-0:01)
   * ========================================================================= */

  function buildChunks(durationSec, opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var d = Math.max(0, Math.floor(typeof durationSec === 'number' && isFinite(durationSec) ? durationSec : 0));
    if (d === 0) return [];

    var count = d < MIN_DURATION_SEC ? 1 : Math.min(6, Math.max(2, Math.floor(d / 2)));
    if (count > d) count = d;

    var seed = typeof options.seedHash === 'string' && options.seedHash ? options.seedHash : 'genesis';
    var partHashes = Array.isArray(options.chunkHashes) ? options.chunkHashes : null;
    var prevChain = sha256StringSync('liveseal:chain:v1:' + seed + ':' + d);
    var out = [];
    var prevEnd = 0;

    for (var i = 0; i < count; i++) {
      var startSec = prevEnd;
      var endSec;
      if (i === count - 1) {
        endSec = d;
      } else {
        var ideal = Math.round(((i + 1) * d) / count);
        var minEnd = startSec + 1;
        var maxEnd = d - (count - 1 - i);
        endSec = Math.max(minEnd, Math.min(maxEnd, ideal));
      }
      prevEnd = endSec;

      var partSeed = (partHashes && typeof partHashes[i] === 'string' && partHashes[i])
        ? partHashes[i]
        : (seed + ':' + i);
      var chainHash = sha256StringSync(
        'liveseal:chunk:v1:' + prevChain + ':' + (i + 1) + ':' + startSec + ':' + endSec + ':' + partSeed
      );
      prevChain = chainHash;

      out.push({
        index: i + 1,
        startSec: startSec,
        endSec: endSec,
        hashHex: chainHash,
        status: 'ok'
      });
    }
    return out;
  }

  function verifyChunks(chunks, durationSec) {
    var d = Math.max(0, Math.floor(typeof durationSec === 'number' && isFinite(durationSec) ? durationSec : 0));
    var issues = [];
    if (!Array.isArray(chunks) || chunks.length === 0) {
      if (d > 0) issues.push('missing_chunks');
      return { ok: d === 0, valid: d === 0, count: 0, issues: issues };
    }

    var prevEnd = 0;
    for (var i = 0; i < chunks.length; i++) {
      var c = chunks[i];
      if (!c || typeof c !== 'object') {
        issues.push('invalid_chunk_' + (i + 1));
        continue;
      }
      if (typeof c.startSec !== 'number' || typeof c.endSec !== 'number') {
        issues.push('non_numeric_bounds_' + (i + 1));
        continue;
      }
      if (c.startSec < 0 || c.endSec < c.startSec || c.endSec > d) {
        issues.push('inverted_or_oob_' + (i + 1));
      }
      if (i > 0 && c.startSec < prevEnd) {
        issues.push('overlap_' + (i + 1));
      }
      if (c.status === 'tampered' || c.status === 'missing') {
        issues.push('status_' + c.status + '_' + (i + 1));
      }
      prevEnd = c.endSec;
    }

    return {
      ok: issues.length === 0,
      valid: issues.length === 0,
      count: chunks.length,
      issues: issues
    };
  }

  /* =========================================================================
   * 4. 6-DIGIT PIN HASHING & 5-TRY / 15-MIN LOCKOUT ORCHESTRATOR
   * ========================================================================= */

  function validatePinFormat(pinStr) {
    var s = pinStr === null || pinStr === undefined ? '' : String(pinStr).trim();
    if (!/^\d{6}$/.test(s) || s.length !== PIN_LENGTH) {
      return { ok: false, error: 'pin_must_be_6_digits' };
    }
    return { ok: true, pin: s };
  }

  function generateSaltHex(byteLen) {
    var len = (typeof byteLen === 'number' && byteLen >= 8) ? Math.floor(byteLen) : 16;
    return bytesToHex(getRandomBytes(len));
  }

  function derivePinDigest(pinStr, saltHex) {
    var cur = sha256StringSync('liveseal:pin:v1:' + saltHex + ':' + pinStr);
    for (var r = 1; r < PIN_HASH_ROUNDS; r++) {
      cur = sha256StringSync(cur + ':' + saltHex + ':' + r);
    }
    return cur;
  }

  function hashPin(pinStr, optionalSaltHex) {
    var check = validatePinFormat(pinStr);
    if (!check.ok) return check;
    var salt = (typeof optionalSaltHex === 'string' && /^[0-9a-f]{16,128}$/i.test(optionalSaltHex.trim()))
      ? optionalSaltHex.trim().toLowerCase()
      : generateSaltHex(16);
    var hash = derivePinDigest(check.pin, salt);
    return {
      ok: true,
      pinMeta: {
        enabled: true,
        hash: hash,
        salt: salt,
        version: 1
      }
    };
  }

  function verifyPin(pinStr, pinMeta) {
    var check = validatePinFormat(pinStr);
    if (!check.ok) return { ok: false, matched: false, error: check.error };
    if (!pinMeta || typeof pinMeta !== 'object' || !pinMeta.enabled ||
        typeof pinMeta.hash !== 'string' || typeof pinMeta.salt !== 'string') {
      return { ok: false, matched: false, error: 'invalid_hashed_pin' };
    }
    var expected = derivePinDigest(check.pin, pinMeta.salt.toLowerCase());
    return {
      ok: true,
      matched: safeEqual(expected, pinMeta.hash.toLowerCase())
    };
  }

  /* Full unlock orchestrator wired to LiveSealStore.pinSecurity (5 tries -> 15 min lockout) */
  function attemptUnlock(type, id, pinStr, pinMeta, nowMs) {
    var store = getStore();
    var pinSec = store && store.pinSecurity ? store.pinSecurity : null;

    if (pinSec) {
      var lockStatus = pinSec.getPinLockStatus(type, id, nowMs);
      if (lockStatus && lockStatus.locked) {
        return {
          ok: false,
          unlocked: false,
          locked: true,
          error: 'pin_locked_out',
          remainingAttempts: 0,
          remainingMs: lockStatus.remainingMs,
          lockedUntil: lockStatus.lockedUntil
        };
      }
    }

    var fmt = validatePinFormat(pinStr);
    if (!fmt.ok) {
      /* Invalid format never burns an attempt */
      return { ok: false, unlocked: false, locked: false, error: fmt.error };
    }

    var vRes = verifyPin(fmt.pin, pinMeta);
    if (!vRes.ok) {
      return { ok: false, unlocked: false, locked: false, error: vRes.error };
    }

    if (vRes.matched) {
      if (pinSec) {
        pinSec.resetPinLock(type, id);
        pinSec.unlockInSession(type, id);
      }
      return { ok: true, unlocked: true, locked: false };
    }

    if (pinSec) {
      var failRes = pinSec.registerPinFailure(type, id, nowMs);
      return {
        ok: false,
        unlocked: false,
        locked: Boolean(failRes && failRes.locked),
        error: (failRes && failRes.locked) ? 'pin_locked_out' : 'pin_wrong',
        remainingAttempts: failRes ? failRes.remainingAttempts : 0,
        remainingMs: failRes ? failRes.remainingMs : 0,
        lockedUntil: failRes ? failRes.lockedUntil : null
      };
    }

    return { ok: false, unlocked: false, locked: false, error: 'pin_wrong' };
  }

  /* =========================================================================
   * 5. SENSITIVE KEYWORD & PATTERN FILTER (ENGLISH, HINGLISH & HINDI)
   * ========================================================================= */

  var SENSITIVE_RULES = [
    { category: 'otp', label: 'OTP', re: /\b(?:otp|one[\s-]?time[\s-]?password)\b/i },
    { category: 'otp', label: 'ओटीपी', re: /ओ[\s.]*टी[\s.]*पी/ },
    { category: 'password', label: 'Password', re: /\b(?:password|passcode|passwd|pwd)\b/i },
    { category: 'password', label: 'पासवर्ड', re: /पासवर्ड/ },
    { category: 'pin', label: 'PIN', re: /\b(?:m[\s-]?pin|t[\s-]?pin|upi[\s-]?pin|atm[\s-]?pin|pin)\b/i },
    { category: 'pin', label: 'पिन', re: /(?:^|[\s,.;:!?()\x27"-])पिन(?:$|[\s,.;:!?()\x27"-])/ },
    { category: 'bank', label: 'UPI', re: /\b(?:upi|gpay|phonepe|paytm)\b/i },
    { category: 'bank', label: 'यूपीआई', re: /यूपीआई|यू[\s.]*पी[\s.]*आई/ },
    { category: 'card', label: 'CVV', re: /\b(?:cvv|cvc)\b/i },
    { category: 'card', label: 'सीवीवी', re: /सी[\s.]*वी[\s.]*वी/ },
    { category: 'card', label: 'Card', re: /\b(?:debit\s*card|credit\s*card|atm\s*card|card\s*(?:no|number|details))\b/i },
    { category: 'card', label: 'कार्ड', re: /(?:एटीएम|डेबिट|क्रेडिट)\s*कार्ड|कार्ड\s*नंबर/ },
    { category: 'bank', label: 'Bank', re: /\b(?:bank|net[\s-]?banking|ifsc|passbook|cheque|account\s*(?:no|number|details)|khata|khaata)\b/i },
    { category: 'bank', label: 'बैंक/खाता', re: /बैंक|खाता|अकाउंट\s*नंबर/ },
    { category: 'aadhaar', label: 'Aadhaar', re: /\b(?:aadhaar|aadhar|adhaar|adhar|uidai)\b/i },
    { category: 'aadhaar', label: 'आधार', re: /आधार/ },
    { category: 'pan', label: 'PAN', re: /\bpan\s*(?:card|no|number|id|photo|copy)\b/i },
    { category: 'pan', label: 'PAN', re: /\bPAN\b/ },
    { category: 'pan', label: 'पैन', re: /पैन/ },
    { category: 'pan', label: 'PAN ID', re: /\b[A-Z]{5}\d{4}[A-Z]\b/i },
    { category: 'aadhaar', label: '12-digit ID', re: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/ },
    { category: 'card', label: 'Card number', re: /\b(?:\d{4}[\s-]?){3}\d{1,4}\b/ }
  ];

  function scanSensitiveText(text) {
    var src = typeof text === 'string' ? text : '';
    if (!src.trim()) {
      return { flagged: false, matches: [], categories: [] };
    }
    var matches = [];
    var categories = [];
    for (var i = 0; i < SENSITIVE_RULES.length; i++) {
      var rule = SENSITIVE_RULES[i];
      if (rule.re.test(src)) {
        if (matches.indexOf(rule.label) === -1) matches.push(rule.label);
        if (categories.indexOf(rule.category) === -1) categories.push(rule.category);
      }
    }
    return {
      flagged: matches.length > 0,
      matches: matches,
      categories: categories
    };
  }

  function scanRequestPayload(reqObj) {
    if (!reqObj || typeof reqObj !== 'object') {
      return { flagged: false, matches: [], categories: [] };
    }
    var chunks = [];
    if (typeof reqObj.customTitle === 'string') chunks.push(reqObj.customTitle);
    if (typeof reqObj.customNote === 'string') chunks.push(reqObj.customNote);
    if (Array.isArray(reqObj.customSteps)) {
      for (var i = 0; i < reqObj.customSteps.length; i++) {
        if (typeof reqObj.customSteps[i] === 'string') chunks.push(reqObj.customSteps[i]);
      }
    }
    return scanSensitiveText(chunks.join(' \n '));
  }

  /* =========================================================================
   * 6. GENUINE ISO/IEC 18004 QR CODE ENGINE (VERSIONS 1..10, LEVEL L, BYTE MODE)
   * ========================================================================= */

  /* [version, totalDataCW, ecCWPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW, alignCoords] */
  var QR_VER_TABLE = [
    null,
    [1,   19,  7, 1,  19, 0,  0, []],
    [2,   34, 10, 1,  34, 0,  0, [6, 18]],
    [3,   55, 15, 1,  55, 0,  0, [6, 22]],
    [4,   80, 20, 1,  80, 0,  0, [6, 26]],
    [5,  108, 26, 1, 108, 0,  0, [6, 30]],
    [6,  136, 18, 2,  68, 0,  0, [6, 34]],
    [7,  156, 20, 2,  78, 0,  0, [6, 22, 38]],
    [8,  194, 24, 2,  97, 0,  0, [6, 24, 42]],
    [9,  232, 30, 2, 116, 0,  0, [6, 26, 46]],
    [10, 274, 18, 2,  68, 2, 69, [6, 28, 50]]
  ];

  /* Precomputed GF(256) exp/log tables with primitive polynomial 0x11D */
  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGaloisTables() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x = x << 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  }());

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(deg) {
    var poly = [1];
    for (var i = 0; i < deg; i++) {
      var nxt = new Array(poly.length + 1);
      for (var k = 0; k < nxt.length; k++) nxt[k] = 0;
      var factor = GF_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        nxt[j] ^= poly[j];
        nxt[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = nxt;
    }
    return poly;
  }

  function rsComputeEC(data, ecLen) {
    var gen = rsGeneratorPoly(ecLen);
    var rem = new Array(data.length + ecLen);
    var i, j;
    for (i = 0; i < data.length; i++) rem[i] = data[i];
    for (i = 0; i < ecLen; i++) rem[data.length + i] = 0;
    for (i = 0; i < data.length; i++) {
      var coef = rem[i];
      if (coef !== 0) {
        for (j = 1; j < gen.length; j++) {
          rem[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return rem.slice(data.length);
  }

  function qrFormatBits(ecBits, maskId) {
    var data = ((ecBits & 3) << 3) | (maskId & 7);
    var rem = data << 10;
    for (var i = 14; i >= 10; i--) {
      if ((rem >> i) & 1) {
        rem ^= (0x537 << (i - 10));
      }
    }
    return (((data << 10) | rem) ^ 0x5412) & 0x7FFF;
  }

  function qrVersionBits(ver) {
    var rem = ver << 12;
    for (var i = 17; i >= 12; i--) {
      if ((rem >> i) & 1) {
        rem ^= (0x1F25 << (i - 12));
      }
    }
    return ((ver << 12) | rem) & 0x3FFFF;
  }

  function qrMaskCond(m, r, c) {
    if (m === 0) return ((r + c) & 1) === 0;
    if (m === 1) return (r & 1) === 0;
    if (m === 2) return (c % 3) === 0;
    if (m === 3) return ((r + c) % 3) === 0;
    if (m === 4) return ((Math.floor(r / 2) + Math.floor(c / 3)) & 1) === 0;
    if (m === 5) return (((r * c) & 1) + ((r * c) % 3)) === 0;
    if (m === 6) return ((((r * c) & 1) + ((r * c) % 3)) & 1) === 0;
    return ((((r + c) & 1) + ((r * c) % 3)) & 1) === 0;
  }

  function qrCalcPenalty(mat, size) {
    var score = 0;
    var r, c, runColor, runLen, darkCount = 0;

    /* Rule 1: Adjacent modules in row/col of same color (5+) */
    for (r = 0; r < size; r++) {
      runColor = mat[r][0];
      runLen = 1;
      for (c = 1; c < size; c++) {
        if (mat[r][c] === runColor) {
          runLen += 1;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = mat[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    for (c = 0; c < size; c++) {
      runColor = mat[0][c];
      runLen = 1;
      for (r = 1; r < size; r++) {
        if (mat[r][c] === runColor) {
          runLen += 1;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = mat[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    /* Rule 2: 2x2 same-color blocks */
    for (r = 0; r < size - 1; r++) {
      for (c = 0; c < size - 1; c++) {
        var v = mat[r][c];
        if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    /* Rule 3: Finder-like 1011101 patterns with 4 light modules on either side */
    var p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    var k, m1, m2;
    for (r = 0; r < size; r++) {
      for (c = 0; c <= size - 11; c++) {
        m1 = true;
        m2 = true;
        for (k = 0; k < 11; k++) {
          if (mat[r][c + k] !== p1[k]) m1 = false;
          if (mat[r][c + k] !== p2[k]) m2 = false;
        }
        if (m1 || m2) score += 40;
      }
    }
    for (c = 0; c < size; c++) {
      for (r = 0; r <= size - 11; r++) {
        m1 = true;
        m2 = true;
        for (k = 0; k < 11; k++) {
          if (mat[r + k][c] !== p1[k]) m1 = false;
          if (mat[r + k][c] !== p2[k]) m2 = false;
        }
        if (m1 || m2) score += 40;
      }
    }

    /* Rule 4: Balance of dark/light modules */
    for (r = 0; r < size; r++) {
      for (c = 0; c < size; c++) {
        if (mat[r][c]) darkCount += 1;
      }
    }
    var pct = Math.floor((darkCount * 100) / (size * size));
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function encodeQR(text) {
    var str = text === null || text === undefined ? '' : String(text);
    var dataBytes = utf8ToBytes(str);
    var nBytes = dataBytes.length;
    var chosen = null;
    var v;

    for (v = 1; v <= 10; v++) {
      var info = QR_VER_TABLE[v];
      var ccBits = v <= 9 ? 8 : 16;
      if ((4 + ccBits + (nBytes * 8)) <= (info[1] * 8)) {
        chosen = info;
        break;
      }
    }

    if (!chosen) {
      return {
        ok: false,
        error: 'qr_payload_too_long',
        byteLength: nBytes,
        maxBytes: QR_MAX_BYTES
      };
    }

    var ver = chosen[0];
    var totalDataCW = chosen[1];
    var ecPerBlock = chosen[2];
    var g1Blocks = chosen[3];
    var g1DataCW = chosen[4];
    var g2Blocks = chosen[5];
    var g2DataCW = chosen[6];
    var align = chosen[7];
    var size = (ver * 4) + 17;

    /* 1. Build Byte-Mode (0100) bit stream & pad codewords */
    var bits = [];
    function pushBits(val, count) {
      for (var b = count - 1; b >= 0; b--) {
        bits.push((val >> b) & 1);
      }
    }
    pushBits(4, 4);
    pushBits(nBytes, ver <= 9 ? 8 : 16);
    var i, j, r, c;
    for (i = 0; i < nBytes; i++) pushBits(dataBytes[i], 8);

    var capBits = totalDataCW * 8;
    var term = Math.min(4, capBits - bits.length);
    pushBits(0, term);
    while ((bits.length & 7) !== 0) bits.push(0);

    var codewords = [];
    for (i = 0; i < bits.length; i += 8) {
      var cw = 0;
      for (j = 0; j < 8; j++) cw = (cw << 1) | bits[i + j];
      codewords.push(cw);
    }
    var padToggle = true;
    while (codewords.length < totalDataCW) {
      codewords.push(padToggle ? 0xEC : 0x11);
      padToggle = !padToggle;
    }

    /* 2. Block split, Reed-Solomon EC & Interleaving */
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;
    for (i = 0; i < g1Blocks; i++) {
      var blk1 = codewords.slice(offset, offset + g1DataCW);
      offset += g1DataCW;
      dataBlocks.push(blk1);
      ecBlocks.push(rsComputeEC(blk1, ecPerBlock));
    }
    for (i = 0; i < g2Blocks; i++) {
      var blk2 = codewords.slice(offset, offset + g2DataCW);
      offset += g2DataCW;
      dataBlocks.push(blk2);
      ecBlocks.push(rsComputeEC(blk2, ecPerBlock));
    }

    var finalCW = [];
    var maxDataLen = g2Blocks > 0 ? Math.max(g1DataCW, g2DataCW) : g1DataCW;
    for (i = 0; i < maxDataLen; i++) {
      for (j = 0; j < dataBlocks.length; j++) {
        if (i < dataBlocks[j].length) finalCW.push(dataBlocks[j][i]);
      }
    }
    for (i = 0; i < ecPerBlock; i++) {
      for (j = 0; j < ecBlocks.length; j++) {
        finalCW.push(ecBlocks[j][i]);
      }
    }

    /* 3. Place function patterns (finders, timing, alignment, format reserve, version info) */
    var baseMat = new Array(size);
    var isFunc = new Array(size);
    for (r = 0; r < size; r++) {
      baseMat[r] = new Uint8Array(size);
      isFunc[r] = new Uint8Array(size);
    }

    function setFunc(rr, cc, dark) {
      if (rr >= 0 && rr < size && cc >= 0 && cc < size) {
        baseMat[rr][cc] = dark ? 1 : 0;
        isFunc[rr][cc] = 1;
      }
    }

    function placeFinder(top, left) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          var dark = inOuter && (
            dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
          );
          setFunc(top + dr, left + dc, dark);
        }
      }
    }

    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    for (i = 8; i < size - 8; i++) {
      setFunc(6, i, (i & 1) === 0);
      setFunc(i, 6, (i & 1) === 0);
    }

    /* Alignment patterns: skip ONLY the 3 finder corners (never skip timing intersections!) */
    var nAlign = align.length;
    for (i = 0; i < nAlign; i++) {
      for (j = 0; j < nAlign; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === nAlign - 1) || (i === nAlign - 1 && j === 0)) {
          continue;
        }
        var ar = align[i];
        var ac = align[j];
        for (var adr = -2; adr <= 2; adr++) {
          for (var adc = -2; adc <= 2; adc++) {
            setFunc(ar + adr, ac + adc, Math.max(Math.abs(adr), Math.abs(adc)) !== 1);
          }
        }
      }
    }

    /* Reserve format info cells + mandatory dark module */
    for (i = 0; i < 9; i++) {
      if (!isFunc[8][i]) setFunc(8, i, 0);
      if (!isFunc[i][8]) setFunc(i, 8, 0);
    }
    for (i = 0; i < 8; i++) {
      if (!isFunc[8][size - 1 - i]) setFunc(8, size - 1 - i, 0);
      if (!isFunc[size - 1 - i][8]) setFunc(size - 1 - i, 8, 0);
    }
    setFunc(size - 8, 8, 1);

    /* Version info BCH blocks (required for Version >= 7) */
    if (ver >= 7) {
      var vBits = qrVersionBits(ver);
      for (i = 0; i < 18; i++) {
        var vBit = (vBits >> i) & 1;
        var va = size - 11 + (i % 3);
        var vb = Math.floor(i / 3);
        setFunc(va, vb, vBit);
        setFunc(vb, va, vBit);
      }
    }

    /* 4. Zigzag data placement */
    var bitIdx = 0;
    var totalBits = finalCW.length * 8;
    var up = true;
    var col = size - 1;
    while (col >= 1) {
      if (col === 6) col -= 1;
      for (var step = 0; step < size; step++) {
        var row = up ? (size - 1 - step) : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc = col - dx;
          if (!isFunc[row][cc]) {
            var bitVal = 0;
            if (bitIdx < totalBits) {
              bitVal = (finalCW[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx += 1;
            }
            baseMat[row][cc] = bitVal;
          }
        }
      }
      up = !up;
      col -= 2;
    }

    /* 5. Evaluate all 8 mask patterns & write Level-L (01) format bits */
    function writeFormatBits(mat, maskId) {
      var fb = qrFormatBits(1, maskId);
      var k;
      for (k = 0; k < 6; k++) mat[k][8] = (fb >> k) & 1;
      mat[7][8] = (fb >> 6) & 1;
      mat[8][8] = (fb >> 7) & 1;
      mat[8][7] = (fb >> 8) & 1;
      for (k = 9; k < 15; k++) mat[8][14 - k] = (fb >> k) & 1;
      for (k = 0; k < 8; k++) mat[8][size - 1 - k] = (fb >> k) & 1;
      for (k = 8; k < 15; k++) mat[size - 15 + k][8] = (fb >> k) & 1;
      mat[size - 8][8] = 1;
    }

    var bestMat = null;
    var bestScore = 1e9;
    var bestMask = 0;

    for (var m = 0; m < 8; m++) {
      var cand = new Array(size);
      for (r = 0; r < size; r++) {
        cand[r] = new Uint8Array(baseMat[r]);
        for (c = 0; c < size; c++) {
          if (!isFunc[r][c] && qrMaskCond(m, r, c)) {
            cand[r][c] ^= 1;
          }
        }
      }
      writeFormatBits(cand, m);
      var pen = qrCalcPenalty(cand, size);
      if (pen < bestScore) {
        bestScore = pen;
        bestMat = cand;
        bestMask = m;
      }
    }

    return {
      ok: true,
      version: ver,
      size: size,
      mask: bestMask,
      byteLength: nBytes,
      matrix: bestMat
    };
  }

  function renderQRToCanvas(canvas, text, opts) {
    if (!canvas || typeof canvas.getContext !== 'function') {
      return { ok: false, error: 'invalid_canvas' };
    }
    var options = (opts && typeof opts === 'object') ? opts : {};
    var encoded = encodeQR(text);
    if (!encoded.ok) return encoded;

    var quiet = typeof options.quietZone === 'number' && options.quietZone >= 2
      ? Math.floor(options.quietZone)
      : 4;
    var darkColor = typeof options.darkColor === 'string' ? options.darkColor : '#000000';
    var lightColor = typeof options.lightColor === 'string' ? options.lightColor : '#FFFFFF';
    var totalMods = encoded.size + (quiet * 2);

    var targetPx = typeof options.pixelSize === 'number' && options.pixelSize >= totalMods
      ? Math.floor(options.pixelSize)
      : Math.max(canvas.width || 220, 220);

    /* Crisp integer module size centered inside canvas for razor-sharp scanning & PDF print */
    var modPx = Math.max(2, Math.floor(targetPx / totalMods));
    var drawPx = modPx * totalMods;
    var finalPx = options.fitExact ? drawPx : Math.max(targetPx, drawPx);
    var pad = Math.floor((finalPx - drawPx) / 2);

    canvas.width = finalPx;
    canvas.height = finalPx;
    var ctx = canvas.getContext('2d');
    if (!ctx) return { ok: false, error: 'canvas_context_unavailable' };

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = lightColor;
    ctx.fillRect(0, 0, finalPx, finalPx);
    ctx.fillStyle = darkColor;

    var mat = encoded.matrix;
    var sz = encoded.size;
    for (var r = 0; r < sz; r++) {
      for (var c = 0; c < sz; c++) {
        if (mat[r][c]) {
          ctx.fillRect(pad + (c + quiet) * modPx, pad + (r + quiet) * modPx, modPx, modPx);
        }
      }
    }

    return {
      ok: true,
      version: encoded.version,
      size: encoded.size,
      mask: encoded.mask,
      pixelSize: finalPx,
      modulePx: modPx
    };
  }

  function renderQRToSVG(text, opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var encoded = encodeQR(text);
    if (!encoded.ok) return encoded;

    var quiet = typeof options.quietZone === 'number' && options.quietZone >= 2
      ? Math.floor(options.quietZone)
      : 4;
    var darkColor = typeof options.darkColor === 'string' ? options.darkColor : '#000000';
    var lightColor = typeof options.lightColor === 'string' ? options.lightColor : '#FFFFFF';
    var total = encoded.size + (quiet * 2);
    var mat = encoded.matrix;
    var sz = encoded.size;
    var pathParts = [];

    for (var r = 0; r < sz; r++) {
      for (var c = 0; c < sz; c++) {
        if (mat[r][c]) {
          pathParts.push('M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z');
        }
      }
    }

    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total +
      '" shape-rendering="crispEdges" role="img" aria-label="QR Code">' +
      '<rect width="100%" height="100%" fill="' + lightColor + '"/>' +
      '<path d="' + pathParts.join('') + '" fill="' + darkColor + '"/></svg>';

    return {
      ok: true,
      version: encoded.version,
      size: encoded.size,
      mask: encoded.mask,
      svg: svg
    };
  }

  function renderQRToDataURL(text, opts) {
    var doc = root && root.document ? root.document : null;
    if (!doc || typeof doc.createElement !== 'function') {
      return { ok: false, error: 'document_unavailable' };
    }
    var canvas = doc.createElement('canvas');
    var res = renderQRToCanvas(canvas, text, opts);
    if (!res.ok) return res;
    try {
      return {
        ok: true,
        version: res.version,
        size: res.size,
        dataUrl: canvas.toDataURL('image/png')
      };
    } catch (_err) {
      return { ok: false, error: 'canvas_export_failed' };
    }
  }

  /* =========================================================================
   * 7. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 6..14)
   * ========================================================================= */

  return {
    CONSTANTS: Object.freeze({
      MIN_DURATION_SEC: MIN_DURATION_SEC,
      PIN_LENGTH: PIN_LENGTH,
      PIN_HASH_ROUNDS: PIN_HASH_ROUNDS,
      QR_MAX_BYTES: QR_MAX_BYTES,
      BLOB_SLICE_BYTES: BLOB_SLICE_BYTES
    }),

    sha256: {
      createHasher: createSha256Hasher,
      bytesSync: sha256BytesSync,
      stringSync: sha256StringSync,
      bytes: sha256Bytes,
      string: sha256String,
      blob: sha256Blob,
      verifyFileHash: verifyFileHash,
      computeReceiptHash: computeReceiptHash,
      computeProofReceiptHash: computeProofReceiptHash,
      canonicalStringify: canonicalStringify,
      utf8ToBytes: utf8ToBytes,
      bytesToHex: bytesToHex,
      hasWebCrypto: hasWebCryptoSha256
    },

    chunks: {
      buildChunks: buildChunks,
      verifyChunks: verifyChunks
    },

    pin: {
      validatePinFormat: validatePinFormat,
      generateSaltHex: generateSaltHex,
      hashPin: hashPin,
      verifyPin: verifyPin,
      attemptUnlock: attemptUnlock
    },

    sensitive: {
      scanSensitiveText: scanSensitiveText,
      scanRequestPayload: scanRequestPayload
    },

    qr: {
      encode: encodeQR,
      renderToCanvas: renderQRToCanvas,
      renderToSVG: renderQRToSVG,
      renderToDataURL: renderQRToDataURL
    },

    safeEqual: safeEqual
  };
}));
