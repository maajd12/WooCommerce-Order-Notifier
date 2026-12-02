/* Shared WooCommerce API client.
 * Tries Basic auth (Authorization header) first; if the server rejects it
 * with 401 (e.g. Apache/FastCGI not forwarding the header), falls back to
 * OAuth 1.0a HMAC-SHA1, which authenticates via signed URL query params.
 */
(function () {
  'use strict';

  var VERSION = 'wc/v3';

  function oauthEnc(s) {
    return encodeURIComponent(s).replace(/[!'()*]/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }

  function strBytes(s) {
    return new TextEncoder().encode(s);
  }

  function rotl(x, n) {
    return ((x << n) | (x >>> (32 - n))) >>> 0;
  }

  function sha1Bytes(msg) {
    msg = msg instanceof Uint8Array ? msg : strBytes(String(msg));
    var bitLen = msg.length * 8;
    var total = ((msg.length + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(total);
    buf.set(msg);
    buf[msg.length] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
    dv.setUint32(total - 4, bitLen >>> 0);

    var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE,
        h3 = 0x10325476, h4 = 0xC3D2E1F0;
    var K = [0x5A827999, 0x6ED9EBA1, 0x8F1BBCDC, 0xCA62C1D6];
    var w = new Uint32Array(80);

    for (var off = 0; off < total; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (i = 16; i < 80; i++) {
        w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4;
      for (i = 0; i < 80; i++) {
        var f, k;
        if (i < 20) { f = (b & c) | (~b & d); k = K[0]; }
        else if (i < 40) { f = b ^ c ^ d; k = K[1]; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = K[2]; }
        else { f = b ^ c ^ d; k = K[3]; }
        var temp = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
        e = d; d = c; c = rotl(b, 30); b = a; a = temp;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    return new Uint8Array([
      (h0 >>> 24) & 255, (h0 >>> 16) & 255, (h0 >>> 8) & 255, h0 & 255,
      (h1 >>> 24) & 255, (h1 >>> 16) & 255, (h1 >>> 8) & 255, h1 & 255,
      (h2 >>> 24) & 255, (h2 >>> 16) & 255, (h2 >>> 8) & 255, h2 & 255,
      (h3 >>> 24) & 255, (h3 >>> 16) & 255, (h3 >>> 8) & 255, h3 & 255,
      (h4 >>> 24) & 255, (h4 >>> 16) & 255, (h4 >>> 8) & 255, h4 & 255
    ]);
  }

  function hmacSha1(keyBytes, msgBytes) {
    var block = 64;
    if (keyBytes.length > block) keyBytes = sha1Bytes(keyBytes);
    var key = new Uint8Array(block);
    key.set(keyBytes);
    var ipad = new Uint8Array(block), opad = new Uint8Array(block);
    for (var i = 0; i < block; i++) { ipad[i] = key[i] ^ 0x36; opad[i] = key[i] ^ 0x5c; }
    var inner = new Uint8Array(block + msgBytes.length);
    inner.set(ipad); inner.set(msgBytes, block);
    var innerHash = sha1Bytes(inner);
    var outer = new Uint8Array(block + innerHash.length);
    outer.set(opad); outer.set(innerHash, block);
    return sha1Bytes(outer);
  }

  function b64(bytes) {
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    var out = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
      var n = (b0 << 16) | ((b1 === undefined ? 0 : b1) << 8) | (b2 === undefined ? 0 : b2);
      out += chars[(n >>> 18) & 63] + chars[(n >>> 12) & 63] +
        (b1 === undefined ? '=' : chars[(n >>> 6) & 63]) +
        (b2 === undefined ? '=' : chars[n & 63]);
    }
    return out;
  }

  function buildOAuthUrl(fullUrl, consumerKey, consumerSecret) {
    var url = new URL(fullUrl);
    var oauth = {
      oauth_consumer_key: consumerKey,
      oauth_nonce: Math.random().toString(36).slice(2) + Date.now().toString(36),
      oauth_signature_method: 'HMAC-SHA1',
      oauth_timestamp: String(Math.floor(Date.now() / 1000))
    };

    var params = {};
    url.searchParams.forEach(function (v, k) { params[k] = v; });
    for (var k in oauth) if (Object.prototype.hasOwnProperty.call(oauth, k)) params[k] = oauth[k];

    var sortedKeys = Object.keys(params).sort();
    var paramStr = sortedKeys
      .map(function (k) { return oauthEnc(k) + '=' + oauthEnc(params[k]); })
      .join('&');

    var path = url.origin + url.pathname;
    var baseString = 'GET&' + oauthEnc(path) + '&' + oauthEnc(paramStr);
    var signingKey = oauthEnc(consumerSecret) + '&';
    var sig = b64(hmacSha1(strBytes(signingKey), strBytes(baseString)));

    oauth.oauth_signature = sig;
    for (var k2 in oauth) if (Object.prototype.hasOwnProperty.call(oauth, k2)) {
      url.searchParams.set(k2, oauth[k2]);
    }
    return url.toString();
  }

  function wcApiRequest(config, path, params) {
    params = params || {};
    var base = (config.storeUrl || '').replace(/\/+$/, '');
    var qs = new URLSearchParams(params).toString();
    var url = base + '/wp-json/' + VERSION + '/' + path + (qs ? '?' + qs : '');
    var basic = 'Basic ' + btoa(config.consumerKey + ':' + config.consumerSecret);

    var attemptBasic = function () {
      return fetch(url, { headers: { Authorization: basic } });
    };
    var attemptOAuth = function () {
      return fetch(buildOAuthUrl(url, config.consumerKey, config.consumerSecret));
    };

    return attemptBasic().then(function (res) {
      if (res.status === 401) return attemptOAuth();
      return res;
    });
  }

  globalThis.wcApiRequest = wcApiRequest;
  globalThis.buildOAuthUrl = buildOAuthUrl;
})();