import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post, del } from '../api';
import { useAuth } from '../auth';
import { Spinner, useToast } from '../components';

const digits = (v) => v.replace(/\D/g, '').slice(0, 6);
const anyCode = (v) => v.replace(/[^0-9a-fA-F-]/g, '').slice(0, 11);   // код приложения или резервный

function RecoveryCodes({ codes, onClose }) {
  return (
    <div className="stack">
      <div className="notice warn small">Сохраните резервные коды: каждый работает один раз и заменяет код из приложения. Больше они не будут показаны.</div>
      <pre style={{ userSelect: 'all', margin: 0 }}>{codes.join('\n')}</pre>
      <div><button type="button" className="btn primary" onClick={onClose}>Я сохранил(а) коды</button></div>
    </div>);
}

/** Настройка TOTP: QR-код → код из приложения → включено. */
export function TwoFactorSetup({ onDone, onCancel }) {
  const [codes, setCodes] = useState(null);
  const [qr, setQr] = useState(null); const [key, setKey] = useState(''); const [code, setCode] = useState(''); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const start = async () => { setBusy(true); setErr(null); try { const r = await post('/2fa/setup'); setQr(r.qr); setKey(r.manual_key); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const enable = async (e) => { e.preventDefault(); setBusy(true); setErr(null); try { setCodes((await post('/2fa/enable', { code })).recovery_codes); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  if (codes) return <RecoveryCodes codes={codes} onClose={onDone} />;
  if (!qr) return (
    <div className="stack">
      <p className="muted small">Понадобится приложение-аутентификатор: Google Authenticator, Microsoft Authenticator или совместимое.</p>
      {err && <div className="notice err" role="alert">{err}</div>}
      <div className="row"><button className="btn primary" onClick={start} disabled={busy}>{busy ? <Spinner /> : 'Начать настройку'}</button><button className="btn" onClick={onCancel}>Отмена</button></div>
    </div>);
  return (
    <form className="stack" onSubmit={enable}>
      <p className="small">1. Отсканируйте QR-код в приложении. 2. Введите 6-значный код.</p>
      <img src={qr} alt="QR-код для приложения-аутентификатора" width="200" height="200" style={{ background: '#fff', padding: 8, borderRadius: 8, alignSelf: 'center' }} />
      <details className="small"><summary>Не получается отсканировать?</summary>Введите ключ вручную: <code style={{ userSelect: 'all', wordBreak: 'break-all' }}>{key}</code></details>
      <div className="field"><label htmlFor="otp">Код из приложения</label><input id="otp" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(digits(e.target.value))} required /></div>
      {err && <div className="notice err" role="alert">{err}</div>}
      <div className="row"><button className="btn primary" disabled={busy || code.length !== 6}>{busy ? <Spinner /> : 'Подтвердить и включить'}</button><button type="button" className="btn" onClick={onCancel}>Отмена</button></div>
    </form>);
}

/** Карточка профиля: включить / отключить 2FA (отключение — пароль + текущий код). */
export function TwoFactorCard() {
  const { user, refresh } = useAuth(); const toast = useToast();
  const [mode, setMode] = useState(null); const [f, setF] = useState({ password: '', code: '' }); const [err, setErr] = useState(null);
  const [codes, setCodes] = useState(null);
  const renew = async () => { setErr(null); try { setCodes((await post('/2fa/recovery-codes', f)).recovery_codes); setF({ password: '', code: '' }); } catch (x) { setErr(x.message); } };
  const off = async (e) => { e.preventDefault(); setErr(null); try { await post('/2fa/disable', f); toast('2FA отключена'); setMode(null); setF({ password: '', code: '' }); await refresh(); } catch (x) { setErr(x.message); } };
  return (
    <div className="card stack">
      <h3 style={{ margin: 0 }}>Двухфакторная аутентификация (2FA)</h3>
      <p className="small muted">Статус: <b>{user.totp_enabled ? 'включена' : 'отключена'}</b>. При входе, кроме пароля, потребуется код из приложения.</p>
      {!user.totp_enabled && mode !== 'setup' && <div><button className="btn primary" onClick={() => setMode('setup')}>Включить 2FA</button></div>}
      {mode === 'setup' && <TwoFactorSetup onDone={async () => { setMode(null); toast('2FA включена'); await refresh(); }} onCancel={() => setMode(null)} />}
      {codes && <RecoveryCodes codes={codes} onClose={() => { setCodes(null); setMode(null); }} />}
      {user.totp_enabled && mode !== 'disable' && <div><button className="btn" onClick={() => setMode('disable')}>Отключить 2FA / новые резервные коды</button></div>}
      {mode === 'disable' && !codes && <form className="stack" onSubmit={off}>
        <p className="small">Подтвердите личность: пароль и текущий код из приложения.</p>
        <div className="field"><label htmlFor="dp">Пароль</label><input id="dp" type="password" autoComplete="current-password" className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></div>
        <div className="field"><label htmlFor="dc">Код из приложения или резервный</label><input id="dc" className="input" maxLength={11} value={f.code} onChange={(e) => setF({ ...f, code: anyCode(e.target.value) })} required /></div>
        {err && <div className="notice err">{err}</div>}
        <div className="row"><button className="btn danger">Отключить</button><button type="button" className="btn" onClick={renew}>Новые резервные коды</button><button type="button" className="btn" onClick={() => setMode(null)}>Отмена</button></div></form>}
    </div>);
}

/** Удаление собственного аккаунта (пароль + код 2FA, если включена). */
export function DeleteAccountCard() {
  const { user, setUser } = useAuth(); const nav = useNavigate(); const toast = useToast();
  const [open, setOpen] = useState(false); const [f, setF] = useState({ password: '', code: '' }); const [err, setErr] = useState(null);
  const resetProgress = async () => { if (!confirm('Удалить весь прогресс, результаты тестов и историю обучения? Аккаунт останется.')) return; await del('/progress'); toast('Учебные данные удалены'); };
  const remove = async (e) => { e.preventDefault(); if (!confirm('Удалить аккаунт и все связанные данные безвозвратно?')) return; setErr(null); try { await del('/me', f.code ? f : { password: f.password }); toast('Аккаунт удалён'); setUser(null); nav('/'); } catch (x) { setErr(x.message); } };
  return (
    <div className="card stack"><h3 style={{ margin: 0 }}>Мои данные</h3>
      <div><button className="btn" onClick={resetProgress}>Сбросить мой прогресс и результаты тестов</button></div>
      {!open ? <div><button className="btn danger" onClick={() => setOpen(true)}>Удалить аккаунт…</button></div> : <form className="stack" onSubmit={remove}>
        <div className="notice warn small">Будут удалены профиль, прогресс, результаты, закладки и диалоги с ассистентом. Действие необратимо.</div>
        <div className="field"><label htmlFor="xp">Пароль</label><input id="xp" type="password" autoComplete="current-password" className="input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></div>
        {user.totp_enabled && <div className="field"><label htmlFor="xc">Код 2FA или резервный</label><input id="xc" className="input" maxLength={11} value={f.code} onChange={(e) => setF({ ...f, code: anyCode(e.target.value) })} required /></div>}
        {err && <div className="notice err">{err}</div>}
        <div className="row"><button className="btn danger">Удалить навсегда</button><button type="button" className="btn" onClick={() => setOpen(false)}>Отмена</button></div></form>}
    </div>);
}
