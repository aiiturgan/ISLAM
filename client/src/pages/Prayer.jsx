import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { post } from '../api';
import { ErrorBox, useFetch } from '../components';
import { LessonList } from './Courses';
import './prayer.css';

// Расчёт времени — прежний источник (AlAdhan API), прежние настройки метода и ханафитского асра.
const NAMES = [['fajr', 'Фаджр', 'Fajr'], ['dhuhr', 'Зухр', 'Dhuhr'], ['asr', 'Аср', 'Asr'], ['maghrib', 'Магриб', 'Maghrib'], ['isha', 'Иша', 'Isha']];
const METHODS = [[3, 'Всемирная мусульманская лига'], [1, 'Университет исламских наук, Карачи'], [2, 'ISNA (Северная Америка)'], [4, 'Умм аль-Кура (Мекка)'], [13, 'Диянет (Турция)']];
const CITIES = [['Бишкек', 'Bishkek', 'Kyrgyzstan'], ['Ош', 'Osh', 'Kyrgyzstan'], ['Алматы', 'Almaty', 'Kazakhstan'], ['Ташкент', 'Tashkent', 'Uzbekistan'], ['Москва', 'Moscow', 'Russia'], ['Стамбул', 'Istanbul', 'Turkey'], ['Мекка', 'Mecca', 'Saudi Arabia']];
const dmy = (d) => `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
const localIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const readPlace = () => { try { return JSON.parse(localStorage.getItem('huda-place') || 'null'); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* недоступно — работаем без сохранения */ } };

const I = {
  fajr: <path d="M3 17h18M7 17a5 5 0 0110 0M12 4v4M5 9l2 2M19 9l-2 2" />,
  dhuhr: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></>,
  asr: <><circle cx="12" cy="10" r="3.5" /><path d="M12 2v2M4.5 6l1.4 1.4M19.5 6l-1.4 1.4M3 20h18M6 16l-2 4M18 16l2 4" /></>,
  maghrib: <path d="M3 17h18M7 17a5 5 0 0110 0M12 5v3M9 8l3 3 3-3M5 20h14" />,
  isha: <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5zM16 3v3M14.5 4.5h3" />,
  pin: <><path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.800 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  cal: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18" /></>,
  check: <path d="M5 12.5l4.500 4.500L19 7.500" />,
  gps: <><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="8" /><path d="M12 1v3M12 20v3M1 12h3M20 12h3" /></>,
};
const Svg = ({ n, size = 22, sw = 1.8 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>;

/** «Сейчас» в часовом поясе выбранного места: часы/минуты/секунды. */
function nowIn(tz) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return (Number(p.hour) % 24) * 3600 + Number(p.minute) * 60 + Number(p.second);
  } catch { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); }
}
const toSec = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 : null; };
const hms = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };

function useSchedule() {
  const [method, setMethod] = useState(Number(readLS('huda-method')) || 3);
  const [hanafi, setHanafi] = useState(readLS('huda-school') !== '0');
  const [place, setPlace] = useState(readPlace);
  const [data, setData] = useState(null); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!place) return;
    let live = true; setBusy(true); setErr(null);
    (async () => {
      try {
        const base = `https://api.aladhan.com/v1/${place.city ? 'timingsByCity' : 'timings'}/${dmy(new Date())}`;
        const q = place.city ? `city=${encodeURIComponent(place.apiCity || place.city)}&country=${encodeURIComponent(place.country)}` : `latitude=${place.lat}&longitude=${place.lon}`;
        const r = await fetch(`${base}?${q}&method=${method}&school=${hanafi ? 1 : 0}`); const j = await r.json().catch(() => ({}));
        if (!r.ok || j.code !== 200) throw Object.assign(new Error('bad'), { notFound: r.status === 400 || r.status === 404 });
        if (live) setData({ timings: j.data.timings, tz: j.data.meta?.timezone });
      } catch (e) { if (live) { setData(null); setErr(e.notFound ? 'Не удалось найти такой город. Проверьте название и страну или выберите город из списка.' : 'Не удалось получить расписание. Проверьте интернет и попробуйте ещё раз.'); } }
      finally { if (live) setBusy(false); }
    })();
    return () => { live = false; };
  }, [place, method, hanafi]);
  return { method, setMethod: (v) => { setMethod(v); save('huda-method', v); }, hanafi, setHanafi: (v) => { setHanafi(v); save('huda-school', v ? '1' : '0'); }, place, choose: (p) => { save('huda-place', JSON.stringify(p)); setPlace(p); }, data, err, setErr, busy };
}
function readLS(k) { try { return localStorage.getItem(k); } catch { return null; } }

function Hero({ s, next, left }) {
  const today = new Date().toLocaleDateString('ru', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const placeLabel = s.place ? (s.place.label || (s.place.city ? `${s.place.city}, ${s.place.country}` : 'Определено по геолокации')) : null;
  return (
    <section className="pz-hero">
      <h1>Намаз</h1>
      <p className="lead">Расписание пяти намазов, трекер и курс по ханафитскому мазхабу.</p>
      {next && left != null ? (
        <div className="pz-next">
          <div><div className="lbl">Следующий намаз</div><div className="name">{next.ru}</div><div className="at">в {next.time}{next.tomorrow ? ' (завтра)' : ''}</div></div>
          <div><div className="lbl">Осталось</div><div className="pz-count" aria-live="off">{hms(left)}</div></div>
        </div>) : <div className="pz-next"><div className="at">Выберите город или разрешите определить местоположение — и здесь появится ближайший намаз.</div></div>}
      <div className="pz-meta"><span><Svg n="cal" size={16} /> {today}</span>{placeLabel && <span><Svg n="pin" size={16} /> {placeLabel}</span>}</div>
    </section>
  );
}

function Location({ s }) {
  const [open, setOpen] = useState(!s.place); const [city, setCity] = useState(''); const [country, setCountry] = useState(''); const [gps, setGps] = useState(false); const [note, setNote] = useState(null);
  const locate = () => {
    setNote(null); s.setErr(null);
    if (!navigator.geolocation) { setNote('Браузер не поддерживает определение местоположения. Выберите город вручную.'); setOpen(true); return; }
    setGps(true);
    navigator.geolocation.getCurrentPosition((pos) => { setGps(false); s.choose({ lat: pos.coords.latitude.toFixed(4), lon: pos.coords.longitude.toFixed(4) }); setOpen(false); },
      (e) => { setGps(false); setOpen(true); setNote(e.code === 1 ? 'Доступ к геолокации запрещён. Разрешите его в настройках браузера или выберите город вручную.' : 'Не удалось определить местоположение. Выберите город вручную.'); }, { timeout: 10000, maximumAge: 600000 });
  };
  const submit = (e) => { e.preventDefault(); if (city.trim() && country.trim()) { s.choose({ city: city.trim(), country: country.trim() }); setOpen(false); setNote(null); } };
  const pick = ([ru, en, c]) => { s.choose({ city: en, apiCity: en, country: c, label: `${ru}, ${c}` }); setOpen(false); setNote(null); };
  const cur = s.place ? (s.place.label || (s.place.city ? `${s.place.city}, ${s.place.country}` : 'По геолокации')) : null;
  return (
    <section className="pz-card pz-loc">
      <h2>Местоположение</h2><p className="sub">От него зависит время намазов.</p>
      <div className="cur"><span className="pz-ico"><Svg n="pin" /></span><div><small>Текущий выбор</small><b>{cur || 'Не выбрано'}</b>{s.data?.tz && <small>Часовой пояс: {s.data.tz}</small>}</div></div>
      <div className="pz-actions">
        <button className="btn primary" onClick={locate} disabled={gps}><Svg n="gps" size={18} /> {gps ? 'Определяем…' : 'Определить автоматически'}</button>
        <button className="btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{s.place ? 'Изменить город' : 'Выбрать город'}</button>
      </div>
      {note && <div className="notice warn" role="status" style={{ marginTop: 12 }}>{note}</div>}
      {open && <>
        <form className="pz-form" onSubmit={submit}>
          <input className="input" placeholder="Город (напр. Bishkek)" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Город" autoComplete="off" />
          <input className="input" placeholder="Страна (напр. Kyrgyzstan)" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Страна" autoComplete="off" />
          <button className="btn primary" disabled={!city.trim() || !country.trim()}>Показать</button>
        </form>
        <div className="pz-chips" role="group" aria-label="Быстрый выбор города">{CITIES.map((c) => <button key={c[1]} type="button" className={'pz-chip' + (s.place?.apiCity === c[1] ? ' on' : '')} onClick={() => pick(c)}>{c[0]}</button>)}</div>
      </>}
      <details className="pz-set"><summary>Настройки расчёта</summary>
        <div className="body">
          <select className="input" value={s.method} onChange={(e) => s.setMethod(Number(e.target.value))} aria-label="Метод расчёта">{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <label className="chk"><input type="checkbox" checked={s.hanafi} onChange={(e) => s.setHanafi(e.target.checked)} /> Ханафитский аср (тень вдвое длиннее предмета)</label>
        </div>
      </details>
    </section>
  );
}

function Schedule({ s, next }) {
  return (
    <section className="pz-card">
      <h2>Расписание на сегодня</h2><p className="sub">Расчётное время — справочное; сверяйтесь с местным расписанием. Источник: AlAdhan API.</p>
      {s.busy && !s.data ? <div className="pz-times">{NAMES.map(([k]) => <div key={k} className="pz-skel" />)}</div>
        : s.err ? <div className="notice err" role="alert">{s.err}</div>
        : !s.data ? <div className="pz-empty">Выберите местоположение, чтобы увидеть время намазов.</div>
        : <div className="pz-times">{NAMES.map(([k, ru, en]) => { const isNext = next?.key === k && !next.tomorrow; const past = next && !next.tomorrow ? NAMES.findIndex((x) => x[0] === k) < NAMES.findIndex((x) => x[0] === next.key) : !!next?.tomorrow;
          return <div key={k} className={'pz-time' + (isNext ? ' next' : past ? ' past' : '')}>{isNext && <span className="tag">Следующий</span>}<span className="ic"><Svg n={k} size={26} /></span><span className="n">{ru}</span><span className="t">{s.data.timings[en]?.slice(0, 5)}</span></div>; })}</div>}
    </section>
  );
}

function Tracker() {
  const { user } = useAuth(); const [pending, setPending] = useState({}); const [msg, setMsg] = useState(null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d; }), []);
  const today = localIso(days[6]);
  const { data, loading, error, reload } = useFetch(user ? `/prayer-log?from=${localIso(days[0])}&to=${today}` : null, [user?.id]);
  const done = new Set((data?.log || []).filter((x) => x.done).map((x) => x.day + x.prayer));
  const on = (day, k) => pending[day + k] ?? done.has(day + k);
  const toggle = async (day, k) => {
    if (!user) return; const was = on(day, k); setMsg(null); setPending((p) => ({ ...p, [day + k]: !was }));
    try { await post('/prayer-log', { day, prayer: k, done: !was }); await reload(); } catch { setMsg('Не удалось сохранить отметку. Попробуйте ещё раз.'); }
    finally { setPending((p) => { const n = { ...p }; delete n[day + k]; return n; }); }
  };
  const count = NAMES.filter(([k]) => on(today, k)).length; const pct = Math.round((count / 5) * 100); const R = 60, C = 2 * Math.PI * R;
  const weekTotal = days.reduce((a, d) => a + NAMES.filter(([k]) => on(localIso(d), k)).length, 0);
  return (
    <section className="pz-card">
      <h2>Трекер намазов</h2><p className="sub">Отмечайте совершённые намазы — отметки сохраняются в вашем аккаунте.</p>
      {!user && <div className="pz-login"><span>Войдите, чтобы отметки сохранялись и были доступны на всех устройствах.</span><Link className="btn primary sm" to="/login">Войти</Link></div>}
      {user && error ? <ErrorBox error={error} retry={reload} /> : <>
        <div className="pz-today">
          <div className="pz-ring" role="img" aria-label={`Сегодня выполнено ${count} из 5, ${pct}%`}>
            <svg viewBox="0 0 140 140"><circle className="bg" cx="70" cy="70" r={R} fill="none" strokeWidth="11" /><circle className="fg" cx="70" cy="70" r={R} fill="none" strokeWidth="11" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - count / 5)} /></svg>
            <div className="c"><b>{count} из 5</b><small>{pct}%</small></div>
          </div>
          <div className="pz-list">{NAMES.map(([k, ru]) => { const d = on(today, k); return (
            <button key={k} className={'pz-row' + (d ? ' done' : '')} onClick={() => toggle(today, k)} disabled={!user || loading && !data} aria-pressed={d}>
              <span className="ic" style={{ color: 'var(--primary)' }}><Svg n={k} size={22} /></span><span className="nm">{ru}<span className="st">{d ? 'Совершён — нажмите, чтобы отменить' : 'Не отмечен'}</span></span><span className="box"><Svg n="check" size={16} sw={3} /></span>
            </button>); })}</div>
        </div>
        {msg && <div className="notice err" role="alert" style={{ marginTop: 12 }}>{msg}</div>}
        <div className="pz-week"><h3>Неделя · {weekTotal} из 35</h3>
          <div className="pz-wk">
            <span />{days.map((d) => <span key={localIso(d)} className={'h' + (localIso(d) === today ? ' today' : '')}>{d.toLocaleDateString('ru', { weekday: 'short' })}<br />{d.getDate()}</span>)}
            {NAMES.map(([k, ru]) => [<span key={k + 'n'} className="pn">{ru}</span>, ...days.map((d) => { const day = localIso(d), v = on(day, k); return <button key={k + day} className={'pz-dot' + (v ? ' on' : '')} onClick={() => toggle(day, k)} disabled={!user} aria-pressed={v} aria-label={`${ru}, ${d.toLocaleDateString('ru', { day: 'numeric', month: 'long' })}`}>{v && <Svg n="check" size={14} sw={3} />}</button>; })])}
            <span className="pn">Всего</span>{days.map((d) => <span key={'s' + localIso(d)} className="sum">{NAMES.filter(([k]) => on(localIso(d), k)).length}/5</span>)}
          </div>
        </div></>}
    </section>
  );
}

export default function Prayer() {
  const s = useSchedule(); const [sec, setSec] = useState(() => nowIn(s.data?.tz));
  useEffect(() => { const t = setInterval(() => setSec(nowIn(s.data?.tz)), 1000); setSec(nowIn(s.data?.tz)); return () => clearInterval(t); }, [s.data?.tz]);
  const next = useMemo(() => {
    if (!s.data) return null;
    const list = NAMES.map(([key, ru, en]) => ({ key, ru, time: s.data.timings[en]?.slice(0, 5), sec: toSec(s.data.timings[en]) })).filter((x) => x.sec != null);
    return list.find((x) => x.sec > sec) || (list[0] && { ...list[0], tomorrow: true });
  }, [s.data, sec]);
  const left = next ? (next.tomorrow ? next.sec + 86400 - sec : next.sec - sec) : null;
  return (
    <div className="pz stack">
      <Hero s={s} next={next} left={left} />
      <div className="pz-grid two"><Location s={s} /><Schedule s={s} next={next} /></div>
      <Tracker />
      <div style={{ marginTop: 8 }}><h2>Уроки</h2><p className="muted">Курс «Намаз с нуля» по ханафитскому мазхабу: условия, фарды, ваджибы, сунны, порядок, особые намазы. Ханафитские положения помечены как требующие проверки по книге.</p></div>
      <LessonList moduleId="m04_salah" />
    </div>
  );
}
