// Использование: node src/cli.js migrate | seed [--reset] | setup | rebuild-chunks
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { connect, close, migrate, q, ROOT } from './db.js';
import { importAll, rebuildChunks } from './importer.js';

export async function ensureAdmin() {
  const email = (process.env.ADMIN_EMAIL || 'admin@huda.local').toLowerCase();
  const exists = await q('select 1 from users where role=$1 limit 1', ['admin']);
  if (exists.rowCount) return null;
  let password = process.env.ADMIN_PASSWORD; let generated = false;
  if (!password) { password = crypto.randomBytes(9).toString('base64url'); generated = true; }
  const hash = await bcrypt.hash(password, 12);
  await q(`insert into users(email,password_hash,display_name,role,email_verified_at) values ($1,$2,$3,'admin',now()) on conflict (email) do update set role='admin'`, [email, hash, process.env.ADMIN_NAME || 'Администратор']);
  if (generated) {
    fs.writeFileSync(path.join(ROOT, '.dev-admin.txt'), `email: ${email}\npassword: ${password}\n`);
    console.log(`[admin] создан администратор ${email}. Пароль записан в server/.dev-admin.txt (файл в .gitignore). Смените его после входа.`);
  } else console.log(`[admin] создан администратор ${email} (пароль из ADMIN_PASSWORD).`);
  return email;
}

const cmd = process.argv[2];
if (cmd) {
  await connect();
  try {
    await migrate();
    if (cmd === 'seed' || cmd === 'setup') { const r = await importAll({ reset: process.argv.includes('--reset') }); console.log('[seed]', r); }
    if (cmd === 'setup') await ensureAdmin();
    if (cmd === 'rebuild-chunks') console.log('[chunks]', await rebuildChunks());
  } finally { await close(); }
}
