// Vercel Preview не должен подключаться к боевой базе.
import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseUrl } from '../src/db.js';
import { appUrl } from '../src/mail.js';

const PROD = 'postgres://u:p@host.example/neondb?sslmode=require';
test('Preview использует отдельную базу, production — боевую', () => {
  assert.equal(databaseUrl({ DATABASE_URL: PROD }), PROD);
  assert.equal(databaseUrl({ DATABASE_URL: PROD, VERCEL_ENV: 'production' }), PROD);
  assert.equal(databaseUrl({ DATABASE_URL: PROD, VERCEL_ENV: 'preview' }), 'postgres://u:p@host.example/huda_preview?sslmode=require');
  assert.equal(databaseUrl({ DATABASE_URL: PROD, VERCEL_ENV: 'preview', PREVIEW_DATABASE_URL: 'postgres://x@y/z' }), 'postgres://x@y/z');
  assert.throws(() => databaseUrl({ DATABASE_URL: PROD, VERCEL_ENV: 'preview', PREVIEW_DB_NAME: 'neondb' }));
});

test('ссылки в письмах: Preview — свой адрес, Production — APP_URL или боевой домен', () => {
  const keys = ['VERCEL_ENV', 'VERCEL_BRANCH_URL', 'VERCEL_PROJECT_PRODUCTION_URL', 'APP_URL'];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const set = (o) => keys.forEach((k) => (o[k] === undefined ? delete process.env[k] : (process.env[k] = o[k])));
  try {
    set({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'huda.example.app' }); assert.equal(appUrl(), 'https://huda.example.app');
    set({ VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'huda.example.app', APP_URL: 'https://own.example/' }); assert.equal(appUrl(), 'https://own.example');
    set({ VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: 'branch.example.app', APP_URL: 'https://own.example' }); assert.equal(appUrl(), 'https://branch.example.app');
    set({}); assert.equal(appUrl(), 'http://localhost:3000');
  } finally { set(saved); }
});
