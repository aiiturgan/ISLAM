import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useTheme } from '../theme';
import { post } from '../api';
import { useToast, Icon } from '../components';
import { TwoFactorCard, DeleteAccountCard } from './TwoFactor';

export default function Profile() {
  const { user, update, logout } = useAuth(); const { pref, setPref } = useTheme(); const toast = useToast(); const nav = useNavigate();
  const [name, setName] = useState(user.display_name || ''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  const [pw, setPw] = useState({ current: '', next: '' }); const [pwErr, setPwErr] = useState(null);
  const saveName = async (e) => { e.preventDefault(); setBusy(true); setErr(null); try { await update({ display_name: name.trim() }); toast('Имя сохранено'); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  const theme = async (p) => { setPref(p); try { await update({ theme_pref: p }); } catch { /* локально уже применено */ } };
  const changePw = async (e) => { e.preventDefault(); setPwErr(null); try { await post('/me/password', pw); setPw({ current: '', next: '' }); toast('Пароль изменён'); } catch (x) { setPwErr(x.message); } };
  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <h1>Профиль</h1>
      <div className="card"><div className="muted small">Email</div><b>{user.email}</b> · <span className="badge">{{ user: 'Ученик', editor: 'Редактор', admin: 'Администратор' }[user.role]}</span></div>
      <form className="card" onSubmit={saveName}><h3>Имя в приветствии</h3><div className="field"><label htmlFor="dn">Как к вам обращаться</label><input id="dn" className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <p className="muted small">На главной вы увидите: «Ассаляму алейкум, {name.trim() || '…'}».</p>{err && <div className="notice err">{err}</div>}<button className="btn primary" disabled={busy || !name.trim()}>Сохранить</button></form>
      <div className="card"><h3>Тема оформления</h3><div className="themes">{[['system', 'Как в системе'], ['light', 'Дневная'], ['dark', 'Ночная']].map(([v, l]) => <button key={v} className={'chip' + (pref === v ? ' on' : '')} onClick={() => theme(v)}>{l}</button>)}</div></div>
      <form className="card" onSubmit={changePw}><h3>Смена пароля</h3>
        <div className="field"><label htmlFor="cp">Текущий пароль</label><input id="cp" type="password" autoComplete="current-password" className="input" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
        <div className="field"><label htmlFor="np">Новый пароль</label><input id="np" type="password" autoComplete="new-password" className="input" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
        {pwErr && <div className="notice err">{pwErr}</div>}<button className="btn" disabled={!pw.current || !pw.next}>Изменить пароль</button></form>
      <TwoFactorCard /><DeleteAccountCard />
      <button className="btn danger" onClick={async () => { await logout(); nav('/'); }}><Icon name="out" width="18" /> Выйти</button>
    </div>
  );
}
