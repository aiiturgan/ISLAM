// Трекер намазов (prayer_log): CRUD, авторизация, изоляция пользователей, валидация.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from './helpers.js';

let n = 0;
const user = async () => { const c = await new Client().init(); const r = await c.req('POST', '/auth/register', { email: `pl${Date.now()}${++n}@example.com`, password: 'Passw0rdTest', display_name: 'Тест' }); assert.equal(r.status, 201); return c; };
const day = new Date().toISOString().slice(0, 10);

test('трекер намазов: создание, чтение, отмена; чужие данные недоступны; без входа — 401', async () => {
  const a = await user(), b = await user(), guest = await new Client().init();
  assert.equal((await guest.req('GET', `/prayer-log?from=${day}&to=${day}`)).status, 401);
  assert.equal((await guest.req('POST', '/prayer-log', { day, prayer: 'fajr', done: true })).status, 401);
  assert.equal((await a.req('POST', '/prayer-log', { day, prayer: 'fajr', done: true })).status, 200);       // create
  assert.equal((await a.req('POST', '/prayer-log', { day, prayer: 'fajr', done: true })).status, 200);       // идемпотентно
  assert.equal((await a.req('POST', '/prayer-log', { day, prayer: 'asr', done: true })).status, 200);
  const got = (await a.req('GET', `/prayer-log?from=${day}&to=${day}`)).json.log;                            // read
  assert.deepEqual(got.map((x) => x.prayer).sort(), ['asr', 'fajr']);
  assert.deepEqual((await b.req('GET', `/prayer-log?from=${day}&to=${day}`)).json.log, []);                   // изоляция
  assert.equal((await a.req('POST', '/prayer-log', { day, prayer: 'fajr', done: false })).status, 200);       // delete (отмена)
  assert.deepEqual((await a.req('GET', `/prayer-log?from=${day}&to=${day}`)).json.log.map((x) => x.prayer), ['asr']);
  assert.equal((await a.req('POST', '/prayer-log', { day, prayer: 'zzz', done: true })).status, 400);         // валидация
  assert.equal((await a.req('POST', '/prayer-log', { day: 'не-дата', prayer: 'fajr', done: true })).status, 400);
});
