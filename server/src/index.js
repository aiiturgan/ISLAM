import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connect, migrate, close, q } from './db.js';
import { csrfGuard } from './auth.js';
import authRoutes from './routes/auth.js';
import contentRoutes from './routes/content.js';
import userRoutes from './routes/user.js';
import chatRoutes from './routes/chat.js';
import adminRoutes from './routes/admin.js';
import { ensureAdmin } from './cli.js';
import { importAll } from './importer.js';
import { mailEnabled, smtpConfigured, verifySmtp } from './mail.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
export const app = express();
app.set('trust proxy', process.env.TRUST_PROXY ? 1 : false);

app.use(helmet({
  contentSecurityPolicy: { useDefaults: true, directives: {
    'default-src': ["'self'"], 'script-src': ["'self'"], 'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'], 'img-src': ["'self'", 'data:', 'blob:'],
    'connect-src': ["'self'", 'https://api.aladhan.com', 'https://nominatim.openstreetmap.org'], 'object-src': ["'none'"], 'frame-ancestors': ["'none'"],
  } },
  crossOriginEmbedderPolicy: false,
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// ограничение частоты: общее и усиленное для входа/регистрации
app.use('/api', rateLimit({ windowMs: 15 * 60_000, limit: isProd ? 600 : 6000, standardHeaders: true, legacyHeaders: false, message: { error: 'rate_limit', message: 'Слишком много запросов. Попробуйте позже.' } }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: isProd ? 30 : 600, standardHeaders: true, legacyHeaders: false, message: { error: 'rate_limit', message: 'Слишком много попыток входа. Попробуйте позже.' } }));
app.use('/api', csrfGuard);

app.get('/api/health', async (req, res) => {
  const name = await q('select current_database() d').then((r) => r.rows[0].d, () => null); const db = !!name;
  const stage = process.env.VERCEL_ENV;
  res.status(db ? 200 : 503).json({ ok: db, db, stage, database: stage === 'preview' ? name : undefined, time: new Date().toISOString() });
});
app.use('/api', authRoutes);
app.use('/api', contentRoutes);
app.use('/api', chatRoutes);
app.use('/api', adminRoutes);
app.use('/api', userRoutes);                         // последним: внутри requireAuth
app.use('/api', (req, res) => res.status(404).json({ error: 'not_found', message: 'Маршрут не найден.' }));

// фронтенд (production-сборка)
const dist = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api') ? res.sendFile(path.join(dist, 'index.html')) : next()));
}
app.use((err, req, res, next) => {            // единый обработчик ошибок (без утечки деталей)
  console.error('[error]', req.method, req.path, err.message);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: 'server_error', message: isProd ? 'Внутренняя ошибка сервера.' : err.message });
});

export async function start(port = Number(process.env.PORT || 3000)) {
  // Без почты регистрация и восстановление пароля закрыты (503). В production это не должно быть тихим: останавливаемся с понятной причиной.
  if (isProd && !mailEnabled()) throw new Error('SMTP не настроен: задайте SMTP_USER и SMTP_PASSWORD (пароль приложения Gmail). Без них регистрация и восстановление пароля не работают.');
  await connect(); await migrate();
  const { rows } = await q('select count(*)::int n from modules');
  if (!rows[0].n) { console.log('[seed] база пуста — импорт content/'); await importAll({}); }
  await ensureAdmin();
  // проверка почты не задерживает запуск: результат появится в логе, как только Gmail ответит
  if (smtpConfigured()) verifySmtp().then((m) => console.log(m.ok ? '[mail] SMTP: соединение и вход успешны' : `[mail] ВНИМАНИЕ: SMTP недоступен или отклонил вход (${m.code}). Регистрация будет возвращать 503, пока это не исправлено.`));
  return new Promise((resolve) => { const s = app.listen(port, () => { console.log(`[huda] http://localhost:${port}`); resolve(s); }); });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = await start();
  const stop = async () => { srv.close(); await close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
