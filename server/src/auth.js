import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { q } from './db.js';
import { jwtSecret as S, isProd } from './secrets.js';

const COOKIE = 'huda_session', CSRF = 'huda_csrf', MAXAGE = 7 * 24 * 3600 * 1000;
// Secure-cookie по умолчанию в production (нужен HTTPS). Для работы по http (локальный Docker) задайте COOKIE_SECURE=false, иначе браузер не сохранит сессию.
const cookieSecure = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProd;
const baseCookie = { sameSite: 'lax', secure: cookieSecure, path: '/' };
const MFA = 'huda_mfa';

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id, sv: user.session_version || 0 }, S(), { expiresIn: '7d' });
  res.cookie(COOKIE, token, { ...baseCookie, httpOnly: true, maxAge: MAXAGE });
}
export const clearSession = (res) => res.clearCookie(COOKIE, baseCookie);

/** Пароль принят, но второй фактор ещё нет: выдаётся короткоживущий cookie (5 мин), НЕ дающий доступа к API. Сессия создаётся только после кода TOTP. */
export const issueMfa = (res, user) => res.cookie(MFA, jwt.sign({ sub: user.id, purpose: 'mfa' }, S(), { expiresIn: '5m' }), { ...baseCookie, httpOnly: true, maxAge: 5 * 60 * 1000 });
export function readMfa(req) {
  const t = req.cookies[MFA]; if (!t) return null;
  try { const p = jwt.verify(t, S()); return p.purpose === 'mfa' ? p : null; } catch { return null; }
}
export const clearMfa = (res) => res.clearCookie(MFA, baseCookie);

export function ensureCsrf(req, res) {
  let t = req.cookies[CSRF];
  if (!t) { t = crypto.randomBytes(24).toString('hex'); res.cookie(CSRF, t, { ...baseCookie, httpOnly: false, maxAge: MAXAGE }); }
  return t;
}
/** CSRF (double submit cookie): для небезопасных методов заголовок X-CSRF-Token должен совпадать с cookie. */
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const c = req.cookies[CSRF], h = req.get('x-csrf-token');
  if (!c || !h || c.length !== h.length || !crypto.timingSafeEqual(Buffer.from(c), Buffer.from(h))) return res.status(403).json({ error: 'csrf', message: 'Недействительный CSRF-токен. Обновите страницу.' });
  next();
}

async function loadUser(req) {
  const t = req.cookies[COOKIE]; if (!t) return null;
  try {
    const { sub, iat, sv = 0, purpose } = jwt.verify(t, S());
    if (purpose) return null;   // служебные токены (второй шаг 2FA) не являются сессией
    const r = await q('select id,email,display_name,role,locale,theme_pref,is_active,created_at,email_verified_at,totp_enabled,password_changed_at,verification_required,session_version from users where id=$1', [sub]);
    const u = r.rows[0];
    if (u?.password_changed_at && iat <= Math.floor(new Date(u.password_changed_at).getTime() / 1000)) return null;   // сессия выдана до смены/сброса пароля
    if (!u?.is_active || sv !== u.session_version) return null;   // сессия отозвана выходом или сменой пароля
    return u.verification_required && !u.email_verified_at ? null : u;
  } catch { return null; }
}
export async function optionalAuth(req, res, next) { req.user = await loadUser(req); next(); }
export async function requireAuth(req, res, next) {
  req.user = await loadUser(req);
  if (!req.user) return res.status(401).json({ error: 'unauthorized', message: 'Войдите в аккаунт.' });
  next();
}
export const requireRole = (...roles) => async (req, res, next) => {
  req.user ||= await loadUser(req);
  if (!req.user) return res.status(401).json({ error: 'unauthorized', message: 'Войдите в аккаунт.' });
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'forbidden', message: 'Недостаточно прав.' });
  next();
};
export async function audit(req, action, entity, entityId, details) {
  try { await q('insert into audit_log(user_id,action,entity,entity_id,details,ip) values ($1,$2,$3,$4,$5,$6)', [req.user?.id || null, action, entity || null, entityId || null, details ? JSON.stringify(details) : null, req.ip]); } catch (e) { console.error('audit', e.message); }
}
export const publicUser = (u) => ({ id: u.id, email: u.email, display_name: u.display_name, role: u.role, locale: u.locale, theme_pref: u.theme_pref, email_verified: !!u.email_verified_at, totp_enabled: !!u.totp_enabled });
