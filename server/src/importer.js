// Импорт content/*.json -> PostgreSQL. Статусы проверки сохраняются как есть (draft/review_required), НЕ повышаются.
import fs from 'node:fs';
import path from 'node:path';
import { q, pool, ROOT } from './db.js';

const CONTENT = path.resolve(ROOT, '..', 'content');
const rd = (...p) => JSON.parse(fs.readFileSync(path.join(CONTENT, ...p), 'utf8'));
const exists = (...p) => fs.existsSync(path.join(CONTENT, ...p));
const VALID = new Set(['draft', 'review_required', 'verified', 'published']);
const st = (s) => (VALID.has(s) ? s : 'review_required');

// детерминированное перемешивание вариантов ответа (в исходных JSON правильный ответ всегда первый)
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function seedOf(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function shuffleQ(item, key) {
  const opts = item.options.map((t, i) => ({ t, ok: i === (item.correct ?? 0) }));
  const r = mulberry32(seedOf(key));
  for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
  return { options: opts.map((o) => o.t), correct_index: opts.findIndex((o) => o.ok) };
}

async function batch(table, cols, rows, conflict = 'id') {
  if (!rows.length) return 0;
  const size = Math.max(1, Math.floor(60000 / cols.length / 2));
  let n = 0;
  for (let i = 0; i < rows.length; i += size) {
    const part = rows.slice(i, i + size); const params = []; const tuples = [];
    part.forEach((r, ri) => { tuples.push('(' + cols.map((_, ci) => `$${ri * cols.length + ci + 1}`).join(',') + ')'); cols.forEach((c) => params.push(r[c] ?? null)); });
    const res = await q(`insert into ${table}(${cols.join(',')}) values ${tuples.join(',')} on conflict (${conflict}) do nothing`, params);
    n += res.rowCount;
  }
  return n;
}
const J = (v) => (v == null ? null : JSON.stringify(v));

export async function importAll({ reset = false } = {}) {
  const report = {};
  if (reset) {
    for (const t of ['knowledge_chunks', 'quiz_questions', 'lessons', 'modules', 'fiqh_rulings', 'adhkar_groups', 'duas', 'hadiths', 'biographies', 'sources', 'quran_verses', 'quran_surahs'])
      await q(`truncate ${t} cascade`);
  }

  // ---- модули
  const kinds = { m05_quran: 'quran', m06_dua: 'duas', m07_adhkar: 'adhkar', m08_hadith: 'hadith', m10_sahaba: 'people', m11_scholars: 'people' };
  const desc = {
    m01_basics: 'Что такое ислам, вера, Сунна, мазхаб — с нуля.', m02_aqidah: 'Шесть основ веры, имена Аллаха, ихляс, тауба, таваккуль, сабр, шукр.',
    m03_tahara: 'Омовение, гусль и таяммум по ханафитскому мазхабу.', m04_salah: 'Условия, фарды, ваджибы, сунны и порядок намаза.',
    m05_quran: 'Все 114 сур: арабский текст и перевод.', m06_dua: 'Дуа из Корана и Сунны с указанием источника.', m07_adhkar: 'Утренние, вечерние и другие азкары.',
    m08_hadith: 'Тематическая библиотека хадисов с оценками.', m09_history: 'Аравия, Мекка, жизнь Пророка ﷺ, халифы, наука.',
    m10_sahaba: 'Десять сподвижников, обещанных Раем.', m11_scholars: 'Четыре имама и ханафитская школа.', m12_fasting: 'Пост, Рамадан, итикаф, закят аль-фитр.',
    m13_ethics: 'Искренность, скромность, милосердие, права людей.' };
  const mods = rd('modules.json').modules.map((m, i) => ({ id: m.id, position: m.n, title: m.title, description: desc[m.id] || null, kind: kinds[m.id] || 'lessons', is_fiqh: !!m.fiqh, verification_status: 'review_required' }));
  report.modules = await batch('modules', ['id', 'position', 'title', 'description', 'kind', 'is_fiqh', 'verification_status'], mods);

  // ---- уроки и тесты
  const rulingsByLesson = {};
  const rulingsFile = exists('module03', 'rulings.json') ? rd('module03', 'rulings.json').rulings : [];
  const rulingMap = Object.fromEntries(rulingsFile.map((r) => [r.id, r]));
  const lessons = []; const questions = []; const rulings = [...rulingsFile.map((r) => ({ ...r, lesson_id: null }))];
  const take = (file, modId) => {
    const d = rd(...file); const arr = d.lessons || [];
    arr.forEach((l, idx) => {
      const rl = (l.hanafi_rulings || []).map((r) => ({ ...r }));
      (l.hanafi_ruling_ids || []).forEach((id) => rulingMap[id] && rl.push(rulingMap[id]));
      rl.forEach((r) => rulings.push({ ...r, lesson_id: l.id, id: r.id }));
      lessons.push({ id: l.id, module_id: modId, position: idx + 1, title: l.title, goal: l.goal || null, audience: l.audience || null,
        body: J({ simple: l.simple, steps: l.steps, takeaways: l.takeaways, mistakes: l.mistakes, practice: l.practice, refs: l.refs || [],
          hanafi_rulings: rl, draft_facts: l.draft_facts, reliability_note: l.reliability_note, pending: l.pending, status_note: d.status_note || null,
          tradition_note: d.tradition_note || null }),
        verification_status: st(l.verification_status) });
      (l.quiz || []).forEach((it, qi) => { const s = shuffleQ(it, `${l.id}:${qi}`); questions.push({ lesson_id: l.id, position: qi + 1, question: it.q, options: J(s.options), correct_index: s.correct_index, explanation: it.why || null }); });
    });
  };
  take(['module01', 'lessons_01_10.json'], 'm01_basics');
  { const before = lessons.length; take(['module01', 'lessons_11_20.json'], 'm01_basics'); lessons.slice(before).forEach((l, i) => (l.position = 10 + i + 1)); }
  take(['module02', 'lessons.json'], 'm02_aqidah'); take(['module03', 'lessons.json'], 'm03_tahara'); take(['module04', 'lessons.json'], 'm04_salah');
  take(['module09', 'lessons.json'], 'm09_history'); take(['module12', 'lessons.json'], 'm12_fasting'); take(['module13', 'lessons.json'], 'm13_ethics');
  // тесты модулей 10 и 11 — отдельные «уроки-тесты»
  const modQuiz = (modId, id, title, qz) => { lessons.push({ id, module_id: modId, position: 99, title, goal: 'Проверьте знания по модулю.', audience: 'Новичок', body: J({ simple: 'Тест по материалам модуля. Биографические детали в модуле помечены как требующие проверки.', refs: [] }), verification_status: 'review_required' });
    qz.forEach((it, qi) => { const s = shuffleQ(it, `${id}:${qi}`); questions.push({ lesson_id: id, position: qi + 1, question: it.q, options: J(s.options), correct_index: s.correct_index, explanation: it.why || null }); }); };
  modQuiz('m10_sahaba', 'm10.quiz', 'Тест: десять обещанных Раем', rd('module10', 'biographies.json').quiz);
  modQuiz('m11_scholars', 'm11.quiz', 'Тест: имамы и мазхабы', rd('module11', 'scholars.json').quiz);
  report.lessons = await batch('lessons', ['id', 'module_id', 'position', 'title', 'goal', 'audience', 'body', 'verification_status'], lessons);
  // вопросы вставляем только для новых уроков
  const existing = new Set((await q('select distinct lesson_id from quiz_questions')).rows.map((r) => r.lesson_id));
  const newQ = questions.filter((x) => !existing.has(x.lesson_id));
  report.questions = await batch('quiz_questions', ['lesson_id', 'position', 'question', 'options', 'correct_index', 'explanation'], newQ, 'id').catch(async () => {
    // у serial id нет конфликта — вставляем без ON CONFLICT
    let n = 0; for (const r of newQ) { await q('insert into quiz_questions(lesson_id,position,question,options,correct_index,explanation) values ($1,$2,$3,$4,$5,$6)', [r.lesson_id, r.position, r.question, r.options, r.correct_index, r.explanation]); n++; } return n; });

  // ---- Коран
  const sur = rd('module05', 'surahs.json').surahs;
  report.surahs = await batch('quran_surahs', ['number', 'name_ar', 'name_translit', 'name_ru', 'verse_count', 'revelation_place', 'revelation_order', 'verification_status'],
    sur.map((s) => ({ number: s.number, name_ar: s.name_ar, name_translit: s.name_translit, name_ru: s.name_ru, verse_count: s.verse_count, revelation_place: s.revelation_place, revelation_order: s.revelation_order, verification_status: 'review_required' })), 'number');
  let vcount = 0;
  for (let n = 1; n <= 114; n++) {
    const v = rd('module05', 'verses', `${String(n).padStart(3, '0')}.json`).verses;
    vcount += await batch('quran_verses', ['id', 'surah_number', 'ayah', 'text_ar', 'translation_ru', 'translator', 'source_url'], v);
  }
  report.verses = vcount;

  // ---- хадисы
  const lib = rd('module08', 'library.json'); const topicOf = {};
  lib.topics.forEach((t) => t.hadith_ids.forEach((id) => (topicOf[id] = t)));
  const libCards = Object.fromEntries(lib.hadiths.map((h) => [h.id, h]));
  const corr = {}; const m4 = rd('module04', 'lessons.json').narrator_corrections || {}; Object.assign(corr, m4);
  const dua = rd('module06', 'duas.json').duas; dua.forEach((d) => { if (d.kind === 'hadith' && d.narrator) corr[d.source_id] ||= d.narrator; });
  const hmap = {};
  for (let m = 1; m <= 13; m++) {
    const f = ['module' + String(m).padStart(2, '0'), 'hadith_import.json'];
    if (!exists(...f)) continue;
    rd(...f).hadiths.forEach((h) => { hmap[h.id] ||= h; });
  }
  // карточки модуля 1 (без текста)
  rd('module01', 'refs.json').hadiths.forEach((h) => { hmap[h.id] ||= { id: h.id, collection: h.collection, collector: h.collector, hadith_number: h.hadith_number, narrator: h.narrator, text_ar: null, text_en: null, grades: [], grade_disagreement: false, source_url: null, review_notes: 'Ссылка из Модуля 1. Номер и текст не сверены.' }; });
  const hrows = Object.values(hmap).map((h) => {
    const lc = libCards[h.id]; const t = topicOf[h.id];
    const narr = (lc && lc.narrator) || corr[h.id] || h.narrator;
    return { id: h.id, topic_id: t?.id || null, topic_title: t?.title || null, collection: h.collection, collector: h.collector, hadith_number: h.hadith_number, narrator: narr,
      narrator_note: narr !== h.narrator ? `В автоимпорте: ${h.narrator}. Значение уточнено вручную — требует сверки.` : null,
      text_ar: h.text_ar, text_en: h.text_en, text_ru: h.text_ru || null, gist_ru: lc?.gist_ru_paraphrase || null,
      grades: J(h.grades || []), grade_disagreement: !!h.grade_disagreement, grade_note: lc?.grade_note || (h.grades && h.grades.length ? null : 'Оценка не получена из источника данных; для сборников аль-Бухари/Муслима указать оценку сборника с атрибуцией.'),
      source_url: h.source_url || null, numbering_edition: h.numbering_edition || null, verification_status: 'review_required', review_notes: h.review_notes || null };
  });
  report.hadiths = await batch('hadiths', ['id', 'topic_id', 'topic_title', 'collection', 'collector', 'hadith_number', 'narrator', 'narrator_note', 'text_ar', 'text_en', 'text_ru', 'gist_ru', 'grades', 'grade_disagreement', 'grade_note', 'source_url', 'numbering_edition', 'verification_status', 'review_notes'], hrows);

  // ---- дуа, азкары
  report.duas = await batch('duas', ['id', 'category', 'kind', 'text_ar', 'transliteration', 'translation_ru', 'source_id', 'collection', 'collector', 'hadith_number', 'narrator', 'grades', 'grade_disagreement', 'when_to_recite', 'confirmed_virtue', 'repetitions', 'source_url', 'review_notes', 'verification_status'],
    dua.map((d) => ({ ...d, grades: J(d.grades), grade_disagreement: !!d.grade_disagreement, verification_status: st(d.verification_status) })));
  report.adhkar = await batch('adhkar_groups', ['id', 'category', 'dua_ids', 'repetitions', 'note', 'verification_status'],
    rd('module07', 'adhkar.json').adhkar.map((a) => ({ id: a.id, category: a.category, dua_ids: J(a.dua_ids), repetitions: J(a.repetitions || {}), note: a.note || a.status || null, verification_status: 'review_required' })));

  // ---- фикх
  const seen = new Set(); const rrows = [];
  rulings.forEach((r) => { if (seen.has(r.id)) return; seen.add(r.id);
    rrows.push({ id: r.id, lesson_id: r.lesson_id, topic: r.topic || null, madhhab: r.madhhab || 'hanafi', ruling_type: r.ruling_type || null, attribution: r.attribution || null, ruling_text: r.ruling_text || r.text, evidence_type: r.evidence_type || r.evidence || null,
      evidence_reference: r.evidence_reference || null, scholar_name: r.scholar_name || null, book_title: r.book_title || null, volume: r.volume || null, page: r.page || null, chapter: r.chapter || null,
      other_madhhabs: J(r.other_madhhabs), source_url: r.source_url || null, review_notes: r.review_notes || null, verification_status: 'review_required' }); });
  report.rulings = await batch('fiqh_rulings', ['id', 'lesson_id', 'topic', 'madhhab', 'ruling_type', 'attribution', 'ruling_text', 'evidence_type', 'evidence_reference', 'scholar_name', 'book_title', 'volume', 'page', 'chapter', 'other_madhhabs', 'source_url', 'review_notes', 'verification_status'], rrows);

  // ---- биографии и источники
  const bios = rd('module10', 'biographies.json'); const sch = rd('module11', 'scholars.json');
  const brows = [
    ...bios.biographies.map((b, i) => ({ id: b.id, kind: 'sahabi', position: i + 1, name_ru: b.name_ru, full_name: b.full_name_draft, data: J(b), verification_status: 'review_required' })),
    ...sch.imams.map((b, i) => ({ id: b.id, kind: 'imam', position: i + 1, name_ru: b.name_ru, full_name: b.full_name_draft, data: J(i === 0 ? { ...b, dossier: sch.abu_hanifa_dossier } : b), verification_status: 'review_required' })) ];
  report.bios = await batch('biographies', ['id', 'kind', 'position', 'name_ru', 'full_name', 'data', 'verification_status'], brows);
  report.sources = await batch('sources', ['id', 'title', 'author', 'type', 'madhhab', 'level', 'url', 'notes', 'verification_status'],
    rd('sources', 'hanafi_books_catalog.json').books.map((b) => ({ id: b.id, title: b.title_translit, author: b.author, type: b.genre, madhhab: b.madhhab, level: b.level || null, url: b.url, notes: b.review_notes || null, verification_status: b.verification_status || 'draft' })));

  report.chunks = await rebuildChunks();
  return report;
}

/** Пересобрать базу фрагментов RAG из текущего содержимого БД (учитывает правки администратора). */
export async function rebuildChunks() {
  await q('truncate knowledge_chunks restart identity');
  const rows = [];
  const refLabel = (r) => r;
  (await q(`select l.id, l.title, l.body, l.verification_status, m.title as mtitle from lessons l join modules m on m.id=l.module_id where l.published`)).rows.forEach((l) => {
    const b = l.body || {}; const body = [b.simple, ...(b.steps || []), ...(b.takeaways || []), ...(b.mistakes || []).map((x) => 'Частая ошибка: ' + x), ...(b.draft_facts || []).map((f) => f.text)].filter(Boolean).join(' ');
    rows.push({ ref_type: 'lesson', ref_id: l.id, title: l.title, body, source_label: `Урок HUDA: ${l.title} (${l.mtitle})`, link: `/courses/lesson/${l.id}`, verification_status: l.verification_status });
  });
  (await q('select * from hadiths')).rows.forEach((h) => rows.push({ ref_type: 'hadith', ref_id: h.id, title: `Хадис: ${h.collection} №${h.hadith_number}`, body: [h.gist_ru, h.text_en, h.narrator && 'Передатчик: ' + h.narrator, h.topic_title && 'Тема: ' + h.topic_title].filter(Boolean).join(' '), body_ar: h.text_ar, source_label: `${h.collection}, №${h.hadith_number} (передатчик: ${h.narrator || 'не указан'})`, source_url: h.source_url, link: '/hadiths?id=' + h.id, verification_status: h.verification_status }));
  (await q('select * from duas')).rows.forEach((d) => rows.push({ ref_type: 'dua', ref_id: d.id, title: `Дуа: ${d.category}`, body: [d.translation_ru, d.when_to_recite && 'Когда читается: ' + d.when_to_recite, d.confirmed_virtue].filter(Boolean).join(' ') || d.category, body_ar: d.text_ar, source_label: d.collection ? `${d.collection}, №${d.hadith_number}` : 'Коран ' + (d.source_id || ''), source_url: d.source_url, link: '/duas?id=' + d.id, verification_status: d.verification_status }));
  (await q('select * from fiqh_rulings')).rows.forEach((r) => rows.push({ ref_type: 'ruling', ref_id: r.id, title: `Фикх (${r.madhhab}): ${r.topic || r.id}`, body: r.ruling_text, source_label: `Ханафитское положение (${r.book_title || 'книга не сверена'}) — ${r.evidence_reference || 'довод не указан'}`, link: r.lesson_id ? `/courses/lesson/${r.lesson_id}` : null, verification_status: r.verification_status }));
  (await q('select * from biographies')).rows.forEach((b) => rows.push({ ref_type: 'bio', ref_id: b.id, title: `Биография: ${b.name_ru}`, body: [b.full_name, ...(b.data.draft_facts || []).map((f) => f.text)].filter(Boolean).join('. '), source_label: `Биография: ${b.name_ru} (источники не сверены)`, link: '/people/' + b.id, verification_status: b.verification_status }));
  await batch('knowledge_chunks', ['ref_type', 'ref_id', 'title', 'body', 'body_ar', 'source_label', 'source_url', 'link', 'verification_status'], rows.map((r) => ({ body_ar: null, source_url: null, link: null, ...r })), 'ref_type, ref_id');
  return rows.length;
}
