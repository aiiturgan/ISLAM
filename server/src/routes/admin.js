import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { requireRole, audit } from '../auth.js';
import { importAll, rebuildChunks } from '../importer.js';
import { wrap } from './content.js';

const r = Router();
const staff = requireRole('admin', 'editor');
const adminOnly = requireRole('admin');
const bad = (res, m) => res.status(400).json({ error: 'validation', message: m });
const STATUS = z.enum(['draft', 'review_required', 'verified', 'published']);

r.get('/admin/stats', staff, wrap(async (req, res) => {
  const one = async (s) => (await q(s)).rows[0].n;
  const byStatus = async (t) => Object.fromEntries((await q(`select verification_status s, count(*)::int n from ${t} group by 1`)).rows.map((x) => [x.s, x.n]));
  res.json({
    users: await one('select count(*)::int n from users'), users_week: await one("select count(*)::int n from users where created_at > now()-interval '7 days'"),
    lessons: await one('select count(*)::int n from lessons'), quiz_results: await one('select count(*)::int n from quiz_results'),
    chats: await one('select count(*)::int n from chat_messages where role=\'user\''), completed: await one('select count(*)::int n from user_progress where completed'),
    status: { lessons: await byStatus('lessons'), hadiths: await byStatus('hadiths'), duas: await byStatus('duas'), rulings: await byStatus('fiqh_rulings') },
  });
}));

// ---- пользователи и роли (только admin)
r.get('/admin/users', adminOnly, wrap(async (req, res) => {
  const term = `%${String(req.query.q || '').slice(0, 60)}%`;
  res.json({ users: (await q('select id,email,display_name,role,is_active,created_at,last_login_at from users where email ilike $1 or coalesce(display_name,\'\') ilike $1 order by created_at desc limit 200', [term])).rows });
}));
r.patch('/admin/users/:id', adminOnly, wrap(async (req, res) => {
  const p = z.object({ role: z.enum(['user', 'editor', 'admin']).optional(), is_active: z.boolean().optional() }).safeParse(req.body);
  if (!p.success) return bad(res, 'Некорректные данные.');
  if (req.params.id === req.user.id && (p.data.role && p.data.role !== 'admin' || p.data.is_active === false)) return bad(res, 'Нельзя понизить или заблокировать самого себя.');
  const u = (await q('update users set role=coalesce($2,role), is_active=coalesce($3,is_active) where id=$1 returning id,email,role,is_active', [req.params.id, p.data.role, p.data.is_active])).rows[0];
  if (!u) return res.status(404).json({ error: 'not_found', message: 'Пользователь не найден.' });
  await audit(req, 'user_update', 'user', u.id, p.data); res.json({ user: u });
}));

// ---- модули и уроки
r.get('/admin/modules', staff, wrap(async (req, res) => res.json({ modules: (await q('select * from modules order by position')).rows })));
r.patch('/admin/modules/:id', staff, wrap(async (req, res) => {
  const p = z.object({ title: z.string().min(1).max(200).optional(), description: z.string().max(500).optional(), published: z.boolean().optional() }).safeParse(req.body);
  if (!p.success) return bad(res, 'Некорректные данные.');
  const m = (await q('update modules set title=coalesce($2,title), description=coalesce($3,description), published=coalesce($4,published), updated_at=now() where id=$1 returning *', [req.params.id, p.data.title, p.data.description, p.data.published])).rows[0];
  if (!m) return res.status(404).json({ error: 'not_found', message: 'Модуль не найден.' });
  await audit(req, 'module_update', 'module', m.id, p.data); res.json({ module: m });
}));
r.get('/admin/lessons', staff, wrap(async (req, res) => res.json({ lessons: (await q('select id,module_id,position,title,verification_status,published,updated_at from lessons where ($1::text is null or module_id=$1) order by module_id, position', [req.query.module || null])).rows })));
r.get('/admin/lessons/:id', staff, wrap(async (req, res) => {
  const l = (await q('select * from lessons where id=$1', [req.params.id])).rows[0];
  if (!l) return res.status(404).json({ error: 'not_found', message: 'Урок не найден.' });
  res.json({ lesson: l, quiz: (await q('select position, question, options, correct_index, explanation from quiz_questions where lesson_id=$1 order by position', [l.id])).rows });
}));

const quizItem = z.object({ question: z.string().min(1).max(500), options: z.array(z.string().min(1).max(300)).min(2).max(6), correct_index: z.number().int().min(0).max(5), explanation: z.string().max(600).nullish() })
  .refine((x) => x.correct_index < x.options.length, 'correct_index вне диапазона');
const lessonSchema = z.object({
  id: z.string().regex(/^[a-z0-9_.-]{3,60}$/i, 'id: латиница, цифры, . _ -'), module_id: z.string().min(1), position: z.number().int().min(1).max(200).default(50),
  title: z.string().min(1).max(200), goal: z.string().max(500).nullish(), audience: z.string().max(100).nullish(), body: z.record(z.any()).default({}),
  published: z.boolean().default(true), quiz: z.array(quizItem).max(30).default([]),
});
async function saveQuiz(lessonId, quiz) {
  await q('delete from quiz_questions where lesson_id=$1', [lessonId]);
  for (const [i, x] of quiz.entries()) await q('insert into quiz_questions(lesson_id,position,question,options,correct_index,explanation) values ($1,$2,$3,$4,$5,$6)', [lessonId, i + 1, x.question, JSON.stringify(x.options), x.correct_index, x.explanation || null]);
}
r.post('/admin/lessons', staff, wrap(async (req, res) => {
  const p = lessonSchema.safeParse(req.body); if (!p.success) return bad(res, p.error.issues[0].message);
  const d = p.data;
  try {
    await q(`insert into lessons(id,module_id,position,title,goal,audience,body,verification_status,published) values ($1,$2,$3,$4,$5,$6,$7,'draft',$8)`, [d.id, d.module_id, d.position, d.title, d.goal, d.audience, JSON.stringify(d.body), d.published]);
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'exists', message: 'Урок с таким id уже существует.' }); if (e.code === '23503') return bad(res, 'Модуль не найден.'); throw e; }
  await saveQuiz(d.id, d.quiz); await audit(req, 'lesson_create', 'lesson', d.id); rebuildChunks().catch(console.error);
  res.status(201).json({ ok: true });
}));
r.put('/admin/lessons/:id', staff, wrap(async (req, res) => {
  const p = lessonSchema.omit({ id: true }).safeParse(req.body); if (!p.success) return bad(res, p.error.issues[0].message);
  const d = p.data;
  // правка содержимого возвращает материал на проверку: статус не сохраняется как verified/published
  const u = await q(`update lessons set module_id=$2, position=$3, title=$4, goal=$5, audience=$6, body=$7, published=$8, updated_at=now(),
      verification_status = case when verification_status in ('verified','published') then 'review_required' else verification_status end where id=$1 returning id`,
    [req.params.id, d.module_id, d.position, d.title, d.goal, d.audience, JSON.stringify(d.body), d.published]);
  if (!u.rowCount) return res.status(404).json({ error: 'not_found', message: 'Урок не найден.' });
  await saveQuiz(req.params.id, d.quiz); await audit(req, 'lesson_update', 'lesson', req.params.id); rebuildChunks().catch(console.error);
  res.json({ ok: true });
}));
r.delete('/admin/lessons/:id', adminOnly, wrap(async (req, res) => {
  const d = await q('delete from lessons where id=$1', [req.params.id]);
  if (!d.rowCount) return res.status(404).json({ error: 'not_found', message: 'Урок не найден.' });
  await audit(req, 'lesson_delete', 'lesson', req.params.id); rebuildChunks().catch(console.error); res.json({ ok: true });
}));

// ---- статусы проверки (verified/published ставит только admin — человек-редактор)
const ENT = { lesson: 'lessons', hadith: 'hadiths', dua: 'duas', ruling: 'fiqh_rulings', module: 'modules', verse: 'quran_verses' };
r.get('/admin/review', staff, wrap(async (req, res) => {
  const t = ENT[req.query.entity] || 'lessons';
  const title = { lessons: 'title', hadiths: "collection||' №'||hadith_number", duas: 'category', fiqh_rulings: 'coalesce(topic, id)', modules: 'title', quran_verses: "id" }[t];
  const st = req.query.status && STATUS.safeParse(req.query.status).success ? req.query.status : null;
  res.json({ items: (await q(`select id, ${title} as title, verification_status from ${t} where ($1::text is null or verification_status=$1) order by id limit 300`, [st])).rows });
}));
r.post('/admin/status', staff, wrap(async (req, res) => {
  const p = z.object({ entity: z.enum(Object.keys(ENT)), id: z.string().min(1), status: STATUS, notes: z.string().max(500).optional() }).safeParse(req.body);
  if (!p.success) return bad(res, 'Некорректные данные.');
  const { entity, id, status, notes } = p.data;
  if (['verified', 'published'].includes(status) && req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden', message: 'Присваивать статусы verified/published может только администратор.' });
  if (['verified', 'published'].includes(status) && !notes) return bad(res, 'Для verified/published укажите примечание: кто и по каким источникам проверил.');
  const t = ENT[entity]; const old = (await q(`select verification_status s from ${t} where id=${t === 'quran_verses' ? '$1' : '$1'}`, [id])).rows[0];
  if (!old) return res.status(404).json({ error: 'not_found', message: 'Запись не найдена.' });
  const hasDate = ['lessons', 'hadiths'].includes(t);
  await q(`update ${t} set verification_status=$2 ${hasDate ? ', last_verified_at = case when $2 in (\'verified\',\'published\') then current_date else last_verified_at end' : ''} where id=$1`, [id, status]);
  await q('insert into content_reviews(entity_type,entity_id,from_status,to_status,reviewer_id,notes) values ($1,$2,$3,$4,$5,$6)', [entity, id, old.s, status, req.user.id, notes || null]);
  await audit(req, 'status_change', entity, id, { from: old.s, to: status });
  rebuildChunks().catch(console.error);
  res.json({ ok: true, from: old.s, to: status });
}));
r.get('/admin/reviews', staff, wrap(async (req, res) => res.json({ reviews: (await q('select cr.*, u.email from content_reviews cr left join users u on u.id=cr.reviewer_id order by reviewed_at desc limit 100')).rows })));

// ---- импорт JSON (только уроки) и пересев из content/
r.post('/admin/import', adminOnly, wrap(async (req, res) => {
  const p = z.object({ lessons: z.array(lessonSchema).min(1).max(100) }).safeParse(req.body);
  if (!p.success) return bad(res, `${p.error.issues[0].path.join('.')}: ${p.error.issues[0].message}`);
  let n = 0;
  for (const d of p.data.lessons) {
    const ok = await q(`insert into lessons(id,module_id,position,title,goal,audience,body,verification_status,published) values ($1,$2,$3,$4,$5,$6,$7,'draft',$8) on conflict (id) do nothing`, [d.id, d.module_id, d.position, d.title, d.goal, d.audience, JSON.stringify(d.body), d.published]).catch(() => null);
    if (ok?.rowCount) { await saveQuiz(d.id, d.quiz); n++; }
  }
  await audit(req, 'import_json', 'lesson', null, { imported: n, total: p.data.lessons.length }); rebuildChunks().catch(console.error);
  res.json({ imported: n, skipped: p.data.lessons.length - n });
}));
r.post('/admin/reseed', adminOnly, wrap(async (req, res) => { const rep = await importAll({}); await audit(req, 'reseed', null, null, rep); res.json({ report: rep }); }));

r.get('/admin/audit', adminOnly, wrap(async (req, res) => res.json({ log: (await q('select a.id, a.action, a.entity, a.entity_id, a.details, a.ip, a.created_at, u.email from audit_log a left join users u on u.id=a.user_id order by a.id desc limit 150')).rows })));

r.get('/admin/settings/ai', adminOnly, wrap(async (req, res) => {
  const v = (await q("select value from settings where key='ai'")).rows[0].value;
  res.json({ settings: v, api_key_configured: !!(process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY), provider: process.env.GEMINI_API_KEY ? 'gemini' : process.env.ANTHROPIC_API_KEY ? 'anthropic' : null, env_model_override: process.env.AI_MODEL || null });
}));
r.put('/admin/settings/ai', adminOnly, wrap(async (req, res) => {
  const p = z.object({ enabled: z.boolean(), model: z.string().min(3).max(80), min_status: STATUS, max_tokens: z.number().int().min(200).max(4000) }).safeParse(req.body);
  if (!p.success) return bad(res, 'Некорректные настройки.');
  await q("update settings set value=$1, updated_at=now() where key='ai'", [JSON.stringify(p.data)]);
  await audit(req, 'settings_ai', 'settings', 'ai', p.data); res.json({ ok: true });
}));
export default r;
