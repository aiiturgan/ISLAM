import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { get } from './api';

/* ---------- иконки (inline SVG, без внешних зависимостей) ---------- */
const P = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2V5zM19 19v2H6',
  quran: 'M12 4v16M12 6c-2-2-5-2-8-1v13c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1z',
  prayer: 'M12 3c1.5 3 4 4 4 7a4 4 0 01-8 0c0-3 2.5-4 4-7zM5 21h14M8 21v-3M16 21v-3',
  drop: 'M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z',
  dua: 'M7 11V6a2 2 0 114 0v5M11 9V4a2 2 0 114 0v7M15 9V6a2 2 0 114 0v8a7 7 0 01-7 7h-1a6 6 0 01-5-3l-2-4a2 2 0 013-2l2 2',
  hadith: 'M5 4h11l3 3v13H5zM9 11h6M9 15h6M9 8h3',
  history: 'M12 8v5l3 2M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4',
  people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20a7 7 0 0114 0M16 4.5a3.5 3.5 0 010 6.5M18 20a6 6 0 00-3-5.2',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  ai: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z',
  user: 'M12 12a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM4 21a8 8 0 0116 0',
  admin: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
  check: 'M5 12l5 5 9-10', send: 'M4 12l16-8-6 16-2-7z', out: 'M10 4H5v16h5M16 8l4 4-4 4M20 12H9', plus: 'M12 5v14M5 12h14', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
};
export const Icon = ({ name, ...rest }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}><path d={P[name] || P.book} /></svg>
);

export const Logo = () => (
  <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#E6C877" /><stop offset="1" stopColor="#A97F2B" /></linearGradient></defs>
    <rect width="64" height="64" rx="18" fill="#103123" />
    <path d="M32 11l5 9 10 1-7 7 2 10-10-5-10 5 2-10-7-7 10-1z" fill="none" stroke="url(#lg)" strokeWidth="1.6" strokeLinejoin="round" opacity=".55" />
    <path d="M32 18c3 4 9 6 9 14a9 9 0 01-18 0c0-8 6-10 9-14zM22 49h20" fill="none" stroke="url(#lg)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* ---------- статусы проверки ---------- */
export const STATUS = { draft: 'Черновик', review_required: 'Требует проверки', verified: 'Проверено', published: 'Опубликовано' };
export const StatusBadge = ({ status }) => <span className={`badge ${status}`} title="Статус проверки материала">{status === 'verified' || status === 'published' ? '✓ ' : '⚠ '}{STATUS[status] || status}</span>;

/* ---------- состояния ---------- */
export const Spinner = () => <span className="spinner" role="status" aria-label="Загрузка" />;
export const Loading = ({ rows = 3 }) => <div className="stack" aria-busy="true">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height: 22 + (i % 3) * 18, width: `${92 - i * 9}%` }} />)}</div>;
export const ErrorBox = ({ error, retry }) => (
  <div className="notice err" role="alert">{error?.message || 'Что-то пошло не так.'} {retry && <button className="btn sm" onClick={retry} style={{ marginLeft: 8 }}>Повторить</button>}</div>
);
export const Empty = ({ icon = 'book', title, children }) => (
  <div className="empty"><Icon name={icon} /><h3>{title}</h3><div>{children}</div></div>
);

export function useFetch(path, deps = []) {
  const [state, set] = useState({ data: null, loading: !!path, error: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true; set((s) => ({ ...s, loading: true, error: null }));
    get(path).then((data) => live && set({ data, loading: false, error: null })).catch((error) => live && set({ data: null, loading: false, error }));
    return () => { live = false; };
  }, [path, n, ...deps]); // eslint-disable-line
  return { ...state, reload: () => setN((x) => x + 1) };
}

/* ---------- уведомления ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState(null); const t = useRef();
  const show = useCallback((m) => { setMsg(m); clearTimeout(t.current); t.current = setTimeout(() => setMsg(null), 3200); }, []);
  return <ToastCtx.Provider value={show}>{children}{msg && <div className="toast" role="status">{msg}</div>}</ToastCtx.Provider>;
}

/* ---------- карточки религиозного содержимого ---------- */
export const Ar = ({ children, style }) => <div className="ar" lang="ar" dir="rtl" style={style}>{children}</div>;

export function VerseCard({ v }) {
  return (
    <div className="card verse">
      <div className="row between small muted"><span>Коран {v.surah_number}:{v.ayah}{v.name_ru ? ` — ${v.name_ru}` : ''}</span><a href={v.source_url} target="_blank" rel="noreferrer noopener">Quran.com ↗</a></div>
      <Ar>{v.text_ar}</Ar><p>{v.translation_ru}</p>
      <div className="small muted">Перевод: {v.translator}</div>
    </div>
  );
}

const GRADE_RU = { Sahih: 'сахих', Hasan: 'хасан', Daif: 'даиф', 'Hasan Sahih': 'хасан сахих', 'Isnaad Hasan': 'иснад хасан', 'Isnaad Sahih': 'иснад сахих', 'Sahih Lighairihi': 'сахих ли-гайрихи', 'Hasan Isnaad': 'хасан иснад' };
export function Grades({ h }) {
  const g = h.grades || [];
  if (!g.length) return <div className="small muted">Оценка: {h.grade_note || 'не указана'}</div>;
  return (
    <div className="small">
      <b>Оценки учёных{h.grade_disagreement ? ' (есть расхождения)' : ''}:</b>
      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{g.map((x, i) => <li key={i}>{x.authority}: <b>{GRADE_RU[x.grade] || x.grade}</b></li>)}</ul>
    </div>
  );
}
export function HadithCard({ h, actions }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card stack" id={h.id}>
      <div className="row between"><b>{h.collection} · №{h.hadith_number}</b><div className="row"><StatusBadge status={h.verification_status} />{actions}</div></div>
      {h.gist_ru && <p style={{ margin: 0 }}><i>{h.gist_ru}</i> <span className="small muted">(краткий пересказ, не перевод)</span></p>}
      <div className="small"><b>Передатчик:</b> {h.narrator || 'не указан'} · <b>Составитель:</b> {h.collector}{h.narrator_note && <div className="muted">⚠ {h.narrator_note}</div>}</div>
      <Grades h={h} />
      {(h.text_ar || h.text_en) && <button className="btn sm ghost" onClick={() => setOpen(!open)}>{open ? 'Скрыть текст' : 'Показать текст'}</button>}
      {open && <div className="stack">{h.text_ar && <Ar style={{ fontSize: '1.25rem' }}>{h.text_ar}</Ar>}{h.text_en && <p className="small" dir="ltr">{h.text_en}</p>}<div className="small muted">Русского перевода пока нет. Текст — из hadith-API (fawazahmed0); нумерация требует сверки с печатным изданием.</div></div>}
      <div className="small muted">{h.source_url ? <a href={h.source_url} target="_blank" rel="noreferrer noopener">Проверить на Sunnah.com ↗</a> : 'Ссылка на первоисточник не указана'}{h.review_notes && ` · ${h.review_notes}`}</div>
    </div>
  );
}
export const Section = ({ title, icon, children }) => <section className="lesson-sec"><h3>{icon}{title}</h3>{children}</section>;
export const BackLink = ({ to, children }) => <div className="crumbs"><a href={to}>← {children}</a></div>;
