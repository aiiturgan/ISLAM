import { Router } from 'express';
import { q } from '../db.js';
import { optionalAuth, requireAuth } from '../auth.js';
import { z } from 'zod';

const r = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---- модули и уроки
r.get('/modules', optionalAuth, wrap(async (req, res) => {
  const rows = (await q(`
    select m.id, m.position, m.title, m.description, m.kind, m.is_fiqh, m.verification_status,
      (select count(*)::int from lessons l where l.module_id=m.id and l.published and l.position<99) as lessons_count,
      (select count(*)::int from user_progress p join lessons l on l.id=p.lesson_id where l.module_id=m.id and p.user_id=$1 and p.completed and l.position<99) as completed_count
    from modules m where m.published order by m.position`, [req.user?.id || null])).rows;
  res.json({ modules: rows });
}));

r.get('/modules/:id', optionalAuth, wrap(async (req, res) => {
  const m = (await q('select * from modules where id=$1 and published', [req.params.id])).rows[0];
  if (!m) return res.status(404).json({ error: 'not_found', message: 'Модуль не найден.' });
  const lessons = (await q(`select l.id,l.position,l.title,l.goal,l.verification_status,
      coalesce(p.completed,false) as completed,
      (select max(score::float/total) from quiz_results qr where qr.lesson_id=l.id and qr.user_id=$2) as best
    from lessons l left join user_progress p on p.lesson_id=l.id and p.user_id=$2
    where l.module_id=$1 and l.published order by l.position`, [m.id, req.user?.id || null])).rows;
  res.json({ module: m, lessons });
}));

/** Разрешение ссылок вида q.2.255, q.112 (вся сура), hadith.bukhari.1, dua.* */
async function resolveRefs(ids) {
  const out = { verses: [], hadiths: [] };
  const vIds = [], sur = [], hIds = [];
  for (const id of ids.slice(0, 60)) {
    if (/^q\.\d+\.\d+$/.test(id)) vIds.push(id);
    else if (/^q\.\d+$/.test(id)) sur.push(Number(id.slice(2)));
    else if (/^hadith\.[a-z]+\.\d+$/.test(id)) hIds.push(id);
  }
  if (vIds.length) out.verses.push(...(await q('select v.*, s.name_ru, s.name_ar as surah_ar from quran_verses v join quran_surahs s on s.number=v.surah_number where v.id = any($1) order by v.surah_number, v.ayah', [vIds])).rows);
  for (const n of sur.slice(0, 3)) out.verses.push(...(await q('select v.*, s.name_ru, s.name_ar as surah_ar from quran_verses v join quran_surahs s on s.number=v.surah_number where v.surah_number=$1 order by v.ayah', [n])).rows);
  if (hIds.length) out.hadiths.push(...(await q('select * from hadiths where id = any($1)', [hIds])).rows);
  return out;
}
r.get('/refs', wrap(async (req, res) => {
  const ids = String(req.query.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
  res.json(await resolveRefs(ids));
}));

r.get('/lessons/:id', optionalAuth, wrap(async (req, res) => {
  const l = (await q(`select l.*, m.title as module_title, m.is_fiqh from lessons l join modules m on m.id=l.module_id where l.id=$1 and l.published`, [req.params.id])).rows[0];
  if (!l) return res.status(404).json({ error: 'not_found', message: 'Урок не найден.' });
  const quiz = (await q('select id, position, question, options from quiz_questions where lesson_id=$1 order by position', [l.id])).rows;   // correct_index НЕ отдаётся
  const refs = await resolveRefs(l.body.refs || []);
  const sibl = (await q('select id, title, position from lessons where module_id=$1 and published order by position', [l.module_id])).rows;
  let progress = null, results = [];
  if (req.user) {
    progress = (await q('select completed, completed_at from user_progress where user_id=$1 and lesson_id=$2', [req.user.id, l.id])).rows[0] || null;
    results = (await q('select score,total,created_at from quiz_results where user_id=$1 and lesson_id=$2 order by created_at desc limit 5', [req.user.id, l.id])).rows;
    await q(`insert into user_progress(user_id,lesson_id) values ($1,$2) on conflict (user_id,lesson_id) do update set last_viewed_at=now()`, [req.user.id, l.id]);
    await q(`insert into activity(user_id,type,ref_id) values ($1,'lesson_view',$2)`, [req.user.id, l.id]);
  }
  res.json({ lesson: l, quiz, refs, siblings: sibl, progress, results });
}));

const answersSchema = z.object({ answers: z.array(z.number().int().min(-1).max(10)).max(50) });
r.post('/lessons/:id/quiz', requireAuth, wrap(async (req, res) => {
  const p = answersSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'validation', message: 'Некорректные ответы.' });
  const qs = (await q('select id, position, question, options, correct_index, explanation from quiz_questions where lesson_id=$1 order by position', [req.params.id])).rows;
  if (!qs.length) return res.status(404).json({ error: 'not_found', message: 'У урока нет теста.' });
  const a = p.data.answers;
  const details = qs.map((x, i) => ({ id: x.id, question: x.question, options: x.options, chosen: a[i] ?? -1, correct: x.correct_index, ok: a[i] === x.correct_index, explanation: x.explanation }));
  const score = details.filter((d) => d.ok).length;
  await q('insert into quiz_results(user_id,lesson_id,score,total,answers) values ($1,$2,$3,$4,$5)', [req.user.id, req.params.id, score, qs.length, JSON.stringify(a)]);
  await q(`insert into activity(user_id,type,ref_id) values ($1,'quiz',$2)`, [req.user.id, req.params.id]);
  if (score / qs.length >= 0.6) await q(`insert into user_progress(user_id,lesson_id,completed,completed_at) values ($1,$2,true,now()) on conflict (user_id,lesson_id) do update set completed=true, completed_at=coalesce(user_progress.completed_at, now())`, [req.user.id, req.params.id]);
  res.json({ score, total: qs.length, passed: score / qs.length >= 0.6, details });
}));

// ---- Коран
r.get('/quran/surahs', wrap(async (req, res) => res.json({ surahs: (await q('select * from quran_surahs order by number')).rows })));
r.get('/quran/surahs/:n', wrap(async (req, res) => {
  const n = Number(req.params.n);
  if (!Number.isInteger(n) || n < 1 || n > 114) return res.status(404).json({ error: 'not_found', message: 'Сура не найдена.' });
  const surah = (await q('select * from quran_surahs where number=$1', [n])).rows[0];
  const verses = (await q('select id, ayah, text_ar, translation_ru, translator, source_url from quran_verses where surah_number=$1 order by ayah', [n])).rows;
  res.json({ surah, verses });
}));
r.get('/quran/search', wrap(async (req, res) => {
  const term = String(req.query.q || '').trim().slice(0, 100);
  if (term.length < 2) return res.json({ results: [] });
  const m = term.match(/^(\d{1,3})\s*[:.]\s*(\d{1,3})$/);                       // "2:255"
  let rows;
  if (m) rows = (await q('select v.id, v.surah_number, v.ayah, v.text_ar, v.translation_ru, s.name_ru from quran_verses v join quran_surahs s on s.number=v.surah_number where v.surah_number=$1 and v.ayah=$2', [m[1], m[2]])).rows;
  else {
    rows = (await q(`select v.id, v.surah_number, v.ayah, v.text_ar, v.translation_ru, s.name_ru from quran_verses v join quran_surahs s on s.number=v.surah_number
       where v.tsv @@ websearch_to_tsquery('russian',$1) or v.text_ar like '%'||$1||'%' order by ts_rank(v.tsv, websearch_to_tsquery('russian',$1)) desc, v.surah_number, v.ayah limit 40`, [term])).rows;
  }
  res.json({ results: rows });
}));

// ---- хадисы
r.get('/hadiths', wrap(async (req, res) => {
  const { topic, id } = req.query; const term = String(req.query.q || '').trim().slice(0, 100);
  const w = [], p = [];
  if (topic) { p.push(topic); w.push(`topic_id=$${p.length}`); }
  if (id) { p.push(id); w.push(`id=$${p.length}`); }
  if (term) { p.push(term); w.push(`(to_tsvector('russian', coalesce(gist_ru,'')||' '||coalesce(text_en,'')) @@ websearch_to_tsquery('russian',$${p.length}) or coalesce(text_en,'') ilike '%'||$${p.length}||'%' or coalesce(narrator,'') ilike '%'||$${p.length}||'%')`); }
  const rows = (await q(`select * from hadiths ${w.length ? 'where ' + w.join(' and ') : ''} order by topic_title nulls last, collection, hadith_number limit 200`, p)).rows;
  const topics = (await q(`select topic_id id, topic_title title, count(*)::int n from hadiths where topic_id is not null group by 1,2 order by 2`)).rows;
  res.json({ hadiths: rows, topics });
}));

// ---- дуа и азкары
r.get('/duas', wrap(async (req, res) => {
  const rows = (await q('select * from duas order by category, id')).rows;
  const verseIds = rows.filter((d) => d.kind === 'quran').map((d) => d.source_id);
  const hIds = rows.filter((d) => d.kind === 'hadith').map((d) => d.source_id);
  const refs = await resolveRefs([...verseIds, ...hIds]);
  const adhkar = (await q('select * from adhkar_groups order by id')).rows;
  res.json({ duas: rows, adhkar, hadiths: refs.hadiths });
}));

// ---- биографии
r.get('/people', wrap(async (req, res) => res.json({ people: (await q('select id, kind, position, name_ru, full_name, verification_status, data->\'draft_facts\' as facts, data->>\'school\' as school, data->>\'death_year_h_draft\' as death_year from biographies order by kind, position')).rows })));
r.get('/people/:id', wrap(async (req, res) => {
  const b = (await q('select * from biographies where id=$1', [req.params.id])).rows[0];
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Не найдено.' });
  const refs = await resolveRefs(b.data.confirmed_by_hadith || []);
  res.json({ person: b, hadiths: refs.hadiths });
}));

// ---- источники и единый поиск
r.get('/sources', wrap(async (req, res) => res.json({ sources: (await q('select * from sources order by id')).rows })));
r.get('/search', wrap(async (req, res) => {
  const term = String(req.query.q || '').trim().slice(0, 100);
  if (term.length < 2) return res.json({ results: [] });
  const rows = (await q(`select ref_type, ref_id, title, left(body, 220) as snippet, link, verification_status from knowledge_chunks
     where tsv @@ websearch_to_tsquery('russian',$1) or body_ar like '%'||$1||'%' order by ts_rank(tsv, websearch_to_tsquery('russian',$1)) desc limit 25`, [term])).rows;
  res.json({ results: rows });
}));

export { resolveRefs, wrap };
export default r;
