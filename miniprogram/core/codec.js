/* 纯 JS UTF-8 Base64：不依赖 btoa/atob/unescape，兼容微信老内核与中文 / 音标往返 */
'use strict';

var ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
var LOOK = {};
for (var i = 0; i < ALPHA.length; i++) LOOK[ALPHA.charAt(i)] = i;

function utf8Bytes(str) {
  var out = [], i = 0, c, cp;
  while (i < str.length) {
    c = str.charCodeAt(i++);
    if (c < 0x80) { out.push(c); continue; }
    if (c >= 0xD800 && c <= 0xDBFF && i < str.length) {
      var lo = str.charCodeAt(i);
      if (lo >= 0xDC00 && lo <= 0xDFFF) { i++; cp = 0x10000 + ((c - 0xD800) << 10) + (lo - 0xDC00); }
      else cp = c;
    } else cp = c;
    if (cp < 0x800) {
      out.push(0xC0 | (cp >> 6), 0x80 | (cp & 0x3F));
    } else if (cp < 0x10000) {
      out.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
    } else {
      out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
    }
  }
  return out;
}

function bytesUtf8(bytes) {
  var out = '', i = 0, b, cp;
  while (i < bytes.length) {
    b = bytes[i++];
    if (b < 0x80) { out += String.fromCharCode(b); continue; }
    if ((b & 0xE0) === 0xC0 && i < bytes.length) {
      cp = ((b & 0x1F) << 6) | (bytes[i++] & 0x3F);
    } else if ((b & 0xF0) === 0xE0 && i + 1 < bytes.length) {
      cp = ((b & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
    } else if ((b & 0xF8) === 0xF0 && i + 2 < bytes.length) {
      cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
      cp -= 0x10000;
      out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      continue;
    } else cp = 0xFFFD;
    out += String.fromCharCode(cp);
  }
  return out;
}

function encode(str) {
  var bytes = utf8Bytes(String(str)), out = '', i;
  for (i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    out += ALPHA.charAt(b0 >> 2);
    out += ALPHA.charAt(((b0 & 3) << 4) | ((b1 === undefined ? 0 : b1) >> 4));
    out += (b1 === undefined) ? '=' : ALPHA.charAt(((b1 & 15) << 2) | ((b2 === undefined ? 0 : b2) >> 6));
    out += (b2 === undefined) ? '=' : ALPHA.charAt(b2 & 63);
  }
  return out;
}

function decode(b64) {
  var str = String(b64).replace(/[^A-Za-z0-9+/=]/g, ''), bytes = [], i;
  for (i = 0; i < str.length; i += 4) {
    var c0 = LOOK[str.charAt(i)], c1 = LOOK[str.charAt(i + 1)];
    var c2 = str.charAt(i + 2) === '=' ? -1 : LOOK[str.charAt(i + 2)];
    var c3 = str.charAt(i + 3) === '=' ? -1 : LOOK[str.charAt(i + 3)];
    if (c0 === undefined || c1 === undefined) break;
    bytes.push(((c0 << 2) | (c1 >> 4)) & 0xFF);
    if (c2 >= 0) bytes.push((((c1 & 15) << 4) | (c2 >> 2)) & 0xFF);
    if (c3 >= 0) bytes.push((((c2 & 3) << 6) | c3) & 0xFF);
  }
  return bytesUtf8(bytes);
}

module.exports = { encode: encode, decode: decode };
