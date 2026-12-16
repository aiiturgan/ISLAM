// Vercel Preview не должен подключаться к боевой базе.
import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseUrl } from '../src/db.js';

const PROD = 'postgres://u:p@host.example/neondb?sslmode=require';
test('Preview использует отдельную базу, production — боевую', () => {
  assert.equal(databaseUrl({ DATABASE_URL: PROD }), PROD);
  assert.equal(databaseUrl({ DATABASE_URL: PROD, VERCEL_ENV: 'production' }), PROD);
  assert.equal(databaseUrl({ DATABASE_URL: PROD, VERCEL_ENV: 'preview' }), 'postgres://u:p@host.example/huda_preview?sslmode=require');
  assert.equal(databaseUrl({ DATABASE_URL: PROD, VERCEL_ENV: 'preview', PREVIEW_DATABASE_URL: 'postgres://x@y/z' }), 'postgres://x@y/z');
  assert.throws(() => databaseUrl({ DATABASE_URL: PROD, VERCEL_ENV: 'preview', PREVIEW_DB_NAME: 'neondb' }));
});
