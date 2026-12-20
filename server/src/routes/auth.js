import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { q } from '../db.js';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { isProd, encrypt, decrypt } from '../secrets.js';
import { issueSession, clearSession, issueMfa, readMfa, clearMfa, requireAuth, optionalAuth, publicUser, audit, ensureCsrf } from '../auth.js';
import { createVerifyToken, consumeVerifyToken, createRecoveryCodes, deleteRecoveryCodes, useRecoveryCode } from '../tokens.js';
import { sendMail, verifyTemplate, resetTemplate, appUrl, mailEnabled } from '../mail.js';
import { newSecret, otpauthUrl, qrDataUrl, verifyTotp } from '../totp.js';

const r = Router();
const password = z.string().min(8, 'Минимум 8 символов').max(128).refine((p) => /[A-Za-zА-Яа-я]/.test(p) && /\d/.test(p), 'Пароль должен содержать букву и цифру');
const name = z.string().trim().min(1).max(60);

const validate = (schema) => (req, res, next) => {
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'validation', message: p.error.issues[0].message, field: p.error.issues[0].path[0] });
  req.body = p.data; next();
};

const limiter = (n, message) => rateLimit({ windowMs: 15 * 60_000, limit: isProd ? n : n * 20, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip), message: { error: 'rate_limit', message } });
const codeLimiter = limiter(10, 'Слишком много попыток ввода кода. Попробуйте позже.');
const mailLimiter = limiter(5, 'Слишком много запросов письма. Попробуйте позже.');
/** Письмо подтверждения (Gmail SMTP). Сбой почты не прерывает регистрацию. */
// Сбой выдачи токена/почты не должен ломать регистрацию: пользователь создан, письмо можно запросить повторно.
const sendVerification = async (u) => { try { return await sendMail(u.email, verifyTemplate(`${appUrl()}/verify-email?token=${await createVerifyToken(u.id)}`)); } catch (e) { console.error('[verify]', e.code || e.message); return { sent: false, mode: 'error' }; } };

r.get('/csrf', (req, res) => res.json({ csrfToken: ensureCsrf(req, res) }));

r.post('/auth/register', validate(z.object({ email: z.string().trim().toLowerCase().email('Некорректный email').max(200), password, display_name: name })), async (req, res) => {
  const { email, password: pw, display_name } = req.body;
  // Без подтверждения email аккаунт не активируется; если письмо отправить нечем, не создаём «зависший» аккаунт.
  if (!mailEnabled()) return res.status(503).json({ error: 'mail_not_configured', message: 'Регистрация временно недоступна: отправка писем не настроена.' });
  const hash = await bcrypt.hash(pw, 12);
  try {
    // Аккаунт активируется только после перехода по ссылке из письма: сессию при регистрации не выдаём.
    const u = (await q('insert into users(email,password_hash,display_name,verification_required) values ($1,$2,$3,true) returning *', [email, hash, display_name])).rows[0];
    const mail = await sendVerification(u);
    if (!mail.sent) {
      // письмо не ушло: не оставляем «зависший» аккаунт, который нельзя подтвердить; email остаётся свободным для повторной попытки
      await q('delete from users where id=$1 and email_verified_at is null and verification_required', [u.id]);
      return res.status(503).json({ error: 'mail_failed', message: 'Не удалось отправить письмо подтверждения. Аккаунт не создан: проверьте адрес и попробуйте ещё раз чуть позже.' });
    }
    await audit({ ...req, ip: req.ip, user: u }, 'register', 'user', u.id);
    res.status(201).json({ verification_required: true, email: u.email, delivered: true });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'exists', message: 'Пользователь с таким email уже существует.' });
    throw e;
  }
});

r.post('/auth/login', validate(z.object({ email: z.string().trim().toLowerCase().email().max(200), password: z.string().min(1).max(128) })), async (req, res) => {
  const { email, password: pw } = req.body;
  const u = (await q('select * from users where email=$1', [email])).rows[0];
  const fail = () => res.status(401).json({ error: 'invalid', message: 'Неверный email или пароль.' });
  if (!u || !u.is_active) { await bcrypt.compare(pw, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi'); return fail(); }
  if (u.locked_until && u.locked_until > new Date()) return res.status(429).json({ error: 'locked', message: 'Слишком много неудачных попыток. Попробуйте позже.' });
  if (!(await bcrypt.compare(pw, u.password_hash))) {
    const n = u.failed_logins + 1;
    await q('update users set failed_logins=$2, locked_until=$3 where id=$1', [u.id, n >= 5 ? 0 : n, n >= 5 ? new Date(Date.now() + 15 * 60000) : null]);
    return fail();
  }
  if (u.verification_required && !u.email_verified_at) return res.status(403).json({ error: 'email_not_verified', message: 'Подтвердите email: мы отправили ссылку при регистрации.' });
  if (u.totp_enabled) { issueMfa(res, u); ensureCsrf(req, res); return res.json({ mfa_required: true }); }   // счётчик неудач сбрасывается только после верного кода
  await q('update users set failed_logins=0, locked_until=null, last_login_at=now() where id=$1', [u.id]);
  issueSession(res, u); ensureCsrf(req, res); req.user = u; await audit(req, 'login', 'user', u.id);
  res.json({ user: publicUser(u) });
});

// Выход отзывает все выданные этому пользователю JWT (на всех устройствах), а не только удаляет cookie.
r.post('/auth/logout', optionalAuth, async (req, res) => {
  if (req.user) await q('update users set session_version=session_version+1 where id=$1', [req.user.id]);
  clearSession(res); clearMfa(res); res.json({ ok: true });
});

r.get('/me', optionalAuth, (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));
r.patch('/me', requireAuth, validate(z.object({ display_name: name.optional(), theme_pref: z.enum(['system', 'light', 'dark']).optional(), locale: z.enum(['ru', 'ar']).optional() })), async (req, res) => {
  const { display_name, theme_pref, locale } = req.body;
  const u = (await q('update users set display_name=coalesce($2,display_name), theme_pref=coalesce($3,theme_pref), locale=coalesce($4,locale) where id=$1 returning *', [req.user.id, display_name, theme_pref, locale])).rows[0];
  res.json({ user: publicUser(u) });
});
r.post('/me/password', requireAuth, validate(z.object({ current: z.string().max(128), next: password })), async (req, res) => {
  const u = (await q('select password_hash from users where id=$1', [req.user.id])).rows[0];
  if (!(await bcrypt.compare(req.body.current, u.password_hash))) return res.status(400).json({ error: 'invalid', message: 'Текущий пароль неверен.' });
  const fresh = (await q('update users set password_hash=$2, session_version=session_version+1 where id=$1 returning id, session_version', [req.user.id, await bcrypt.hash(req.body.next, 12)])).rows[0];
  issueSession(res, fresh);   // остальные сессии отозваны, текущая продолжается
  await audit(req, 'password_change', 'user', req.user.id);
  res.json({ ok: true });
});
// ---------- подтверждение email
r.post('/auth/verify-email', validate(z.object({ token: z.string().max(200) })), async (req, res) => {
  const uid = await consumeVerifyToken(req.body.token);
  if (!uid) return res.status(400).json({ error: 'invalid_token', message: 'Ссылка недействительна или устарела. Запросите новое письмо.' });
  await q('update users set email_verified_at=coalesce(email_verified_at, now()) where id=$1', [uid]);
  res.json({ ok: true });
});
r.post('/auth/resend-verification', optionalAuth, mailLimiter, async (req, res) => {
  if (req.user) {
    if (req.user.email_verified_at) return res.json({ ok: true, already: true });
    const m = await sendVerification(req.user); return res.json({ ok: true, delivered: m.sent });
  }
  // без сессии (аккаунт ещё не активирован): ответ одинаковый, есть такой email или нет
  const email = z.string().trim().toLowerCase().email().max(200).safeParse(req.body?.email);
  if (!email.success) return res.status(400).json({ error: 'validation', field: 'email', message: 'Некорректный email' });
  const u = (await q('select id,email from users where email=$1 and is_active and email_verified_at is null', [email.data])).rows[0];
  if (u) await sendVerification(u);
  res.json({ ok: true });
});

// ---------- восстановление пароля (токен 30 мин, в БД только хэш, одноразовый; ответ не раскрывает, есть ли такой email)
const forgotLimiter = limiter(5, 'Слишком много запросов восстановления. Попробуйте позже.');
r.post('/auth/forgot-password', forgotLimiter, validate(z.object({ email: z.string().trim().toLowerCase().email('Некорректный email').max(200) })), async (req, res) => {
  // одинаково для любых адресов: не обещаем письмо, которое некуда отправить
  if (!mailEnabled()) return res.status(503).json({ error: 'mail_not_configured', message: 'Отправка писем пока не настроена. Обратитесь к администратору сайта.' });
  const u = (await q('select id,email,is_active from users where email=$1', [req.body.email])).rows[0];
  if (u?.is_active) {
    const token = await createVerifyToken(u.id, 30, 'reset_password');
    await sendMail(u.email, resetTemplate(`${appUrl()}/reset-password?token=${token}`));
    await audit({ ...req, user: { id: u.id } }, 'password_reset_requested', 'user', u.id);
  }
  res.json({ ok: true, message: 'Если такой аккаунт существует, мы отправили письмо со ссылкой для восстановления.' });
});
r.post('/auth/reset-password', codeLimiter, validate(z.object({ token: z.string().max(200), password, confirm: z.string().max(128) })), async (req, res) => {
  if (req.body.password !== req.body.confirm) return res.status(400).json({ error: 'validation', field: 'confirm', message: 'Пароли не совпадают.' });
  const uid = await consumeVerifyToken(req.body.token, 'reset_password');
  if (!uid) return res.status(400).json({ error: 'invalid_token', message: 'Ссылка недействительна или устарела. Запросите восстановление заново.' });
  // меняются только пароль и служебные поля; пользователь, профиль и все данные остаются прежними
  await q('update users set password_hash=$2, password_changed_at=now(), session_version=session_version+1, failed_logins=0, locked_until=null, email_verified_at=coalesce(email_verified_at, now()) where id=$1', [uid, await bcrypt.hash(req.body.password, 12)]);
  await q("update user_tokens set used_at=now() where user_id=$1 and kind='reset_password' and used_at is null", [uid]);
  await audit({ ...req, user: { id: uid } }, 'password_reset_done', 'user', uid);
  clearSession(res);
  res.json({ ok: true });
});

// ---------- 2FA (TOTP)
/** Второй шаг входа: код из приложения. Только после верного кода создаётся сессия. 5 неверных кодов -> блокировка на 15 минут. */
r.post('/auth/2fa/verify', codeLimiter, validate(z.object({ code: z.string().max(20) })), async (req, res) => {
  const m = readMfa(req); if (!m) return res.status(401).json({ error: 'mfa_expired', message: 'Время подтверждения истекло. Войдите заново.' });
  const u = (await q('select * from users where id=$1', [m.sub])).rows[0];
  if (!u || !u.is_active || !u.totp_enabled) return res.status(401).json({ error: 'mfa_expired', message: 'Войдите заново.' });
  if (u.locked_until && u.locked_until > new Date()) return res.status(429).json({ error: 'locked', message: 'Слишком много неверных кодов. Попробуйте через 15 минут.' });
  if (!(await secondFactor(u, req.body.code))) {
    const n = u.failed_logins + 1;
    await q('update users set failed_logins=$2, locked_until=$3 where id=$1', [u.id, n >= 5 ? 0 : n, n >= 5 ? new Date(Date.now() + 15 * 60000) : null]);
    return res.status(401).json({ error: 'invalid_code', message: 'Неверный код.' });
  }
  await q('update users set failed_logins=0, locked_until=null, last_login_at=now() where id=$1', [u.id]);
  clearMfa(res); issueSession(res, u); ensureCsrf(req, res); req.user = u; await audit(req, 'login', 'user', u.id);
  res.json({ user: publicUser(u) });
});
/** Второй фактор: код из приложения (повторно не принимается) или одноразовый резервный код. */
async function secondFactor(u, code) {
  const step = verifyTotp(decrypt(u.totp_secret_enc), code, u.totp_last_step);
  if (step) { await q('update users set totp_last_step=$2 where id=$1', [u.id, step]); return true; }
  return useRecoveryCode(u.id, code);
}
/** Проверка пароля и (если 2FA включена) текущего кода — для отключения 2FA и удаления аккаунта. */
async function reauth(userId, pw, code) {
  const u = (await q('select id, password_hash, totp_enabled, totp_secret_enc, totp_last_step from users where id=$1', [userId])).rows[0];
  if (!u || !pw || !(await bcrypt.compare(pw, u.password_hash))) return false;
  return u.totp_enabled ? secondFactor(u, code) : true;
}
r.post('/2fa/setup', requireAuth, codeLimiter, async (req, res) => {
  if (req.user.totp_enabled) return res.status(409).json({ error: 'exists', message: '2FA уже включена. Сначала отключите её.' });
  const secret = newSecret();
  await q('update users set totp_secret_enc=$2, totp_last_step=null where id=$1', [req.user.id, encrypt(secret)]);   // в БД — только в зашифрованном виде
  const url = otpauthUrl(secret, req.user.email);
  res.json({ qr: await qrDataUrl(url), manual_key: secret });   // показывается при настройке; позже API секрет не отдаёт
});
r.post('/2fa/enable', requireAuth, codeLimiter, validate(z.object({ code: z.string().max(10) })), async (req, res) => {
  const u = (await q('select totp_secret_enc, totp_enabled from users where id=$1', [req.user.id])).rows[0];
  if (u.totp_enabled) return res.status(409).json({ error: 'exists', message: '2FA уже включена.' });
  if (!u.totp_secret_enc) return res.status(400).json({ error: 'validation', message: 'Сначала начните настройку (QR-код).' });
  const step = verifyTotp(decrypt(u.totp_secret_enc), req.body.code);
  if (!step) return res.status(401).json({ error: 'invalid_code', message: 'Неверный код. Проверьте время на телефоне.' });
  await q('update users set totp_enabled=true, totp_last_step=$2 where id=$1', [req.user.id, step]);
  await audit(req, '2fa_enabled', 'user', req.user.id);
  res.json({ ok: true, recovery_codes: await createRecoveryCodes(req.user.id) });   // показываются один раз
});
r.post('/2fa/disable', requireAuth, codeLimiter, validate(z.object({ password: z.string().max(128), code: z.string().max(20).optional() })), async (req, res) => {
  if (!req.user.totp_enabled) return res.status(400).json({ error: 'validation', message: '2FA не включена.' });
  if (!(await reauth(req.user.id, req.body.password, req.body.code))) return res.status(401).json({ error: 'invalid', message: 'Неверный пароль или код.' });
  await q('update users set totp_enabled=false, totp_secret_enc=null, totp_last_step=null where id=$1', [req.user.id]);
  await deleteRecoveryCodes(req.user.id);
  await audit(req, '2fa_disabled', 'user', req.user.id); res.json({ ok: true });
});
/** Новый набор резервных кодов (прежние перестают действовать). */
r.post('/2fa/recovery-codes', requireAuth, codeLimiter, validate(z.object({ password: z.string().max(128), code: z.string().max(20) })), async (req, res) => {
  if (!req.user.totp_enabled) return res.status(400).json({ error: 'validation', message: '2FA не включена.' });
  if (!(await reauth(req.user.id, req.body.password, req.body.code))) return res.status(401).json({ error: 'invalid', message: 'Неверный пароль или код.' });
  await audit(req, '2fa_recovery_codes', 'user', req.user.id);
  res.json({ recovery_codes: await createRecoveryCodes(req.user.id) });
});

// ---------- удаление собственного аккаунта (CRUD: Delete). Прогресс, результаты, закладки, диалоги удаляются каскадно.
r.delete('/me', requireAuth, codeLimiter, validate(z.object({ password: z.string().max(128), code: z.string().max(20).optional() })), async (req, res) => {
  if (!(await reauth(req.user.id, req.body.password, req.body.code))) return res.status(401).json({ error: 'invalid', message: 'Неверный пароль или код.' });
  await audit(req, 'account_delete', 'user', req.user.id);
  await q('delete from users where id=$1', [req.user.id]);
  clearSession(res); res.json({ ok: true });
});
export default r;
