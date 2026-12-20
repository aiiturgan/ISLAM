// Общие помощники для интеграционных тестов (HTTP-клиент с cookie-jar и CSRF).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const OUTBOX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.dev-outbox');
export const BASE = process.env.BASE_URL || 'http://localhost:3000';
export class Client {
  constructor(base = BASE) { this.base = base; this.jar = {}; }
  async req(method, path, body, headers = {}) {
    const csrf = this.jar.huda_csrf;
    const res = await fetch(this.base + '/api' + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(csrf && method !== 'GET' ? { 'x-csrf-token': csrf } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); const val = v.join('='); if (val) this.jar[k] = val; else delete this.jar[k]; }
    let json = null; try { json = await res.json(); } catch {}
    return { status: res.status, json };
  }
  async init() { await this.req('GET', '/csrf'); return this; }
}
/** Регистрация + переход по ссылке из письма + вход: возвращает ответ входа, клиент получает сессию. */
export async function signUp(c, email, password, display_name) {
  const r = await c.req('POST', '/auth/register', { email, password, display_name });
  if (r.status !== 201 || !r.json.verification_required) return r;
  const v = await c.req('POST', '/auth/verify-email', { token: mailToken(email) });
  if (v.status !== 200) return v;
  const l = await c.req('POST', '/auth/login', { email, password });
  return { status: l.status === 200 ? 201 : l.status, json: l.json };
}
export function mailToken(email) {
  const mails = fs.readdirSync(OUTBOX).sort().map((f) => JSON.parse(fs.readFileSync(path.join(OUTBOX, f), 'utf8'))).filter((m) => m.to === email.toLowerCase() && /verify-email/.test(m.text));
  if (!mails.length) throw new Error('письмо не найдено (сервер запущен с MAIL_OUTBOX=1?)');
  return /token=([\w-]+)/.exec(mails.at(-1).text)[1];
}
export const uniq = () => `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
/** Адрес тестовой БД (та же, что у запущенного сервера). Никогда не боевая: по умолчанию встроенный PostgreSQL разработки. */
export const dbUrl = () => process.env.DATABASE_URL || process.env.TEST_DATABASE_URL || 'postgres://huda:huda_dev@127.0.0.1:54330/huda';
