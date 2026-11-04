// Интеграционные тесты API против запущенного сервера: BASE_URL=http://localhost:3000 npm test
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
class Client {
  constructor() { this.jar = {}; }
  async req(method, path, body) {
    const csrf = this.jar.huda_csrf;
    const res = await fetch(BASE + '/api' + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(csrf && method !== 'GET' ? { 'x-csrf-token': csrf } : {}) }, body: body ? JSON.stringify(body) : undefined });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); const val = v.join('='); if (val) this.jar[k] = val; else delete this.jar[k]; }
    let json = null; try { json = await res.json(); } catch {}
    return { status: res.status, json };
  }
  async init() { await this.req('GET', '/csrf'); return this; }
}
const uniq = Date.now();
const mk = async (name) => { const c = await new Client().init(); const r = await c.req('POST', '/auth/register', { email: `t${uniq}_${name.replace(/[^a-z0-9]/gi, "x")}@example.com`.toLowerCase(), password: 'Passw0rdTest', display_name: name }); assert.equal(r.status, 201); return c; };

test('публичный контент доступен без входа', async () => {
  const c = await new Client().init();
  const m = await c.req('GET', '/modules'); assert.equal(m.status, 200); assert.equal(m.json.modules.length, 13);
  const s = await c.req('GET', '/quran/surahs'); assert.equal(s.json.surahs.length, 114);
  const v = await c.req('GET', '/quran/surahs/112'); assert.equal(v.json.verses.length, 4);
  assert.ok(v.json.verses[0].text_ar.length > 3);
  const l = await c.req('GET', '/lessons/m03.l02'); assert.equal(l.status, 200);
  assert.ok(l.json.quiz.length >= 5); assert.equal(l.json.quiz[0].correct_index, undefined, 'правильный ответ не должен отдаваться клиенту');
  const found = await c.req('GET', '/quran/search?q=' + encodeURIComponent('терпеливым')); assert.ok(found.json.results.length > 0);
  const h = await c.req('GET', '/hadiths?topic=hadith_topic.prayer'); assert.ok(h.json.hadiths.length >= 1);
});

test('регистрация, имя в профиле, смена имени', async () => {
  const c = await mk('Амина');
  let me = await c.req('GET', '/me'); assert.equal(me.json.user.display_name, 'Амина');
  const p = await c.req('PATCH', '/me', { display_name: 'Мухаммад' }); assert.equal(p.json.user.display_name, 'Мухаммад');
  me = await c.req('GET', '/me'); assert.equal(me.json.user.display_name, 'Мухаммад');
});

test('валидация и защита: слабый пароль, дубликат, неверный вход, CSRF', async () => {
  const c = await new Client().init();
  assert.equal((await c.req('POST', '/auth/register', { email: 'x@example.com', password: 'short', display_name: 'X' })).status, 400);
  const a = await mk('Dup'); assert.equal((await a.req('POST', '/auth/register', { email: `t${uniq}_dup@example.com`, password: 'Passw0rdTest', display_name: 'D' })).status, 409);
  assert.equal((await c.req('POST', '/auth/login', { email: `t${uniq}_dup@example.com`, password: 'wrongpass1' })).status, 401);
  const noCsrf = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); assert.equal(noCsrf.status, 403);
  const inj = await c.req('GET', "/quran/search?q=" + encodeURIComponent("'; drop table users; --")); assert.equal(inj.status, 200);
  assert.equal((await c.req('GET', '/modules')).status, 200);
});

test('изоляция данных пользователей', async () => {
  const a = await mk('UserA'), b = await mk('UserB');
  const lesson = (await a.req('GET', '/lessons/m01.l01')).json; const n = lesson.quiz.length;
  const res = await a.req('POST', '/lessons/m01.l01/quiz', { answers: Array(n).fill(0) }); assert.equal(res.status, 200);
  assert.ok((await a.req('GET', '/progress')).json.results.length >= 1);
  assert.equal((await b.req('GET', '/progress')).json.results.length, 0, 'B не видит результаты A');
  await a.req('POST', '/favorites', { ref_type: 'lesson', ref_id: 'm01.l01' });
  assert.equal((await a.req('GET', '/favorites')).json.favorites.length, 1); assert.equal((await b.req('GET', '/favorites')).json.favorites.length, 0);
  await a.req('POST', '/prayer-log', { day: '2026-11-04', prayer: 'fajr', done: true });
  assert.equal((await b.req('GET', '/prayer-log?from=2026-11-01&to=2026-11-30')).json.log.length, 0);
  assert.equal((await new Client().init().then((c) => c.req('GET', '/progress'))).status, 401);
});

test('админ-маршруты защищены на сервере', async () => {
  const u = await mk('Plain');
  for (const [m, p] of [['GET', '/admin/stats'], ['GET', '/admin/users'], ['GET', '/admin/audit'], ['GET', '/admin/settings/ai']]) assert.equal((await u.req(m, p)).status, 403, p);
  const anon = await new Client().init(); assert.equal((await anon.req('GET', '/admin/stats')).status, 401);
  assert.equal((await u.req('POST', '/admin/status', { entity: 'lesson', id: 'm01.l01', status: 'verified', notes: 'x' })).status, 403);
  assert.equal((await u.req('PATCH', '/admin/users/00000000-0000-0000-0000-000000000000', { role: 'admin' })).status, 403, 'нельзя повысить себя');
});

test('AI: без ключа — честная ошибка, диалоги изолированы', async () => {
  const u = await mk('Chat'); const st = (await u.req('GET', '/chat/status')).json;
  const r = await u.req('POST', '/chat', { message: 'Что такое вуду?' });
  if (!st.configured) { assert.equal(r.status, 503); assert.equal(r.json.error, 'ai_not_configured'); } else { assert.equal(r.status, 200); assert.ok(r.json.sources.length > 0); }
  assert.equal((await u.req('POST', '/chat', { message: '' })).status, 400);
  assert.equal((await (await new Client().init()).req('POST', '/chat', { message: 'x' })).status, 401);
});

test('админка: уроки, статусы проверки, импорт, журнал', async () => {
  const fs = await import('node:fs'); const { fileURLToPath } = await import('node:url'); const path = await import('node:path');
  const f = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.dev-admin.txt');
  if (!fs.existsSync(f)) return;                       // пароль админа задан через ADMIN_PASSWORD — тест пропускается
  const [email, password] = fs.readFileSync(f, 'utf8').split('\n').map((x) => x.split(': ')[1]);
  const a = await new Client().init(); assert.equal((await a.req('POST', '/auth/login', { email, password })).status, 200);
  const id = `test.l${uniq}`;
  assert.equal((await a.req('POST', '/admin/lessons', { id, module_id: 'm01_basics', position: 77, title: 'Тестовый урок', body: { simple: 'Текст' }, published: true, quiz: [{ question: 'Q?', options: ['a', 'b'], correct_index: 1, explanation: 'x' }] })).status, 201);
  assert.equal((await a.req('POST', '/admin/status', { entity: 'lesson', id, status: 'verified' })).status, 400, 'verified без примечания запрещён');
  assert.equal((await a.req('POST', '/admin/status', { entity: 'lesson', id, status: 'verified', notes: 'Проверено по книге X (тест)' })).status, 200);
  assert.equal((await a.req('GET', '/lessons/' + id)).json.lesson.verification_status, 'verified');
  assert.equal((await a.req('PUT', '/admin/lessons/' + id, { module_id: 'm01_basics', position: 77, title: 'Правка', body: { simple: 'Новый текст' }, published: true, quiz: [] })).status, 200);
  assert.equal((await a.req('GET', '/lessons/' + id)).json.lesson.verification_status, 'review_required', 'правка проверенного материала возвращает его на проверку');
  assert.equal((await a.req('POST', '/admin/import', { lessons: [{ id: id + 'i', module_id: 'm01_basics', title: 'Импорт', body: {}, quiz: [] }] })).json.imported, 1);
  assert.equal((await a.req('POST', '/admin/import', { lessons: [{ id: 'bad id', module_id: 'm01_basics', title: 'x' }] })).status, 400);
  const ed = await mk('Редактор'); const aud = (await a.req('GET', '/admin/audit')).json.log; assert.ok(aud.some((x) => x.action === 'status_change'));
  assert.equal((await a.req('DELETE', '/admin/lessons/' + id)).status, 200); assert.equal((await a.req('DELETE', '/admin/lessons/' + id + 'i')).status, 200);
  assert.equal((await a.req('GET', '/lessons/' + id)).status, 404);
  assert.equal((await ed.req('GET', '/admin/stats')).status, 403);
});
