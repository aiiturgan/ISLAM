// TOTP по RFC 6238 (HMAC-SHA1, 6 цифр, шаг 30 с) — совместим с Google/Microsoft Authenticator.
import crypto from 'node:crypto';
import QRCode from 'qrcode';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; }
function unbase32(s) { let bits = ''; for (const c of s.toUpperCase()) { const i = B32.indexOf(c); if (i < 0) throw new Error('bad base32'); bits += i.toString(2).padStart(5, '0'); } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); }

export const newSecret = () => base32(crypto.randomBytes(20));
export function hotp(secret, counter) {
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', unbase32(secret)).update(buf).digest(); const o = h[h.length - 1] & 15;
  return String(((h[o] & 0x7f) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1_000_000).padStart(6, '0');
}
export const stepNow = (t = Date.now()) => Math.floor(t / 30000);
/** Номер шага при успехе (его запоминают, чтобы код нельзя было использовать повторно) или null. Окно ±1 шаг. */
export function verifyTotp(secret, code, lastStep = null, t = Date.now()) {
  if (!/^\d{6}$/.test(String(code || '').trim())) return null;
  for (const d of [0, -1, 1]) {
    const step = stepNow(t) + d;
    if (lastStep != null && step <= Number(lastStep)) continue;
    if (crypto.timingSafeEqual(Buffer.from(hotp(secret, step)), Buffer.from(String(code).trim()))) return step;
  }
  return null;
}
export const otpauthUrl = (secret, email) => `otpauth://totp/HUDA:${encodeURIComponent(email)}?secret=${secret}&issuer=HUDA&algorithm=SHA1&digits=6&period=30`;
export const qrDataUrl = (url) => QRCode.toDataURL(url, { margin: 1, width: 240 });
