import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { post } from '../api';
import { useAuth } from '../auth';
import { Logo, Spinner } from '../components';

function Shell({ title, sub, children }) {
  return (
    <div className="auth-wrap">
      <div className="auth-card card page-enter">
        <Link to="/" className="brand" style={{ justifyContent: 'center', paddingBottom: 6 }}><Logo /><div className="brand-name">HUDA<small>هدى</small></div></Link>
        <p className="center muted" style={{ fontStyle: 'italic', fontFamily: 'var(--font-display)', fontSize: 18 }}>Путь к знаниям. Шаг за шагом.</p>
        <h2 className="center" style={{ marginTop: 14 }}>{title}</h2>{sub && <p className="center muted small">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

export function Login() {
  const { login, verify2fa } = useAuth(); const nav = useNavigate(); const loc = useLocation();
  const [mfa, setMfa] = useState(false); const [code, setCode] = useState('');
  const [f, setF] = useState({ email: '', password: '' }); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setErr(null); try { const r = await login(f.email, f.password); if (r.mfa) setMfa(true); else nav(loc.state?.from || '/', { replace: true }); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  const submit2 = async (e) => { e.preventDefault(); setBusy(true); setErr(null); try { await verify2fa(code); nav(loc.state?.from || '/', { replace: true }); } catch (x) { setErr(x.message); if (x.code === 'mfa_expired') setMfa(false); } finally { setBusy(false); } };
  if (mfa) return (
    <Shell title="Код подтверждения" sub="Введите 6-значный код из приложения-аутентификатора.">
      <form onSubmit={submit2} noValidate>
        <div className="field"><label htmlFor="c">Код из приложения</label><input id="c" className="input" autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></div>
        {err && <div className="notice err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        <button className="btn primary" style={{ width: '100%' }} disabled={busy || code.length !== 6}>{busy ? <Spinner /> : 'Подтвердить'}</button>
      </form>
    </Shell>);
  return (
    <Shell title="Вход">
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="e">Email</label><input id="e" className="input" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div className="field"><label htmlFor="p">Пароль</label><input id="p" className="input" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
        {err && <div className="notice err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        <button className="btn primary" style={{ width: '100%' }} disabled={busy}>{busy ? <Spinner /> : 'Войти'}</button>
      </form>
      <p className="center small" style={{ marginTop: 12 }}><Link to="/forgot-password">Забыли пароль?</Link></p>
      <p className="center small" style={{ marginTop: 8 }}>Нет аккаунта? <Link to="/register">Зарегистрироваться</Link> · <Link to="/">Продолжить без входа</Link></p>
    </Shell>
  );
}

export function Register() {
  const { register } = useAuth(); const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', password: '' }); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setErr(null); try { await register(f.name.trim(), f.email, f.password); nav('/', { replace: true }); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Shell title="Создать аккаунт" sub="Имя будет использоваться в приветствии и его можно изменить в профиле.">
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="n">Ваше имя</label><input id="n" className="input" autoComplete="given-name" required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="field"><label htmlFor="e">Email</label><input id="e" className="input" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div className="field"><label htmlFor="p">Пароль</label><input id="p" className="input" type="password" autoComplete="new-password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /><span className="small muted">Минимум 8 символов, буква и цифра.</span></div>
        {err && <div className="notice err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        <button className="btn primary" style={{ width: '100%' }} disabled={busy}>{busy ? <Spinner /> : 'Зарегистрироваться'}</button>
      </form>
      <p className="center small" style={{ marginTop: 16 }}>Уже есть аккаунт? <Link to="/login">Войти</Link></p>
    </Shell>
  );
}

export function VerifyEmail() {
  const [sp] = useSearchParams(); const token = sp.get('token') || '';
  const { refresh, user } = useAuth(); const [state, setState] = useState('loading'); const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!token) { setState('err'); setMsg('В ссылке нет токена.'); return; }
    post('/auth/verify-email', { token }).then(() => { setState('ok'); if (user) refresh().catch(() => {}); }).catch((e) => { setState('err'); setMsg(e.message); });
  }, [token]); // eslint-disable-line
  return (
    <Shell title={state === 'ok' ? 'Email подтверждён' : state === 'err' ? 'Не удалось подтвердить' : 'Подтверждаем…'}>
      {state === 'loading' && <div className="center"><Spinner /></div>}
      {state === 'ok' && <div className="notice">Спасибо! Ваш адрес подтверждён.</div>}
      {state === 'err' && <div className="notice err" role="alert">{msg} Войдите и запросите новое письмо — оно придёт по кнопке в верхней части страницы.</div>}
      <p className="center" style={{ marginTop: 16 }}><Link className="btn primary" to={user ? '/' : '/login'}>{user ? 'На главную' : 'Войти'}</Link></p>
    </Shell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState(''); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setErr(null); try { await post('/auth/forgot-password', { email }); setDone(true); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Shell title="Восстановление пароля" sub="Введите email, с которым вы зарегистрированы в HUDA.">
      {done ? <div className="notice" role="status">Если такой аккаунт существует, мы отправили письмо со ссылкой для восстановления (она действует 30 минут). Проверьте почту и папку «Спам».</div> : (
        <form onSubmit={submit} noValidate>
          <div className="field"><label htmlFor="e">Email</label><input id="e" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          {err && <div className="notice err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
          <button className="btn primary" style={{ width: '100%' }} disabled={busy || !email}>{busy ? <Spinner /> : 'Отправить ссылку'}</button>
        </form>)}
      <p className="center small" style={{ marginTop: 16 }}><Link to="/login">Вернуться ко входу</Link></p>
    </Shell>
  );
}

export function ResetPassword() {
  const [sp] = useSearchParams(); const token = sp.get('token') || ''; const nav = useNavigate();
  const [f, setF] = useState({ password: '', confirm: '' }); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false); const [dead, setDead] = useState(!token); const [ok, setOk] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(null);
    if (f.password !== f.confirm) return setErr('Пароли не совпадают.');
    setBusy(true);
    try { await post('/auth/reset-password', { token, ...f }); setOk(true); setTimeout(() => nav('/login', { replace: true }), 2500); }
    catch (x) { if (x.code === 'invalid_token') setDead(true); else setErr(x.message); } finally { setBusy(false); }
  };
  if (ok) return <Shell title="Пароль изменён"><div className="notice" role="status">Готово! Теперь войдите с новым паролем.</div><p className="center" style={{ marginTop: 16 }}><Link className="btn primary" to="/login">Войти</Link></p></Shell>;
  if (dead) return <Shell title="Ссылка недействительна"><div className="notice err" role="alert">Ссылка устарела или уже использована. Запросите восстановление заново.</div><p className="center" style={{ marginTop: 16 }}><Link className="btn primary" to="/forgot-password">Запросить новую ссылку</Link> <Link to="/login">Ко входу</Link></p></Shell>;
  return (
    <Shell title="Новый пароль" sub="Придумайте новый пароль для вашего аккаунта.">
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="p">Новый пароль</label><input id="p" className="input" type="password" autoComplete="new-password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /><span className="small muted">Минимум 8 символов, буква и цифра.</span></div>
        <div className="field"><label htmlFor="p2">Повторите новый пароль</label><input id="p2" className="input" type="password" autoComplete="new-password" required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></div>
        {err && <div className="notice err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        <button className="btn primary" style={{ width: '100%' }} disabled={busy || !f.password}>{busy ? <Spinner /> : 'Сохранить пароль'}</button>
      </form>
      <p className="center small" style={{ marginTop: 16 }}><Link to="/login">Вернуться ко входу</Link></p>
    </Shell>
  );
}
