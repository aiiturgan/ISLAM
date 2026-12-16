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

// Резервные коды 2FA: одноразовые, в БД только SHA-256 (вместе с user_id).
const recoveryHash = (userId, code) => sha256(`${userId}:${String(code).toLowerCase().replace(/[^0-9a-f]/g, '')}`);
export async function createRecoveryCodes(userId, count = 10) {
  const codes = Array.from({ length: count }, () => crypto.randomBytes(5).toString('hex').replace(/^(.{5})/, '$1-'));
  await deleteRecoveryCodes(userId);
  for (const c of codes) await q("insert into user_tokens(user_id,kind,token_hash,expires_at) values ($1,'recovery_code',$2, now() + interval '100 years')", [userId, recoveryHash(userId, c)]);
  return codes;
}
export const deleteRecoveryCodes = (userId) => q("delete from user_tokens where user_id=$1 and kind='recovery_code'", [userId]);
export async function useRecoveryCode(userId, code) {
  if (!/^[0-9a-f]{5}-?[0-9a-f]{5}$/i.test(String(code || '').trim())) return false;
  const r = await q("update user_tokens set used_at=now() where user_id=$1 and kind='recovery_code' and token_hash=$2 and used_at is null returning id", [userId, recoveryHash(userId, code)]);
  return r.rowCount === 1;
}
