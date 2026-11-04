import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { q } from '../db.js';
import { issueSession, clearSession, requireAuth, optionalAuth, publicUser, audit, ensureCsrf } from '../auth.js';

const r = Router();
const password = z.string().min(8, 'Минимум 8 символов').max(128).refine((p) => /[A-Za-zА-Яа-я]/.test(p) && /\d/.test(p), 'Пароль должен содержать букву и цифру');
const name = z.string().trim().min(1).max(60);

const validate = (schema) => (req, res, next) => {
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'validation', message: p.error.issues[0].message, field: p.error.issues[0].path[0] });
  req.body = p.data; next();
};

r.get('/csrf', (req, res) => res.json({ csrfToken: ensureCsrf(req, res) }));

r.post('/auth/register', validate(z.object({ email: z.string().trim().toLowerCase().email('Некорректный email').max(200), password, display_name: name })), async (req, res) => {
  const { email, password: pw, display_name } = req.body;
  const hash = await bcrypt.hash(pw, 12);
  try {
    const u = (await q('insert into users(email,password_hash,display_name) values ($1,$2,$3) returning *', [email, hash, display_name])).rows[0];
    issueSession(res, u); ensureCsrf(req, res);
    req.user = u; await audit(req, 'register', 'user', u.id);
    res.status(201).json({ user: publicUser(u) });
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
  await q('update users set failed_logins=0, locked_until=null, last_login_at=now() where id=$1', [u.id]);
  issueSession(res, u); ensureCsrf(req, res); req.user = u; await audit(req, 'login', 'user', u.id);
  res.json({ user: publicUser(u) });
});

r.post('/auth/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });

r.get('/me', optionalAuth, (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));
r.patch('/me', requireAuth, validate(z.object({ display_name: name.optional(), theme_pref: z.enum(['system', 'light', 'dark']).optional(), locale: z.enum(['ru', 'ar']).optional() })), async (req, res) => {
  const { display_name, theme_pref, locale } = req.body;
  const u = (await q('update users set display_name=coalesce($2,display_name), theme_pref=coalesce($3,theme_pref), locale=coalesce($4,locale) where id=$1 returning *', [req.user.id, display_name, theme_pref, locale])).rows[0];
  res.json({ user: publicUser(u) });
});
r.post('/me/password', requireAuth, validate(z.object({ current: z.string().max(128), next: password })), async (req, res) => {
  const u = (await q('select password_hash from users where id=$1', [req.user.id])).rows[0];
  if (!(await bcrypt.compare(req.body.current, u.password_hash))) return res.status(400).json({ error: 'invalid', message: 'Текущий пароль неверен.' });
  await q('update users set password_hash=$2 where id=$1', [req.user.id, await bcrypt.hash(req.body.next, 12)]);
  await audit(req, 'password_change', 'user', req.user.id);
  res.json({ ok: true });
});
export default r;
