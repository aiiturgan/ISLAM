import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { q, ROOT } from './db.js';

const isProd = process.env.NODE_ENV === 'production';

function secret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (isProd) throw new Error('JWT_SECRET обязателен в production');
  const f = path.join(ROOT, '.dev-secret');           // только для локальной разработки, файл в .gitignore
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('hex'));
  return fs.readFileSync(f, 'utf8');
}
let _secret; const S = () => (_secret ||= secret());

const COOKIE = 'huda_session', CSRF = 'huda_csrf', MAXAGE = 7 * 24 * 3600 * 1000;
const baseCookie = { sameSite: 'lax', secure: isProd, path: '/' };

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id }, S(), { expiresIn: '7d' });
  res.cookie(COOKIE, token, { ...baseCookie, httpOnly: true, maxAge: MAXAGE });
}
export const clearSession = (res) => res.clearCookie(COOKIE, baseCookie);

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
    const { sub } = jwt.verify(t, S());
    const r = await q('select id,email,display_name,role,locale,theme_pref,is_active,created_at from users where id=$1', [sub]);
    return r.rows[0]?.is_active ? r.rows[0] : null;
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
export const publicUser = (u) => ({ id: u.id, email: u.email, display_name: u.display_name, role: u.role, locale: u.locale, theme_pref: u.theme_pref });
