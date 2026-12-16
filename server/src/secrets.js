// Секреты приложения. JWT_SECRET обязателен в production; в разработке создаётся файл .dev-secret (в .gitignore).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, databaseUrl } from './db.js';

export const isProd = process.env.NODE_ENV === 'production';
let _s;
export function jwtSecret() {
  if (_s) return _s;
  if (process.env.JWT_SECRET) return (_s = process.env.JWT_SECRET);
  // только Vercel Preview без своего JWT_SECRET: ключ выводится из секретной строки подключения к Preview-базе
  if (process.env.VERCEL_ENV === 'preview' && databaseUrl()) return (_s = crypto.createHmac('sha256', databaseUrl()).update('huda-preview-jwt').digest('hex'));
  if (isProd) throw new Error('JWT_SECRET обязателен в production');
  const f = path.join(ROOT, '.dev-secret');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('hex'));
  return (_s = fs.readFileSync(f, 'utf8'));
}
// Секрет TOTP хранится в БД только в зашифрованном виде (AES-256-GCM). Ключ: TOTP_ENC_KEY, иначе производный от JWT_SECRET.
const key = () => crypto.createHash('sha256').update('huda-totp:' + (process.env.TOTP_ENC_KEY || jwtSecret())).digest();
export function encrypt(plain) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString('base64')).join('.');
}
export function decrypt(blob) {
  const [iv, tag, ct] = blob.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}
