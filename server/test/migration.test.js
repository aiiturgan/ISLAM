// Миграция 002 не повреждает существующие данные: база строится по ИСХОДНОЙ схеме (001) с реальным пользователем, затем применяется 002.
// Рабочая БД не затрагивается: используется отдельная временная база huda_migration_test.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const server = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.TEST_DATABASE_URL || 'postgres://huda:huda_dev@127.0.0.1:54330/huda';
const ADMIN = BASE.replace(/\/[^/]+$/, '/postgres'), TMP = BASE.replace(/\/[^/]+$/, '/huda_migration_test');

test('старый пользователь, прогресс и контент сохраняются; вход старым паролем работает', async () => {
  const a = new pg.Client({ connectionString: ADMIN }); await a.connect();
  await a.query('drop database if exists huda_migration_test with (force)'); await a.query('create database huda_migration_test'); await a.end();
  const d = new pg.Client({ connectionString: TMP }); await d.connect();
  try {
    await d.query(fs.readFileSync(path.join(server, 'migrations', '001_init.sql'), 'utf8'));
    await d.query('create table schema_migrations (name text primary key, applied_at timestamptz default now())'); await d.query("insert into schema_migrations(name) values ('001_init.sql')");
    const hash = await bcrypt.hash('OldPassw0rd', 12);
    const uid = (await d.query("insert into users(email,password_hash,display_name) values ('old@example.com',$1,'Старый') returning id", [hash])).rows[0].id;
    await d.query("insert into modules(id,position,title) values ('m.t',1,'Модуль')"); await d.query("insert into lessons(id,module_id,position,title) values ('m.t.l1','m.t',1,'Урок')");
    await d.query("insert into user_progress(user_id,lesson_id,completed) values ($1,'m.t.l1',true)", [uid]);
    const r = spawnSync(process.execPath, ['src/cli.js', 'migrate'], { cwd: server, env: { ...process.env, DATABASE_URL: TMP }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr + r.stdout); assert.match(r.stdout, /002_verification_2fa/);
    const u = (await d.query("select email, password_hash, role, email_verified_at, totp_enabled from users where id=$1", [uid])).rows[0];
    assert.equal(u.email, 'old@example.com'); assert.equal(u.password_hash, hash, 'хэш пароля не изменён'); assert.equal(await bcrypt.compare('OldPassw0rd', u.password_hash), true);
    assert.equal((await d.query('select verification_required from users where id=$1', [uid])).rows[0].verification_required, false, 'старый аккаунт не блокируется');
    assert.equal(u.email_verified_at, null); assert.equal(u.totp_enabled, false); assert.equal(u.role, 'user');
    assert.equal((await d.query('select count(*)::int n from user_progress where user_id=$1 and completed', [uid])).rows[0].n, 1);
    assert.equal((await d.query('select count(*)::int n from lessons')).rows[0].n, 1);
    const again = spawnSync(process.execPath, ['src/cli.js', 'migrate'], { cwd: server, env: { ...process.env, DATABASE_URL: TMP }, encoding: 'utf8' });
    assert.equal(again.status, 0); assert.ok(!/применена/.test(again.stdout), 'повторный запуск ничего не применяет (идемпотентно)');
  } finally {
    await d.end(); const a2 = new pg.Client({ connectionString: ADMIN }); await a2.connect(); await a2.query('drop database if exists huda_migration_test with (force)'); await a2.end();
  }
});
