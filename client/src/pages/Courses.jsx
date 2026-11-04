import { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { post, put, del } from '../api';
import { useFetch, Loading, ErrorBox, Empty, Icon, StatusBadge, VerseCard, HadithCard, Section, useToast, Ar } from '../components';

const KIND_LINK = { quran: '/quran', duas: '/duas', adhkar: '/duas', hadith: '/hadiths', people: '/people' };

export function Courses() {
  const { data, loading, error, reload } = useFetch('/modules');
  return (
    <div className="stack">
      <div><h1>Курсы</h1><p className="muted">13 модулей — от основ ислама до нравственности. Фикх излагается по ханафитскому мазхабу.</p></div>
      {loading ? <Loading rows={4} /> : error ? <ErrorBox error={error} retry={reload} /> : (
        <div className="grid g2">
          {data.modules.map((m) => {
            const to = m.kind === 'lessons' ? `/courses/${m.id}` : KIND_LINK[m.kind] || `/courses/${m.id}`;
            const pct = m.lessons_count ? Math.round((m.completed_count / m.lessons_count) * 100) : 0;
            return (
              <Link key={m.id} to={to} className="card hover stack">
                <div className="row between"><span className="badge">Модуль {m.position}</span>{m.is_fiqh && <span className="badge">Фикх · ханафитский</span>}</div>
                <h3 style={{ margin: 0 }}>{m.title}</h3><div className="muted small">{m.description}</div>
                {m.kind === 'lessons' ? <><div className="progress"><i style={{ width: pct + '%' }} /></div><div className="small muted">{m.completed_count} / {m.lessons_count} уроков</div></> : <div className="small" style={{ color: 'var(--primary)' }}>Открыть раздел →</div>}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LessonList({ moduleId, extra }) {
  const { data, loading, error, reload } = useFetch(`/modules/${moduleId}`);
  if (loading) return <Loading rows={4} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <div className="stack">
      {extra}
      <div className="stack">
        {data.lessons.map((l) => (
          <Link key={l.id} to={`/courses/lesson/${l.id}`} className="card hover row">
            <div className="ring" style={{ '--p': l.completed ? 100 : l.best ? Math.round(l.best * 100) : 0, width: 52, height: 52 }}><b style={{ width: 40, height: 40, fontSize: 15 }}>{l.completed ? '✓' : l.position > 50 ? '?' : l.position}</b></div>
            <div className="grow"><b>{l.title}</b><div className="muted small">{l.goal}</div></div><StatusBadge status={l.verification_status} />
          </Link>
        ))}
        {!data.lessons.length && <Empty title="Пока нет уроков" />}
      </div>
    </div>
  );
}

export function ModulePage() {
  const { id } = useParams(); const { data } = useFetch(`/modules/${id}`);
  return (
    <div className="stack">
      <div className="crumbs"><Link to="/courses">← Все курсы</Link></div>
      <h1>{data?.module.title || 'Модуль'}</h1><p className="muted">{data?.module.description}</p>
      <LessonList moduleId={id} />
    </div>
  );
}

function FavBtn({ type, id }) {
  const { user } = useAuth(); const toast = useToast();
  const favs = useFetch(user ? '/favorites' : null, [user?.id]);
  const on = favs.data?.favorites.some((f) => f.ref_type === type && f.ref_id === id);
  const toggle = async () => { if (!user) return toast('Войдите, чтобы добавлять в избранное'); try { on ? await del('/favorites', { ref_type: type, ref_id: id }) : await post('/favorites', { ref_type: type, ref_id: id }); favs.reload(); } catch (e) { toast(e.message); } };
  return <button className={'icon-btn' + (on ? ' on' : '')} onClick={toggle} aria-label="В избранное" title="В избранное"><Icon name="heart" fill={on ? 'currentColor' : 'none'} /></button>;
}
export { FavBtn };

function Quiz({ lessonId, questions, onDone }) {
  const { user } = useAuth(); const [ans, setAns] = useState({}); const [res, setRes] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  if (!questions.length) return null;
  const submit = async () => { setBusy(true); setErr(null); try { setRes(await post(`/lessons/${lessonId}/quiz`, { answers: questions.map((_, i) => ans[i] ?? -1) })); onDone?.(); } catch (e) { setErr(e); } finally { setBusy(false); } };
  const reset = () => { setAns({}); setRes(null); };
  return (
    <div className="stack">
      {res && <div className={'notice ' + (res.passed ? '' : 'warn')}><b>Результат: {res.score} из {res.total}.</b> {res.passed ? 'Урок засчитан как пройденный.' : 'Для зачёта нужно не менее 60%. Перечитайте урок и попробуйте снова.'}</div>}
      {questions.map((q, i) => (
        <div key={q.id} className="card">
          <b>{i + 1}. {q.question}</b>
          {q.options.map((o, oi) => {
            const d = res?.details[i]; const cls = d ? (oi === d.correct ? ' ok' : oi === d.chosen ? ' bad' : '') : ans[i] === oi ? ' sel' : '';
            return <button key={oi} type="button" disabled={!!res} className={'quiz-opt' + cls} onClick={() => setAns({ ...ans, [i]: oi })}>{o}</button>;
          })}
          {res && res.details[i].explanation && <div className="small muted" style={{ marginTop: 8 }}>Пояснение: {res.details[i].explanation}</div>}
        </div>
      ))}
      {err && <ErrorBox error={err} />}
      {!user ? <div className="notice">Чтобы сохранить результат, <Link to="/login">войдите</Link> или <Link to="/register">зарегистрируйтесь</Link>.</div>
        : res ? <button className="btn" onClick={reset}>Пройти ещё раз</button>
          : <button className="btn primary" onClick={submit} disabled={busy || Object.keys(ans).length < questions.length}>{busy ? 'Проверка…' : 'Проверить ответы'}</button>}
    </div>
  );
}

const RTYPE = { fard: 'Фард', wajib: 'Ваджиб', sunna_muakkada: 'Сунна муаккада', mustahab: 'Мустахаб' };
export function LessonPage() {
  const { id } = useParams(); const nav = useNavigate();
  const { data, loading, error, reload } = useFetch(`/lessons/${id}`);
  if (loading && !data) return <Loading rows={6} />;   // не размонтируем страницу при фоновой перезагрузке (иначе пропадёт результат теста)
  if (error && !data) return <ErrorBox error={error} retry={reload} />;
  const { lesson: l, quiz, refs, siblings } = data; const b = l.body || {};
  const idx = siblings.findIndex((s) => s.id === l.id); const prev = siblings[idx - 1], next = siblings[idx + 1];
  const isQuizOnly = l.position === 99;
  return (
    <article className="stack">
      <div className="crumbs"><Link to="/courses">Курсы</Link> / <Link to={`/courses/${l.module_id}`}>{l.module_title}</Link></div>
      <div className="row between"><h1 style={{ margin: 0 }}>{l.title}</h1><div className="row"><StatusBadge status={l.verification_status} /><FavBtn type="lesson" id={l.id} /></div></div>
      <div className="muted">Для кого: {l.audience || 'новичок'} · Цель: {l.goal}</div>
      {l.verification_status !== 'verified' && l.verification_status !== 'published' && (
        <div className="notice warn"><b>Материал ещё не проверен редактором.</b> {b.status_note || 'Содержание подготовлено на основе первоисточников, но требует проверки квалифицированным учёным перед использованием.'} {l.is_fiqh && 'Это не фетва.'}</div>
      )}
      {b.simple && <Section title="Простое объяснение"><p style={{ fontSize: '1.08rem' }}>{b.simple}</p></Section>}
      {!!b.steps?.length && <Section title="По шагам"><ol className="steps">{b.steps.map((s, i) => <li key={i}>{s}</li>)}</ol></Section>}
      {!!b.hanafi_rulings?.length && (
        <Section title="Положение по ханафитскому мазхабу">
          <div className="stack">{b.hanafi_rulings.map((r) => (
            <div key={r.id} className="card soft">
              <div className="row between"><b>{r.topic || RTYPE[r.ruling_type] || 'Положение'}</b><StatusBadge status={r.verification_status || 'review_required'} /></div>
              <p style={{ marginTop: 8 }}>{r.ruling_text || r.text}</p>
              <div className="small muted">{r.ruling_type && `Категория: ${RTYPE[r.ruling_type] || r.ruling_type} · `}Довод: {r.evidence_reference || r.evidence_type || r.evidence || 'не указан в источнике'} · Книга: {r.book_title || 'не сверено'}</div>
              {r.review_notes && <div className="small" style={{ marginTop: 6 }}>⚠ {r.review_notes}</div>}
              {!!r.other_madhhabs?.length && <div className="small" style={{ marginTop: 6 }}><b>Другие мазхабы (предварительно, без источников):</b> {r.other_madhhabs.map((o) => `${o.madhhab}: ${o.position}`).join('; ')}</div>}
            </div>))}</div>
        </Section>
      )}
      {!!b.draft_facts?.length && <Section title="Сведения"><ul>{b.draft_facts.map((f, i) => <li key={i}>{f.text} <span className="small muted">({f.status === 'consensus_unsourced' ? 'общеизвестное, источник не указан' : f.status})</span></li>)}</ul></Section>}
      {!!b.takeaways?.length && <Section title="Основные выводы"><ul>{b.takeaways.map((s, i) => <li key={i}>{s}</li>)}</ul></Section>}
      {(refs.verses.length > 0 || refs.hadiths.length > 0) && (
        <Section title="Источники: аяты и хадисы">
          <div className="stack">{refs.verses.slice(0, 12).map((v) => <VerseCard key={v.id} v={v} />)}{refs.hadiths.map((h) => <HadithCard key={h.id} h={h} />)}</div>
          {refs.verses.length > 12 && <p className="small muted">Показаны первые 12 аятов.</p>}
        </Section>
      )}
      {!!b.mistakes?.length && <Section title="Распространённые ошибки"><ul>{b.mistakes.map((s, i) => <li key={i}>{s}</li>)}</ul></Section>}
      {b.practice && <Section title="Практическое задание"><div className="card soft">{b.practice}</div></Section>}
      {b.pending && <div className="notice">В работе: {b.pending}</div>}
      {b.reliability_note && <div className="small muted">{b.reliability_note}</div>}
      {quiz.length > 0 && <Section title={isQuizOnly ? 'Тест' : `Тест (${quiz.length} вопросов)`}><Quiz lessonId={l.id} questions={quiz} onDone={reload} /></Section>}
      <div className="row between" style={{ marginTop: 28 }}>
        {prev ? <Link className="btn" to={`/courses/lesson/${prev.id}`}>← {prev.title.slice(0, 28)}</Link> : <span />}
        {next ? <Link className="btn primary" to={`/courses/lesson/${next.id}`}>Далее →</Link> : <Link className="btn" to={`/courses/${l.module_id}`}>К модулю</Link>}
      </div>
    </article>
  );
}
