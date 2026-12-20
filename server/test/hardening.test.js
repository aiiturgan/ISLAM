// Исправления по аудиту: обязательная почта, откат аккаунта при сбое SMTP, отсутствие AI-ключей, nginx real IP.
// Тесту нужен PostgreSQL (DATABASE_URL либо встроенный на 54330) — это тестовая БД, не боевая. Отдельные серверы стартуют на своих портах.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { Client, signUp, uniq, dbUrl } from './helpers.js';
import { SMTP_TIMEOUTS, SMTP_DEADLINE_MS } from '../src/mail.js';

const server = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.join(server, '..');
const NO_MAIL_AI = { SMTP_USER: '', SMTP_PASSWORD: '', SMTP_HOST: '', MAIL_OUTBOX: '', GEMINI_API_KEY: '', ANTHROPIC_API_KEY: '' };
const children = [];
after(() => { for (const c of children) c.kill(); });

async function startServer(port, env) {
  const child = spawn(process.execPath, ['src/index.js'], { cwd: server, env: { ...process.env, DATABASE_URL: dbUrl(), PORT: String(port), NODE_ENV: 'development', ...NO_MAIL_AI, ...env }, stdio: 'ignore' });
  children.push(child);
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${port}/api/health`)).ok) return `http://localhost:${port}`; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error('сервер не стартовал');
}

test('production без SMTP не стартует и называет причину (а не молча закрывает регистрацию)', () => {
  const r = spawnSync(process.execPath, ['src/index.js'], { cwd: server, encoding: 'utf8', timeout: 20000, env: { ...process.env, ...NO_MAIL_AI, NODE_ENV: 'production', JWT_SECRET: 'test-only-secret', DATABASE_URL: dbUrl(), PORT: '3198' } });
  assert.notEqual(r.status, 0, 'процесс должен завершиться с ошибкой');
  assert.match(r.stderr, /SMTP_USER и SMTP_PASSWORD/);
});

test('сбой SMTP: аккаунт не создаётся, email остаётся свободным, ответ понятный', async () => {
  // SMTP «настроен», но недоступен (порт 1 никто не слушает)
  const base = await startServer(3197, { SMTP_USER: 'broken@example.com', SMTP_PASSWORD: 'x', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1' });
  const c = await new Client(base).init(); const email = `smtpfail${uniq()}@example.com`;
  const r = await c.req('POST', '/auth/register', { email, password: 'Passw0rdTest', display_name: 'X' });
  assert.equal(r.status, 503, JSON.stringify(r.json)); assert.equal(r.json.error, 'mail_failed');
  const db = new pg.Client(dbUrl()); await db.connect();
  try {
    assert.equal((await db.query('select count(*)::int n from users where email=$1', [email])).rows[0].n, 0, 'зависший аккаунт не должен остаться');
  } finally { await db.end(); }
  const again = await c.req('POST', '/auth/register', { email, password: 'Passw0rdTest', display_name: 'X' });
  assert.equal(again.status, 503, 'повтор — снова понятная ошибка почты, а не «пользователь уже существует»');
});

test('SMTP не настроен совсем: регистрация и восстановление честно отвечают 503 и ничего не создают', async () => {
  const base = await startServer(3196, {});   // dev-режим без SMTP и без MAIL_OUTBOX
  const c = await new Client(base).init(); const email = `nomail${uniq()}@example.com`;
  assert.equal((await c.req('POST', '/auth/register', { email, password: 'Passw0rdTest', display_name: 'X' })).json.error, 'mail_not_configured');
  assert.equal((await c.req('POST', '/auth/forgot-password', { email })).status, 503);
  const db = new pg.Client(dbUrl()); await db.connect();
  try { assert.equal((await db.query('select count(*)::int n from users where email=$1', [email])).rows[0].n, 0); } finally { await db.end(); }
});

test('без Gemini и Anthropic ключей работают регистрация, вход, восстановление пароля, обучение и намаз; ассистент отдельно отключён', async () => {
  const base = await startServer(3195, { MAIL_OUTBOX: '1' });
  const c = await new Client(base).init(); const email = `noai${uniq()}@example.com`;
  const s = await signUp(c, email, 'Passw0rdTest', 'NoAI'); assert.equal(s.status, 201, JSON.stringify(s.json));
  assert.equal((await c.req('POST', '/auth/forgot-password', { email })).status, 200);
  assert.equal((await c.req('GET', '/modules')).status, 200);
  assert.equal((await c.req('GET', '/lessons/m03.l02')).status, 200);
  assert.equal((await c.req('POST', '/prayer-log', { day: '2026-01-01', prayer: 'fajr', done: true })).status, 200);
  assert.equal((await c.req('GET', '/progress')).status, 200);
  const st = await c.req('GET', '/chat/status'); assert.equal(st.json.configured, false); assert.equal(st.json.provider, null);
  const chat = await c.req('POST', '/chat', { message: 'Что такое намаз?' });
  assert.equal(chat.json.error, 'ai_not_configured', 'ассистент честно сообщает, что не настроен, и не ломает остальное');
});

// ---------- SMTP: бюджет времени (Vercel убивает функцию через 30 с — откат аккаунта должен успеть)
/** Поддельный SMTP-сервер. mode: ok (отвечает с задержкой delay на каждую команду) | silent (принял соединение, молчит) | greet-only (поздоровался и молчит). */
function fakeSmtp({ delay = 0, mode = 'ok' } = {}) {
  const mails = []; const sockets = new Set();
  const srv = net.createServer((sock) => {
    sockets.add(sock); sock.on('close', () => sockets.delete(sock)); sock.on('error', () => {});
    if (mode === 'silent') return;
    sock.write('220 fake ESMTP\r\n'); if (mode === 'greet-only') return;
    let buf = '', body = '', inData = false;
    const reply = (t) => setTimeout(() => { if (!sock.destroyed) sock.write(t); }, delay);
    sock.on('data', (d) => {
      if (inData) { body += d.toString('latin1'); if (body.includes('\r\n.\r\n')) { inData = false; mails.push(body); body = ''; reply('250 queued\r\n'); } return; }
      buf += d.toString('latin1'); let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const c = buf.slice(0, i).toUpperCase(); buf = buf.slice(i + 2);
        if (c.startsWith('EHLO') || c.startsWith('HELO')) reply('250-fake\r\n250 AUTH PLAIN\r\n');
        else if (c.startsWith('AUTH')) reply('235 ok\r\n');
        else if (c.startsWith('DATA')) { inData = true; reply('354 go\r\n'); body = buf; buf = ''; break; }
        else if (c.startsWith('QUIT')) { reply('221 bye\r\n'); setTimeout(() => sock.end(), delay + 20); }
        else reply('250 ok\r\n');
      }
    });
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ port: srv.address().port, mails, close: () => { for (const x of sockets) x.destroy(); srv.close(); } })));
}
const smtpEnv = (port) => ({ SMTP_USER: 'huda@example.com', SMTP_PASSWORD: 'x', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port) });
async function registerVia(serverPort, smtp) {
  const base = await startServer(serverPort, smtpEnv(smtp.port));
  const c = await new Client(base).init(); const email = `budget${uniq()}@example.com`;
  const t = Date.now(); const r = await c.req('POST', '/auth/register', { email, password: 'Passw0rdTest', display_name: 'B' });
  const db = new pg.Client(dbUrl()); await db.connect();
  const users = (await db.query('select count(*)::int n from users where email=$1', [email])).rows[0].n; await db.end();
  return { r, users, sec: (Date.now() - t) / 1000, email };
}

test('SMTP: бюджет времени регистрации укладывается в лимит Vercel 30 с с запасом не менее 10 с', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(repo, 'vercel.json'), 'utf8')).functions['api/index.js'].maxDuration * 1000;
  assert.ok(SMTP_DEADLINE_MS + 10_000 <= vercel, `дедлайн ${SMTP_DEADLINE_MS} мс + запас 10 с должен быть ≤ ${vercel} мс`);
  assert.ok(Math.max(...Object.values(SMTP_TIMEOUTS)) <= SMTP_DEADLINE_MS, 'таймаут шага не больше общего дедлайна');
  assert.ok(SMTP_TIMEOUTS.connectionTimeout >= 5000 && SMTP_TIMEOUTS.greetingTimeout >= 5000 && SMTP_TIMEOUTS.socketTimeout >= 8000, 'не короче, чем нужно живому Gmail');
});

test('SMTP: нормальный и умеренно медленный сервер (0,7 с на шаг) — письмо уходит, регистрация успешна, аккаунт остаётся', async () => {
  const smtp = await fakeSmtp({ delay: 700 });
  try {
    const { r, users, sec } = await registerVia(3194, smtp);
    assert.equal(r.status, 201, JSON.stringify(r.json)); assert.equal(r.json.delivered, true); assert.equal(users, 1);
    assert.equal(smtp.mails.length, 1, 'письмо дошло до SMTP'); assert.ok(sec < 10, `заняло ${sec} с`);
  } finally { smtp.close(); }
});

test('SMTP: сервер отвечает медленно на каждом шаге (3 с, суммарно дольше дедлайна) — 503 вовремя, аккаунт откатан', async () => {
  const smtp = await fakeSmtp({ delay: 3000 });
  try {
    const { r, users, sec } = await registerVia(3193, smtp);
    assert.equal(r.status, 503); assert.equal(r.json.error, 'mail_failed'); assert.equal(users, 0, 'аккаунт откатан');
    assert.ok(sec < 20, `ответ за ${sec} с: должен уложиться в бюджет с запасом до 30 с`);
  } finally { smtp.close(); }
});

test('SMTP: приветствие и тишина — 503 по таймауту сокета, аккаунт откатан', async () => {
  const smtp = await fakeSmtp({ mode: 'greet-only' });
  try {
    const { r, users, sec } = await registerVia(3192, smtp);
    assert.equal(r.status, 503); assert.equal(users, 0); assert.ok(sec < 16, `ответ за ${sec} с`);
  } finally { smtp.close(); }
});

test('SMTP: соединение принято, но приветствия нет — 503 по таймауту приветствия, аккаунт откатан', async () => {
  const smtp = await fakeSmtp({ mode: 'silent' });
  try {
    const { r, users, sec } = await registerVia(3191, smtp);
    assert.equal(r.status, 503); assert.equal(users, 0); assert.ok(sec < 12, `ответ за ${sec} с`);
  } finally { smtp.close(); }
});

// ---------- конфигурация деплоя
const read = (...p) => fs.readFileSync(path.join(repo, ...p), 'utf8');
test('деплой-конфигурация: compose требует SMTP, nginx принимает реальный IP только от частных сетей, AI-ключи необязательны', () => {
  const compose = read('docker-compose.yml');
  assert.match(compose, /SMTP_USER: \$\{SMTP_USER:\?/); assert.match(compose, /SMTP_PASSWORD: \$\{SMTP_PASSWORD:\?/);
  assert.match(compose, /GEMINI_API_KEY: \$\{GEMINI_API_KEY:-\}/, 'AI-ключи необязательны'); assert.match(compose, /ANTHROPIC_API_KEY: \$\{ANTHROPIC_API_KEY:-\}/);
  const nginx = read('docker/nginx/proxy.conf');
  assert.match(nginx, /real_ip_header X-Forwarded-For;/); assert.match(nginx, /set_real_ip_from 172\.16\.0\.0\/12;/);
  assert.ok(!/set_real_ip_from (0\.0\.0\.0\/0|::\/0)/.test(nginx), 'нельзя доверять X-Forwarded-For от любых адресов');
  assert.match(read('.env.example'), /^SMTP_USER=/m);
});

test('порт сайта слушает только 127.0.0.1: по умолчанию и жёстко в production-надстройке; .env.example не советует открывать порт наружу', () => {
  assert.match(read('docker-compose.yml'), /"\$\{HTTP_BIND:-127\.0\.0\.1\}:\$\{HTTP_PORT:-8080\}:8080"/);
  const prod = read('docker-compose.prod.yml');
  assert.match(prod, /ports: !override\s*\n\s*- "127\.0\.0\.1:\$\{HTTP_PORT:-8080\}:8080"/, 'production публикует порт только на localhost и игнорирует HTTP_BIND');
  assert.ok(!/HTTP_PORT=80\b/.test(prod), 'прежний совет открыть порт 80 убран');
  const env = read('.env.example');
  assert.match(env, /^HTTP_PORT=8080\b/m); assert.ok(!/HTTP_PORT=(80\b|0\.0\.0\.0)/.test(env) && !/задайте 80/.test(env));
  assert.ok(!/^HTTP_BIND=0\.0\.0\.0/m.test(env), 'публичная привязка не включена в примере');
  for (const f of ['AWS_DEPLOYMENT.md', 'AWS_TOMORROW.md', 'DOCKER_GUIDE.md']) assert.ok(!/HTTP_PORT=(80\b|127\.0\.0\.1)/.test(read(f)), `${f}: устаревший формат HTTP_PORT`);
});

test('инструкции AWS: нет заглушек, клонируется main, описано состояние после слияния; скрипт ВМ по умолчанию берёт main', () => {
  for (const f of ['AWS_DEPLOYMENT.md', 'AWS_TOMORROW.md', 'DOCKER_GUIDE.md', 'HANDOFF.md']) assert.ok(!/ВЕТКА(_С_ПРАВКАМИ_ШАГА_2)?\b/.test(read(f)), `${f}: заглушка ветки`);
  for (const f of ['AWS_DEPLOYMENT.md', 'AWS_TOMORROW.md']) assert.match(read(f), /git clone --branch main https:\/\/github\.com\/aiiturgan\/ISLAM\.git/);
  assert.match(read('AWS_DEPLOYMENT.md'), /после слияния/);
  assert.match(read('deploy/ec2-user-data.sh'), /BRANCH="\$\{BRANCH:-main\}"/);
  assert.ok(!/Известное ограничение: за Caddy/.test(read('AWS_DEPLOYMENT.md')), 'устаревшее ограничение про общие лимиты снято');
});

test('GitHub Actions запускается и при push в feature-ветку, и при push в main', () => {
  assert.match(read('.github/workflows/docker.yml'), /on:\s*\n\s*push:\s*\n\s*branches: \[feature\/university-requirements-minimal, main\]/);
});
