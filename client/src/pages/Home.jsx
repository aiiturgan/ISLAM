import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { usePhase, PHASE_LABEL } from '../theme';
import { useFetch, Icon, Loading, VerseCard, StatusBadge } from '../components';

const STARS = Array.from({ length: 26 }, (_, i) => ({ l: (i * 37) % 100, t: (i * 53) % 55, d: (i % 7) * 0.4 }));
function Sky({ phase }) {
  return (
    <>
      <div className="hero-sky" aria-hidden="true">
        {phase === 'night' && <div className="stars">{STARS.map((s, i) => <i key={i} style={{ left: s.l + '%', top: s.t + '%', animationDelay: s.d + 's' }} />)}</div>}
        {phase === 'night' ? <div className="orb moon" /> : <div className="orb sun" style={phase === 'sunset' ? { top: '46%', right: '20%' } : phase === 'dawn' ? { top: '44%', right: '10%' } : undefined} />}
      </div>
      <svg className="skyline" viewBox="0 0 1200 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <rect x="0" y="176" width="1200" height="24" />
        {/* большая мечеть слева */}
        <path d="M250 176v-16h250v16zM268 160a107 107 0 0 1 214 0z" />
        <path d="M330 160a45 45 0 0 1 90 0z" /><rect x="372" y="48" width="6" height="14" /><circle cx="375" cy="44" r="5" />
        <rect x="214" y="70" width="16" height="106" /><path d="M210 70h24l-12-30z" /><rect x="208" y="96" width="28" height="5" />
        <rect x="520" y="70" width="16" height="106" /><path d="M516 70h24l-12-30z" /><rect x="514" y="96" width="28" height="5" />
        <path d="M232 176v-34a22 22 0 0 1 44 0v34zM474 176v-34a22 22 0 0 1 44 0v34z" />
        {/* малая мечеть и минареты справа */}
        <path d="M760 176v-12h190v12zM775 164a80 80 0 0 1 160 0z" /><rect x="852" y="104" width="5" height="12" />
        <rect x="738" y="92" width="13" height="84" /><path d="M735 92h19l-9.5-24z" /><rect x="960" y="92" width="13" height="84" /><path d="M957 92h19l-9.5-24z" />
        <path d="M1040 176v-24a30 30 0 0 1 60 0v24zM1120 176v-18a24 24 0 0 1 48 0v18zM60 176v-22a26 26 0 0 1 52 0v22zM120 176v-14a18 18 0 0 1 36 0v14z" />
      </svg>
    </>
  );
}

const AYAT = ['q.2.255', 'q.94.5', 'q.2.286', 'q.65.3', 'q.13.28', 'q.39.53', 'q.20.114', 'q.3.159'];
const QUICK = [
  ['/courses', 'Курсы и уроки', 'book', '13 модулей: от основ до нравственности'], ['/prayer', 'Обучение намазу', 'prayer', 'Условия, порядок, времена, трекер'],
  ['/tahara', 'Омовение, гусль, таяммум', 'drop', 'По ханафитскому мазхабу'], ['/quran', 'Коран', 'quran', '114 сур, арабский текст и перевод'],
  ['/duas', 'Дуа и азкары', 'dua', 'С указанием источника и оценки'], ['/hadiths', 'Хадисы', 'hadith', 'Тематическая библиотека'],
  ['/history', 'История ислама', 'history', 'Сира, халифы, наука'], ['/people', 'Сподвижники и имамы', 'people', 'Биографии'],
];

export default function Home() {
  const { user } = useAuth(); const phase = usePhase(); const nav = useNavigate();
  const [term, setTerm] = useState('');
  const prog = useFetch(user ? '/progress' : null, [user?.id]);
  const dayIdx = Math.floor(Date.now() / 86400000) % AYAT.length;
  const verse = useFetch(`/refs?ids=${AYAT[dayIdx]}`);
  const name = user?.display_name?.trim();
  const pct = prog.data ? Math.round((prog.data.done / Math.max(1, prog.data.total)) * 100) : 0;
  const cont = prog.data?.last && prog.data.next ? prog.data.next : prog.data?.next;

  return (
    <div className="stack">
      <section className={`hero ${phase}`}>
        <Sky phase={phase} />
        <div className="greet">{name ? `Ассаляму алейкум, ${name}` : 'Ассаляму алейкум'}</div>
        <div className="slogan">Путь к знаниям. Шаг за шагом.</div>
        <p className="lead">HUDA — <span lang="ar" dir="rtl" style={{ fontFamily: 'var(--font-ar)' }}>هدى</span> — образовательная платформа по основам ислама по ханафитскому мазхабу, с источниками и честной отметкой о статусе проверки каждого материала.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (term.trim().length > 1) nav('/search?q=' + encodeURIComponent(term.trim())); }} role="search" style={{ marginTop: 16, maxWidth: 520 }}>
          <input className="input grow" style={{ background: 'rgba(255,255,255,.92)', color: '#2C2924' }} placeholder="Поиск по урокам, хадисам, дуа…" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Поиск" />
          <button className="btn primary" type="submit"><Icon name="search" width="20" /> Найти</button>
        </form>
        {!user && <div className="row" style={{ marginTop: 16 }}><Link className="btn primary" to="/register">Начать обучение</Link><Link className="btn" to="/login">Войти</Link></div>}
        <div className="phase">{PHASE_LABEL[phase]} · {new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</div>
      </section>

      {user && (
        <div className="grid g2">
          <div className="card row">
            {prog.loading ? <Loading rows={2} /> : <>
              <div className="ring" style={{ '--p': pct }}><b>{pct}%</b></div>
              <div className="grow"><h3 style={{ marginBottom: 4 }}>Ваш прогресс</h3>
                <div className="muted small">Пройдено уроков: {prog.data?.done ?? 0} из {prog.data?.total ?? 0}</div>
                <div className="muted small">Средний результат тестов: {prog.data?.avg_score ?? 0}%</div>
                <Link to="/progress" className="small">Подробнее →</Link></div></>}
          </div>
          <div className="card">
            <h3>{prog.data?.last ? 'Продолжить обучение' : 'Начните с первого урока'}</h3>
            {cont ? <><p className="muted small" style={{ marginBottom: 12 }}>{cont.module_title}: {cont.title}</p><Link className="btn primary" to={`/courses/lesson/${cont.id}`}>Открыть урок</Link></> : <p className="muted">Все уроки пройдены, ма ша Аллах!</p>}
          </div>
        </div>
      )}

      <div>
        <h2>Разделы</h2>
        <div className="grid g2">
          {QUICK.map(([to, t, icon, d]) => <Link key={to} to={to} className="card hover"><div className="row"><div style={{ color: 'var(--primary)' }}><Icon name={icon} width="32" height="32" /></div><div className="grow"><b>{t}</b><div className="muted small">{d}</div></div></div></Link>)}
        </div>
      </div>

      <div>
        <h2>Аят дня</h2>
        {verse.loading ? <Loading rows={3} /> : verse.data?.verses?.[0] ? <VerseCard v={verse.data.verses[0]} /> : null}
      </div>

      <div className="notice warn">
        <b>О проверке материалов.</b> Религиозные материалы HUDA подготовлены на основе первоисточников, но пока не проверены квалифицированным ханафитским учёным: рядом с ними стоит отметка <StatusBadge status="review_required" />. Платформа не выдаёт фетв. По личным вопросам обращайтесь к знающему человеку.
      </div>
    </div>
  );
}
