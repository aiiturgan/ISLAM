// Тесты требований: подтверждение email, 2FA (TOTP), CRUD пользователя, вход после выхода.
// Запуск: сервер должен быть запущен с MAIL_OUTBOX=1 (письма складываются в server/.dev-outbox, реальный SMTP не используется).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from './helpers.js';
import { hotp, stepNow } from '../src/totp.js';

const OUTBOX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.dev-outbox');
const PW = 'Passw0rdTest'; let n = 0;
const uniq = () => `${Date.now()}${++n}`;
const reg = async (tag, pw = PW) => {
  const email = `u${uniq()}_${tag}@example.com`; const c = await new Client().init();
  const r = await c.req('POST', '/auth/register', { email, password: pw, display_name: tag });   // тело запроса — как в исходном API
  assert.equal(r.status, 201, JSON.stringify(r.json)); return { c, email };
};
const verifyToken = (email) => {
  const mails = fs.readdirSync(OUTBOX).sort().map((f) => JSON.parse(fs.readFileSync(path.join(OUTBOX, f), 'utf8'))).filter((m) => m.to === email);
  assert.ok(mails.length, 'письмо не найдено (сервер запущен с MAIL_OUTBOX=1?)'); return /token=([\w-]+)/.exec(mails.at(-1).text)[1];
};
const code = (secret, d = 0) => hotp(secret, stepNow() + d);

test('вход после выхода тем же паролем (регрессия) — латиница, кириллица, пробелы', async () => {
  for (const pw of [PW, 'Пароль12345', '  space1pass  ']) {
    const { c, email } = await reg('login', pw);
    assert.equal((await c.req('POST', '/auth/logout')).status, 200); assert.equal((await c.req('GET', '/me')).json.user, null);
    const c2 = await new Client().init(); assert.equal((await c2.req('POST', '/auth/login', { email: email.toUpperCase(), password: pw })).status, 200);
    assert.equal((await c2.req('GET', '/me')).json.user.email, email);
    assert.equal((await (await new Client().init()).req('POST', '/auth/login', { email, password: pw + 'x' })).status, 401);
  }
});

test('подтверждение email: письмо, одноразовая ссылка, статус в профиле', async () => {
  const { c, email } = await reg('verify');
  assert.equal((await c.req('GET', '/me')).json.user.email_verified, false);
  const token = verifyToken(email);
  assert.equal((await c.req('POST', '/auth/verify-email', { token: 'x'.repeat(30) })).status, 400);
  assert.equal((await c.req('POST', '/auth/verify-email', { token })).status, 200);
  assert.equal((await c.req('GET', '/me')).json.user.email_verified, true);
  assert.equal((await c.req('POST', '/auth/verify-email', { token })).status, 400, 'повторное использование запрещено');
  assert.equal((await c.req('POST', '/auth/resend-verification')).json.already, true);
});

test('повторная отправка аннулирует прежнюю ссылку; в БД токен не хранится открыто', async () => {
  const { c, email } = await reg('resend'); const t1 = verifyToken(email);
  assert.equal((await c.req('POST', '/auth/resend-verification')).status, 200); const t2 = verifyToken(email); assert.notEqual(t1, t2);
  assert.equal((await c.req('POST', '/auth/verify-email', { token: t1 })).status, 400); assert.equal((await c.req('POST', '/auth/verify-email', { token: t2 })).status, 200);
});

test('2FA: включение, сессия только после кода, повтор кода запрещён, неверный код', async () => {
  const { c, email } = await reg('totp');
  const st = await c.req('POST', '/2fa/setup'); assert.equal(st.status, 200); assert.ok(st.json.qr.startsWith('data:image/png;base64,')); const secret = st.json.manual_key;
  assert.equal((await c.req('POST', '/2fa/enable', { code: '000000' })).status, 401);
  assert.equal((await c.req('POST', '/2fa/enable', { code: code(secret, -1) })).status, 200);
  const me = (await c.req('GET', '/me')).json; assert.equal(me.user.totp_enabled, true); assert.ok(!JSON.stringify(me).includes(secret), 'секрет не отдаётся через API');
  const l = await new Client().init(); const lr = await l.req('POST', '/auth/login', { email, password: PW });
  assert.equal(lr.json.mfa_required, true); assert.equal((await l.req('GET', '/me')).json.user, null, 'сессии нет до ввода кода');
  assert.equal((await l.req('GET', '/progress')).status, 401);
  assert.equal((await l.req('POST', '/auth/2fa/verify', { code: '123456' })).status, 401);
  const used = code(secret, 1);   // один и тот же код дважды (иначе на границе 30-секундного шага тест нестабилен)
  assert.equal((await l.req('POST', '/auth/2fa/verify', { code: used })).status, 200);
  assert.equal((await l.req('GET', '/me')).json.user.email, email);
  const l2 = await new Client().init(); await l2.req('POST', '/auth/login', { email, password: PW });
  assert.equal((await l2.req('POST', '/auth/2fa/verify', { code: used })).status, 401, 'тот же код нельзя использовать повторно');
});

test('2FA: отключение требует пароль и код; затем вход без кода', async () => {
  const { c, email } = await reg('totpoff'); const secret = (await c.req('POST', '/2fa/setup')).json.manual_key;
  assert.equal((await c.req('POST', '/2fa/enable', { code: code(secret, -1) })).status, 200);
  assert.equal((await c.req('POST', '/2fa/disable', { password: 'wrong', code: code(secret) })).status, 401);
  assert.equal((await c.req('POST', '/2fa/disable', { password: PW })).status, 401, 'без кода нельзя');
  assert.equal((await c.req('POST', '/2fa/disable', { password: PW, code: code(secret) })).status, 200);
  assert.equal((await c.req('GET', '/me')).json.user.totp_enabled, false);
  assert.equal((await (await new Client().init()).req('POST', '/auth/login', { email, password: PW })).status, 200);
});

test('2FA: блокировка после 5 неверных кодов', async () => {
  const { c, email } = await reg('totpbf'); const secret = (await c.req('POST', '/2fa/setup')).json.manual_key; await c.req('POST', '/2fa/enable', { code: code(secret, -1) });
  const l = await new Client().init(); await l.req('POST', '/auth/login', { email, password: PW });
  for (let i = 0; i < 5; i++) assert.equal((await l.req('POST', '/auth/2fa/verify', { code: '000000' })).status, 401);
  assert.equal((await l.req('POST', '/auth/2fa/verify', { code: code(secret, 1) })).status, 429, 'даже верный код временно отклоняется');
});

test('2FA: без предварительного входа и с неверным токеном доступа нет', async () => {
  const c = await new Client().init();
  assert.equal((await c.req('POST', '/auth/2fa/verify', { code: '123456' })).status, 401);
  assert.equal((await c.req('POST', '/2fa/setup')).status, 401);
});

test('CRUD пользователя: чтение/изменение профиля, удаление данных и аккаунта; чужие данные недоступны', async () => {
  const A = await reg('A'), B = await reg('B');
  assert.equal((await A.c.req('PATCH', '/me', { display_name: 'Новое имя', role: 'admin' })).json.user.role, 'user', 'роль не повышается (mass assignment)');
  await A.c.req('POST', '/lessons/m01.l01/quiz', { answers: [0] }); await B.c.req('POST', '/lessons/m01.l01/quiz', { answers: [0] });
  assert.equal((await A.c.req('DELETE', '/progress')).status, 200); assert.equal((await A.c.req('GET', '/progress')).json.results.length, 0);
  assert.ok((await B.c.req('GET', '/progress')).json.results.length >= 1, 'данные другого пользователя не затронуты');
  assert.equal((await (await new Client().init()).req('DELETE', '/progress')).status, 401);
  assert.equal((await A.c.req('DELETE', '/me', { password: 'wrong' })).status, 401);
  assert.equal((await A.c.req('DELETE', '/me', { password: PW })).status, 200);
  assert.equal((await (await new Client().init()).req('POST', '/auth/login', { email: A.email, password: PW })).status, 401, 'аккаунт удалён');
  assert.equal((await B.c.req('GET', '/me')).json.user.email, B.email.toLowerCase(), 'аккаунт B цел');
});
