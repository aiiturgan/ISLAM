// Общие помощники для интеграционных тестов (HTTP-клиент с cookie-jar и CSRF).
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
export const uniq = () => `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
