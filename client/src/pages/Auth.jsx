import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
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
  const { login } = useAuth(); const nav = useNavigate(); const loc = useLocation();
  const [f, setF] = useState({ email: '', password: '' }); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setErr(null); try { await login(f.email, f.password); nav(loc.state?.from || '/', { replace: true }); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Shell title="Вход">
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="e">Email</label><input id="e" className="input" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div className="field"><label htmlFor="p">Пароль</label><input id="p" className="input" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
        {err && <div className="notice err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        <button className="btn primary" style={{ width: '100%' }} disabled={busy}>{busy ? <Spinner /> : 'Войти'}</button>
      </form>
      <p className="center small" style={{ marginTop: 16 }}>Нет аккаунта? <Link to="/register">Зарегистрироваться</Link> · <Link to="/">Продолжить без входа</Link></p>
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
