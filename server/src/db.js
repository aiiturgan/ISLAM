import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
let embedded = null;
export let pool = null;

/** Адрес БД. Vercel Preview НИКОГДА не работает с боевой базой: только PREVIEW_DATABASE_URL или отдельная база на том же сервере. */
export function databaseUrl(env = process.env) {
  if (env.VERCEL_ENV !== 'preview') return env.DATABASE_URL;
  if (env.PREVIEW_DATABASE_URL) return env.PREVIEW_DATABASE_URL;
  if (!env.DATABASE_URL) return undefined;
  const u = new URL(env.DATABASE_URL); const name = env.PREVIEW_DB_NAME || 'huda_preview';
  if (u.pathname === '/' + name) throw new Error('Preview-база совпадает с боевой');
  u.pathname = '/' + name;
  return u.toString();
}
/** Подключение: DATABASE_URL (внешний PostgreSQL) либо встроенный PostgreSQL для разработки. */
export async function connect() {
  if (pool) return pool;
  let url = databaseUrl();
  if (!url) {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    const dir = path.join(ROOT, '.pgdata');
    const port = Number(process.env.EMBEDDED_PG_PORT || 54330);
    const fresh = !fs.existsSync(path.join(dir, 'PG_VERSION'));
    url = `postgres://huda:huda_dev@127.0.0.1:${port}/huda`;
    // если встроенный PostgreSQL уже запущен (другим процессом) — просто подключаемся
    const probe = new pg.Client({ connectionString: url, connectionTimeoutMillis: 1500 });
    const already = await probe.connect().then(() => true, () => false);
    if (already) await probe.end();
    if (!already) {
    embedded = new EmbeddedPostgres({ databaseDir: dir, user: 'huda', password: 'huda_dev', port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale-provider=icu', '--icu-locale=ru-RU', '--locale=C'], onLog: process.env.PG_DEBUG ? console.log : () => {}, onError: process.env.PG_DEBUG ? console.error : () => {} });
    if (fresh) await embedded.initialise();
    await embedded.start();
    if (fresh) await embedded.createDatabase('huda');
    }
    console.log(`[db] встроенный PostgreSQL запущен на порту ${port}`);
  }
  pool = new pg.Pool({ connectionString: url, max: 10 });
  await pool.query('select 1');
  return pool;
}

export async function close() {
  if (pool) await pool.end();
  if (embedded) await embedded.stop();
  pool = null; embedded = null;
}

export const q = (text, params) => pool.query(text, params);

export async function migrate() {
  await q(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz default now())`);
  const dir = path.join(ROOT, 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    const done = await q('select 1 from schema_migrations where name=$1', [f]);
    if (done.rowCount) continue;
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await client.query('insert into schema_migrations(name) values ($1)', [f]);
      await client.query('commit');
      console.log('[migrate] применена', f);
    } catch (e) { await client.query('rollback'); throw e; } finally { client.release(); }
  }
}
