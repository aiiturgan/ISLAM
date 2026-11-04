// Точка входа serverless-функции Vercel: тот же Express-приложение, подключение к внешнему PostgreSQL (DATABASE_URL).
import { app } from '../server/src/index.js';
import { connect } from '../server/src/db.js';

let ready;
export default async function handler(req, res) {
  try { ready ||= connect(); await ready; } catch (e) { ready = null; console.error('[db]', e.message); res.statusCode = 503; res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ error: 'db_unavailable', message: 'База данных недоступна. Проверьте DATABASE_URL.' })); }
  return app(req, res);
}
