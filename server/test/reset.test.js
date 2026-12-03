// Восстановление пароля. Сервер запущен с MAIL_OUTBOX=1; для проверки истёкшего токена нужен DATABASE_URL той же БД.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { Client } from './helpers.js';

const OUTBOX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.dev-outbox');
const OLD = 'OldPassw0rd1', NEW = 'NewPassw0rd2'; let n = 0;
const mails = (email) => fs.existsSync(OUTBOX) ? fs.readdirSync(OUTBOX).sort().map((f) => JSON.parse(fs.readFileSync(path.join(OUTBOX, f), 'utf8'))).filter((m) => m.to === email && /reset-password/.test(m.text)) : [];
const tokenOf = (email) => /reset-password\?token=([\w-]+)/.exec(mails(email).at(-1).text)[1];
const user = async () => { const email = `rs${Date.now()}${++n}@example.com`; const c = await new Client().init(); const r = await c.req('POST', '/auth/register', { email, password: OLD, display_name: 'Тест' }); assert.equal(r.status, 201); return { c, email, id: r.json.user.id }; };

test('сброс пароля: тот же аккаунт и данные, старый пароль не подходит, ссылка одноразовая', async () => {
  const { c, email, id } = await user();
  // данные пользователя до сброса
  assert.equal((await c.req('PATCH', '/me', { display_name: 'Имя до сброса' })).status, 200);
  const unknown = await new Client().init();
  const a = await unknown.req('POST', '/auth/forgot-password', { email: `nobody${Date.now()}@example.com` });
  const b = await unknown.req('POST', '/auth/forgot-password', { email });
  assert.equal(a.status, 200); assert.equal(b.status, 200); assert.deepEqual(a.json, b.json);   // не раскрывает, существует ли email
  assert.equal(mails(email).length, 1);
  const token = tokenOf(email);
  const r = await new Client().init();
  assert.equal((await r.req('POST', '/auth/reset-password', { token, password: NEW, confirm: 'Other1234x' })).status, 400);   // подтверждение
  assert.equal((await r.req('POST', '/auth/reset-password', { token, password: 'short', confirm: 'short' })).status, 400);    // слабый пароль
  assert.equal((await r.req('POST', '/auth/reset-password', { token, password: NEW, confirm: NEW })).status, 200);
  assert.equal((await r.req('POST', '/auth/reset-password', { token, password: NEW + 'x', confirm: NEW + 'x' })).status, 400);  // повтор
  await new Promise((r) => setTimeout(r, 1100));
  // старая сессия недействительна, старый пароль — нет, новый — да
  assert.equal((await c.req('GET', '/me')).json.user, null);
  const l = await new Client().init();
  assert.equal((await l.req('POST', '/auth/login', { email, password: OLD })).status, 401);
  const ok = await l.req('POST', '/auth/login', { email, password: NEW });
  assert.equal(ok.status, 200); assert.equal(ok.json.user.id, id); assert.equal(ok.json.user.email, email); assert.equal(ok.json.user.display_name, 'Имя до сброса');
});

test('новый запрос аннулирует прежнюю ссылку; неверный токен отклоняется; в БД только хэш', async () => {
  const { email } = await user(); const c = await new Client().init();
  await c.req('POST', '/auth/forgot-password', { email }); const t1 = tokenOf(email);
  await c.req('POST', '/auth/forgot-password', { email }); const t2 = tokenOf(email); assert.notEqual(t1, t2);
  assert.equal((await c.req('POST', '/auth/reset-password', { token: t1, password: NEW, confirm: NEW })).status, 400);
  assert.equal((await c.req('POST', '/auth/reset-password', { token: 'x'.repeat(43), password: NEW, confirm: NEW })).status, 400);
  if (process.env.DATABASE_URL) {
    const db = new pg.Client(process.env.DATABASE_URL); await db.connect();
    const h = crypto.createHash('sha256').update(t2).digest('hex');
    const row = (await db.query("select token_hash, expires_at - created_at as ttl from user_tokens where kind='reset_password' and token_hash=$1", [h])).rows[0];
    assert.ok(row, 'хэш токена в БД'); assert.equal((await db.query('select 1 from user_tokens where token_hash=$1', [t2])).rowCount, 0);
    assert.ok(row.ttl.minutes === 30 || (row.ttl.minutes === 30 && !row.ttl.hours), 'срок 30 минут');
    // истёкший токен
    await db.query("update user_tokens set expires_at = now() - interval '1 minute' where token_hash=$1", [h]); await db.end();
    assert.equal((await c.req('POST', '/auth/reset-password', { token: t2, password: NEW, confirm: NEW })).status, 400);
  }
});
