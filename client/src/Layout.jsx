import { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { Icon, Logo } from './components';
import { useAuth } from './auth';
import { useTheme } from './theme';
import { post } from './api';

const NAV = [
  { to: '/', label: 'Главная', icon: 'home', end: true },
  { to: '/courses', label: 'Курсы', icon: 'book' },
  { to: '/quran', label: 'Коран', icon: 'quran' },
  { to: '/prayer', label: 'Намаз', icon: 'prayer' },
  { to: '/tahara', label: 'Омовение и гусль', icon: 'drop' },
  { to: '/duas', label: 'Дуа и азкары', icon: 'dua' },
  { to: '/hadiths', label: 'Хадисы', icon: 'hadith' },
  { to: '/history', label: 'История', icon: 'history' },
  { to: '/people', label: 'Сподвижники и учёные', icon: 'people' },
  { to: '/progress', label: 'Прогресс и тесты', icon: 'chart' },
  { to: '/assistant', label: 'AI-ассистент', icon: 'ai' },
];
const TABS = [NAV[0], NAV[1], NAV[2], NAV[10]];

function ThemeButton() {
  const { pref, theme, setPref } = useTheme(); const { user, update } = useAuth();
  const next = { system: 'light', light: 'dark', dark: 'system' }[pref];
  const label = { system: 'Тема: как в системе', light: 'Тема: дневная', dark: 'Тема: ночная' }[pref];
  return <button className="nav-link" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => { setPref(next); if (user) update({ theme_pref: next }).catch(() => {}); }} title={`${label}. Нажмите, чтобы переключить`} aria-label={label}>
    <Icon name={theme === 'dark' ? 'moon' : 'sun'} /><span className="label">{label}{pref === 'system' ? ' (авто)' : ''}</span></button>;
}

function VerifyBanner() {
  const [state, setState] = useState('idle');
  const send = async () => { setState('busy'); try { await post('/auth/resend-verification'); setState('sent'); } catch { setState('err'); } };
  return <div className="notice small" role="status" style={{ marginBottom: 14 }}>Email не подтверждён. {state === 'sent' ? 'Письмо отправлено — проверьте почту (и папку «Спам»).' : state === 'err' ? 'Не удалось отправить, попробуйте позже.' : <>Подтвердите адрес по ссылке из письма. <button className="btn sm" onClick={send} disabled={state === 'busy'}>Отправить письмо ещё раз</button></>}</div>;
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [sheet, setSheet] = useState(false);
  const loc = useLocation();
  const items = [...NAV, ...(user && ['admin', 'editor'].includes(user.role) ? [{ to: '/admin', label: 'Администрирование', icon: 'admin' }] : [])];
  const moreActive = !TABS.some((t) => (t.end ? loc.pathname === t.to : loc.pathname.startsWith(t.to)));
  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Основная навигация">
        <Link to="/" className="brand"><Logo /><div className="brand-name">HUDA<small>هدى</small></div></Link>
        {items.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')} title={n.label}><Icon name={n.icon} /><span>{n.label}</span></NavLink>)}
        <div className="side-foot">
          <div className="nav-sep" />
          <ThemeButton />
          {user ? <NavLink to="/profile" className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')} title="Профиль"><Icon name="user" /><span>{user.display_name || 'Профиль'}</span></NavLink>
            : <NavLink to="/login" className="nav-link"><Icon name="user" /><span>Войти</span></NavLink>}
        </div>
      </aside>
      <main className="main" id="main">{user && !user.email_verified && <VerifyBanner />}<div className="page-enter" key={loc.pathname}><Outlet /></div></main>

      <nav className="tabbar" aria-label="Нижняя навигация">
        {TABS.map((t) => <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><Icon name={t.icon} />{t.label === 'AI-ассистент' ? 'Ассистент' : t.label}</NavLink>)}
        <button className={'tab' + (moreActive ? ' active' : '')} onClick={() => setSheet(true)} aria-label="Ещё разделы"><Icon name="more" />Ещё</button>
      </nav>
      {sheet && <>
        <div className="sheet-back" onClick={() => setSheet(false)} />
        <div className="sheet" role="dialog" aria-label="Все разделы" onClick={() => setSheet(false)}>
          <div className="sheet-grip" />
          {items.filter((n) => !TABS.includes(n)).map((n) => <NavLink key={n.to} to={n.to} className="nav-link"><Icon name={n.icon} /><span>{n.label}</span></NavLink>)}
          <NavLink to={user ? '/profile' : '/login'} className="nav-link"><Icon name="user" /><span>{user ? `Профиль (${user.display_name || 'без имени'})` : 'Войти'}</span></NavLink>
          <div onClick={(e) => e.stopPropagation()}><ThemeButton /></div>
          {user && <button className="nav-link" style={{ width: '100%', background: 'none', border: 0, font: 'inherit' }} onClick={logout}><Icon name="out" /><span>Выйти</span></button>}
        </div>
      </>}
    </div>
  );
}
