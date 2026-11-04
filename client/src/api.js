// Клиент API: cookie-сессия (httpOnly) + CSRF double-submit. Секретов на клиенте нет.
const getCookie = (n) => document.cookie.split('; ').find((c) => c.startsWith(n + '='))?.split('=')[1];

async function ensureCsrf() {
  if (!getCookie('huda_csrf')) await fetch('/api/csrf', { credentials: 'same-origin' });
}

export class ApiError extends Error {
  constructor(status, data) { super(data?.message || 'Ошибка запроса'); this.status = status; this.code = data?.error; this.field = data?.field; }
}

export async function api(path, { method = 'GET', body } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (method !== 'GET') { await ensureCsrf(); opts.headers['x-csrf-token'] = getCookie('huda_csrf') || ''; }
  if (body !== undefined) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(body); }
  let res;
  try { res = await fetch('/api' + path, opts); } catch { throw new ApiError(0, { message: 'Нет соединения с сервером. Проверьте интернет.' }); }
  let data = null; try { data = await res.json(); } catch { /* пустой ответ */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
export const get = (p) => api(p);
export const post = (p, body) => api(p, { method: 'POST', body: body ?? {} });
export const put = (p, body) => api(p, { method: 'PUT', body });
export const patch = (p, body) => api(p, { method: 'PATCH', body });
export const del = (p, body) => api(p, { method: 'DELETE', body });
