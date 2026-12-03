// Одноразовый токен подтверждения email: в письмо уходит случайное значение, в БД — только SHA-256 хэш.
import crypto from 'node:crypto';
import { q } from './db.js';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function createVerifyToken(userId, ttlMinutes = 24 * 60, kind = 'verify_email') {
  const token = crypto.randomBytes(32).toString('base64url');
  await q("update user_tokens set used_at=now() where user_id=$1 and kind=$2 and used_at is null", [userId, kind]);   // прежние ссылки аннулируются
  await q("insert into user_tokens(user_id,kind,token_hash,expires_at) values ($1,$4,$2, now() + $3 * interval '1 minute')", [userId, sha256(token), ttlMinutes, kind]);
  return token;
}
/** Атомарно «сжигает» токен: вернёт user_id один раз и только пока токен не истёк. */
export async function consumeVerifyToken(token, kind = 'verify_email') {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  const r = await q("update user_tokens set used_at=now() where token_hash=$1 and kind=$2 and used_at is null and expires_at>now() returning user_id", [sha256(token), kind]);
  return r.rows[0]?.user_id || null;
}
