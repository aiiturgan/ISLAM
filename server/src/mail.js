// Письмо подтверждения email через Gmail SMTP (nodemailer). Пароль — «пароль приложения» Google, только из переменных окружения.
// Без SMTP: письмо не отправляется (предупреждение в лог). Для локальных проверок: MAIL_OUTBOX=1 — письма пишутся в server/.dev-outbox/ (включать только в разработке).
import nodemailer from 'nodemailer';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './db.js';

export const appUrl = () => {
  // в Preview ссылки из писем должны вести на сам Preview, а не на боевой сайт
  const preview = process.env.VERCEL_ENV === 'preview' && (process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL);
  if (preview) return `https://${preview}`;
  // в Vercel Production без APP_URL ссылки ведут на боевой домен проекта, а не на localhost
  const prod = process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (process.env.APP_URL || (prod ? `https://${prod}` : 'http://localhost:3000')).replace(/\/$/, '');
};
// По умолчанию Gmail: достаточно SMTP_USER и SMTP_PASSWORD («пароль приложения»; пробелы из окна Google убираются).
export const smtpConfigured = () => !!(process.env.SMTP_USER && process.env.SMTP_PASSWORD);
const host = () => process.env.SMTP_HOST || 'smtp.gmail.com';
/** Есть ли куда отправлять письма. Без этого регистрация и восстановление пароля закрыты. */
export const mailEnabled = () => smtpConfigured() || !!process.env.MAIL_OUTBOX;
const port = () => Number(process.env.SMTP_PORT || 465);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const verifyTemplate = (url) => ({
  subject: 'HUDA: подтвердите email',
  text: `Подтвердите email: ${url} (ссылка действует 24 часа, работает один раз). Если вы не регистрировались — проигнорируйте письмо.`,
  html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;background:#fbf7ee;color:#103123"><h2 style="color:#0f5a3c">HUDA · هدى</h2><p>Спасибо за регистрацию! Подтвердите адрес — ссылка действует 24 часа.</p><p><a href="${esc(url)}" style="display:inline-block;padding:12px 20px;background:#0f5a3c;color:#fff;border-radius:8px;text-decoration:none">Подтвердить email</a></p><p style="font-size:12px;color:#555">Если кнопка не работает: ${esc(url)}</p></div>`,
});

export const resetTemplate = (url) => ({
  subject: 'HUDA: восстановление пароля',
  text: `Чтобы задать новый пароль, откройте ссылку: ${url} (действует 30 минут, работает один раз). Если вы не запрашивали восстановление — проигнорируйте письмо, пароль не изменится.`,
  html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;background:#fbf7ee;color:#103123"><h2 style="color:#0f5a3c">HUDA · هدى</h2><p>Вы запросили восстановление пароля. Ссылка действует 30 минут и работает один раз.</p><p><a href="${esc(url)}" style="display:inline-block;padding:12px 20px;background:#0f5a3c;color:#fff;border-radius:8px;text-decoration:none">Задать новый пароль</a></p><p style="font-size:12px;color:#555">Если кнопка не работает: ${esc(url)}<br>Не вы? Просто проигнорируйте письмо — пароль не изменится.</p></div>`,
});

// Бюджет времени. Функция Vercel живёт 30 с (vercel.json), а регистрация после неудачной отправки ещё должна откатить аккаунт и ответить.
// Поэтому: короткие таймауты шагов (Gmail отвечает за доли секунды, этого с большим запасом) и жёсткий общий дедлайн на всю отправку.
export const SMTP_TIMEOUTS = { connectionTimeout: 6_000, greetingTimeout: 6_000, socketTimeout: 10_000 };
export const SMTP_DEADLINE_MS = 15_000;

const transport = () => nodemailer.createTransport({
  host: host(), port: port(), secure: port() === 465, ...SMTP_TIMEOUTS,
  auth: { user: process.env.SMTP_USER, pass: host() === 'smtp.gmail.com' ? process.env.SMTP_PASSWORD.replace(/\s/g, '') : process.env.SMTP_PASSWORD },
});

/** Выполняет действие не дольше ms: иначе отклоняет с кодом ETIMEDOUT и закрывает транспорт (сокет не остаётся висеть). */
async function withDeadline(t, ms, run) {
  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => { const e = new Error('SMTP deadline'); e.code = 'ETIMEDOUT'; reject(e); }, ms); });
  try { return await Promise.race([run(), deadline]); } catch (e) { t.close(); throw e; } finally { clearTimeout(timer); }
}

/** Проверка SMTP при старте (подключение и вход, письмо не отправляется). Не бросает: возвращает { ok, code }. Пароль нигде не выводится. */
export async function verifySmtp() {
  if (!smtpConfigured()) return { ok: false, code: 'not_configured' };
  const t = transport();
  try { await withDeadline(t, SMTP_DEADLINE_MS, () => t.verify()); return { ok: true }; } catch (e) { return { ok: false, code: e.code || e.responseCode || 'error' }; }
}

/** Возвращает { sent, mode }. Ошибки не пробрасываются; вызывающий код сам решает, что делать с неотправленным письмом (регистрация откатывается). */
export async function sendMail(to, tpl) {
  try {
    if (smtpConfigured()) {
      const t = transport();
      await withDeadline(t, SMTP_DEADLINE_MS, () => t.sendMail({ from: process.env.SMTP_FROM || `HUDA <${process.env.SMTP_USER}>`, to, subject: tpl.subject, text: tpl.text, html: tpl.html }));
      return { sent: true, mode: 'smtp' };
    }
    if (process.env.MAIL_OUTBOX) {
      const dir = path.join(ROOT, '.dev-outbox'); fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`), JSON.stringify({ to, subject: tpl.subject, text: tpl.text }, null, 2));
      return { sent: true, mode: 'outbox' };
    }
    console.warn('[mail] SMTP не настроен — письмо не отправлено');
    return { sent: false, mode: 'none' };
  } catch (e) { console.error('[mail] ошибка отправки:', e.code || e.message); return { sent: false, mode: 'error' }; }
}
