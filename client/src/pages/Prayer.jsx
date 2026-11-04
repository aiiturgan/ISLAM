import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { get, post } from '../api';
import { Loading, ErrorBox, Icon, useFetch } from '../components';
import { LessonList } from './Courses';

const NAMES = [['fajr', 'Фаджр', 'Fajr'], ['dhuhr', 'Зухр', 'Dhuhr'], ['asr', 'Аср', 'Asr'], ['maghrib', 'Магриб', 'Maghrib'], ['isha', 'Иша', 'Isha']];
const METHODS = [[3, 'Всемирная мусульманская лига'], [1, 'Университет исламских наук, Карачи'], [2, 'ISNA (Северная Америка)'], [4, 'Умм аль-Кура (Мекка)'], [13, 'Диянет (Турция)']];
const iso = (d) => d.toISOString().slice(0, 10); const dmy = (d) => `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
const localIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function Times() {
  const [method, setMethod] = useState(Number(localStorage.getItem('huda-method')) || 3);
  const [hanafi, setHanafi] = useState(localStorage.getItem('huda-school') !== '0');
  const [place, setPlace] = useState(() => JSON.parse(localStorage.getItem('huda-place') || 'null'));
  const [city, setCity] = useState(''); const [country, setCountry] = useState('');
  const [t, setT] = useState(null); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const load = async (p) => {
    setBusy(true); setErr(null);
    try {
      const base = `https://api.aladhan.com/v1/${p.city ? 'timingsByCity' : 'timings'}/${dmy(new Date())}`;
      const q = p.city ? `city=${encodeURIComponent(p.city)}&country=${encodeURIComponent(p.country)}` : `latitude=${p.lat}&longitude=${p.lon}`;
      const r = await fetch(`${base}?${q}&method=${method}&school=${hanafi ? 1 : 0}`); const j = await r.json();
      if (!r.ok || j.code !== 200) throw new Error(j.data || 'Не удалось получить расписание');
      setT(j.data.timings);
    } catch (e) { setErr(e.message?.includes('fetch') ? 'Нет соединения с AlAdhan API.' : e.message); } finally { setBusy(false); }
  };
  useEffect(() => { if (place) load(place); }, [place, method, hanafi]); // eslint-disable-line
  const locate = () => { setErr(null); navigator.geolocation?.getCurrentPosition((pos) => { const p = { lat: pos.coords.latitude.toFixed(4), lon: pos.coords.longitude.toFixed(4) }; localStorage.setItem('huda-place', JSON.stringify(p)); setPlace(p); }, () => setErr('Доступ к геолокации не разрешён. Введите город вручную.'), { timeout: 8000 }); };
  return (
    <div className="card stack">
      <div className="row between"><h3 style={{ margin: 0 }}>Время намазов сегодня</h3>{busy && <span className="spinner" />}</div>
      {!t && !busy && <div className="muted small">Определите местоположение или введите город. Расчёт — через AlAdhan API.</div>}
      {t && <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(90px,1fr))' }}>{NAMES.map(([k, ru, en]) => <div key={k} className="card soft center" style={{ padding: 12 }}><div className="small muted">{ru}</div><b style={{ fontSize: 20 }}>{t[en]}</b></div>)}</div>}
      <div className="row"><button className="btn sm" onClick={locate}><Icon name="search" width="16" /> Моё местоположение</button>
        <form className="row grow" onSubmit={(e) => { e.preventDefault(); if (city && country) { const p = { city, country }; localStorage.setItem('huda-place', JSON.stringify(p)); setPlace(p); } }}>
          <input className="input grow" style={{ minHeight: 38 }} placeholder="Город" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Город" /><input className="input" style={{ minHeight: 38, width: 130 }} placeholder="Страна" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Страна" /><button className="btn sm">OK</button></form></div>
      <div className="row"><select className="input grow" value={method} onChange={(e) => { setMethod(Number(e.target.value)); localStorage.setItem('huda-method', e.target.value); }} aria-label="Метод расчёта">{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label className="row small"><input type="checkbox" checked={hanafi} onChange={(e) => { setHanafi(e.target.checked); localStorage.setItem('huda-school', e.target.checked ? '1' : '0'); }} /> Ханафитский аср</label></div>
      {err && <div className="notice err">{err}</div>}
      <div className="small muted">Расчётные времена — справочные; для вашего региона сверьтесь с местным расписанием. Источник: AlAdhan API.</div>
    </div>
  );
}

function Tracker() {
  const { user } = useAuth(); const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d; }), []);
  const from = localIso(days[0]), to = localIso(days[6]);
  const { data, loading, error, reload } = useFetch(user ? `/prayer-log?from=${from}&to=${to}` : null, [user?.id]);
  const [pending, setPending] = useState({});
  if (!user) return <div className="card notice">Чтобы вести трекер намазов, <Link to="/login">войдите</Link> в аккаунт.</div>;
  const set = new Set((data?.log || []).filter((x) => x.done).map((x) => x.day + x.prayer));
  const toggle = async (day, prayer) => { const on = set.has(day + prayer); setPending((p) => ({ ...p, [day + prayer]: !on })); try { await post('/prayer-log', { day, prayer, done: !on }); await reload(); } finally { setPending((p) => { const n = { ...p }; delete n[day + prayer]; return n; }); } };
  const total = (data?.log || []).filter((x) => x.done).length;
  return (
    <div className="card stack">
      <div className="row between"><h3 style={{ margin: 0 }}>Трекер намазов</h3><span className="badge">за 7 дней: {total} / 35</span></div>
      {loading && !data ? <Loading rows={3} /> : error ? <ErrorBox error={error} retry={reload} /> : (
        <div className="table-wrap"><table className="t"><thead><tr><th>День</th>{NAMES.map(([k, ru]) => <th key={k} className="center">{ru}</th>)}</tr></thead>
          <tbody>{[...days].reverse().map((d) => { const day = localIso(d); return <tr key={day}><td>{d.toLocaleDateString('ru', { weekday: 'short', day: 'numeric', month: 'short' })}</td>
            {NAMES.map(([k]) => { const on = pending[day + k] ?? set.has(day + k); return <td key={k} className="center"><button className={'icon-btn' + (on ? ' on' : '')} style={on ? { background: 'var(--primary)', color: 'var(--primary-ink)', borderColor: 'transparent' } : {}} onClick={() => toggle(day, k)} aria-label={`${k} ${day}`} aria-pressed={on}>{on ? <Icon name="check" width="18" /> : ''}</button></td>; })}</tr>; })}</tbody></table></div>)}
    </div>
  );
}

export default function Prayer() {
  return (
    <div className="stack">
      <div><h1>Обучение намазу</h1><p className="muted">Курс «Намаз с нуля» по ханафитскому мазхабу: условия, фарды, ваджибы, сунны, порядок, особые намазы. Ханафитские положения помечены как требующие проверки по книге.</p></div>
      <div className="grid g2"><Times /><Tracker /></div>
      <h2>Уроки</h2>
      <LessonList moduleId="m04_salah" />
    </div>
  );
}
