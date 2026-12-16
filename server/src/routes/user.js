import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { requireAuth } from '../auth.js';
import { wrap } from './content.js';

const r = Router();
r.use(requireAuth);   // все маршруты ниже — только для владельца данных (везде WHERE user_id = req.user.id)

r.get('/progress', wrap(async (req, res) => {
  const uid = req.user.id;
  const total = (await q('select count(*)::int n from lessons where published and position<99')).rows[0].n;
  const done = (await q('select count(*)::int n from user_progress p join lessons l on l.id=p.lesson_id where p.user_id=$1 and p.completed and l.position<99', [uid])).rows[0].n;
  const byModule = (await q(`select m.id, m.title, m.position,
      (select count(*)::int from lessons l where l.module_id=m.id and l.published and l.position<99) total,
      (select count(*)::int from user_progress p join lessons l on l.id=p.lesson_id where l.module_id=m.id and p.user_id=$1 and p.completed and l.position<99) done
    from modules m where m.kind in ('lessons') order by m.position`, [uid])).rows;
  const results = (await q(`select qr.id, qr.lesson_id, l.title, qr.score, qr.total, qr.created_at from quiz_results qr join lessons l on l.id=qr.lesson_id where qr.user_id=$1 order by qr.created_at desc limit 20`, [uid])).rows;
  const last = (await q(`select l.id, l.title, m.title as module_title from user_progress p join lessons l on l.id=p.lesson_id join modules m on m.id=l.module_id where p.user_id=$1 order by p.last_viewed_at desc limit 1`, [uid])).rows[0] || null;
  const next = (await q(`select l.id, l.title, m.title as module_title from lessons l join modules m on m.id=l.module_id left join user_progress p on p.lesson_id=l.id and p.user_id=$1
      where l.published and l.position<99 and m.kind='lessons' and coalesce(p.completed,false)=false order by m.position, l.position limit 1`, [uid])).rows[0] || null;
  const avg = (await q('select coalesce(round(avg(score::numeric/total*100)),0)::int a from quiz_results where user_id=$1', [uid])).rows[0].a;
  res.json({ total, done, byModule, results, last, next, avg_score: avg });
}));

r.get('/activity', wrap(async (req, res) => res.json({ activity: (await q(`select a.type, a.ref_id, a.created_at, l.title from activity a left join lessons l on l.id=a.ref_id where a.user_id=$1 order by a.created_at desc limit 30`, [req.user.id])).rows })));

const fav = z.object({ ref_type: z.enum(['lesson', 'hadith', 'dua', 'verse', 'person']), ref_id: z.string().min(1).max(80) });
r.get('/favorites', wrap(async (req, res) => res.json({ favorites: (await q('select ref_type, ref_id, created_at from favorites where user_id=$1 order by created_at desc', [req.user.id])).rows })));
r.post('/favorites', wrap(async (req, res) => {
  const p = fav.safeParse(req.body); if (!p.success) return res.status(400).json({ error: 'validation', message: 'Некорректные данные.' });
  await q('insert into favorites(user_id,ref_type,ref_id) values ($1,$2,$3) on conflict do nothing', [req.user.id, p.data.ref_type, p.data.ref_id]);
  res.status(201).json({ ok: true });
}));
r.delete('/favorites', wrap(async (req, res) => {
  const p = fav.safeParse(req.body); if (!p.success) return res.status(400).json({ error: 'validation', message: 'Некорректные данные.' });
  await q('delete from favorites where user_id=$1 and ref_type=$2 and ref_id=$3', [req.user.id, p.data.ref_type, p.data.ref_id]);
  res.json({ ok: true });
}));

// удаление собственных учебных данных (прогресс, результаты тестов, история); аккаунт остаётся
r.delete('/progress', wrap(async (req, res) => {
  for (const t of ['user_progress', 'quiz_results', 'activity']) await q(`delete from ${t} where user_id=$1`, [req.user.id]);
  res.json({ ok: true });
}));

// трекер намазов
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => new Date(d + 'T00:00:00Z').toJSON()?.startsWith(d), 'Некорректная дата');
r.get('/prayer-log', wrap(async (req, res) => {
  const from = day.safeParse(req.query.from); const to = day.safeParse(req.query.to);
  if (!from.success || !to.success) return res.status(400).json({ error: 'validation', message: 'Укажите from и to (YYYY-MM-DD).' });
  res.json({ log: (await q(`select to_char(day,'YYYY-MM-DD') as day, prayer, done from prayer_log where user_id=$1 and day between $2 and $3`, [req.user.id, from.data, to.data])).rows });
}));
r.post('/prayer-log', wrap(async (req, res) => {
  const p = z.object({ day, prayer: z.enum(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']), done: z.boolean() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'validation', message: 'Некорректные данные.' });
  if (p.data.done) await q('insert into prayer_log(user_id,day,prayer,done) values ($1,$2,$3,true) on conflict (user_id,day,prayer) do update set done=true', [req.user.id, p.data.day, p.data.prayer]);
  else await q('delete from prayer_log where user_id=$1 and day=$2 and prayer=$3', [req.user.id, p.data.day, p.data.prayer]);
  res.json({ ok: true });
}));
export default r;
