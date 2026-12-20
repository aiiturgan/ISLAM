// Исправления по аудиту: обязательная почта, откат аккаунта при сбое SMTP, отсутствие AI-ключей, nginx real IP.
// Тесту нужен PostgreSQL (DATABASE_URL либо встроенный на 54330) — это тестовая БД, не боевая. Отдельные серверы стартуют на своих портах.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { Client, signUp, uniq, dbUrl } from './helpers.js';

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

test('деплой-конфигурация: compose требует SMTP, nginx принимает реальный IP только от частных сетей, Docker-образ не требует AI-ключей', () => {
  const compose = fs.readFileSync(path.join(repo, 'docker-compose.yml'), 'utf8');
  assert.match(compose, /SMTP_USER: \$\{SMTP_USER:\?/); assert.match(compose, /SMTP_PASSWORD: \$\{SMTP_PASSWORD:\?/);
  assert.match(compose, /GEMINI_API_KEY: \$\{GEMINI_API_KEY:-\}/, 'AI-ключи необязательны'); assert.match(compose, /ANTHROPIC_API_KEY: \$\{ANTHROPIC_API_KEY:-\}/);
  const nginx = fs.readFileSync(path.join(repo, 'docker/nginx/proxy.conf'), 'utf8');
  assert.match(nginx, /real_ip_header X-Forwarded-For;/); assert.match(nginx, /set_real_ip_from 172\.16\.0\.0\/12;/);
  assert.ok(!/set_real_ip_from (0\.0\.0\.0\/0|::\/0)/.test(nginx), 'нельзя доверять X-Forwarded-For от любых адресов');
  assert.match(fs.readFileSync(path.join(repo, '.env.example'), 'utf8'), /^SMTP_USER=/m);
});
