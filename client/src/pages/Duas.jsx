import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFetch, Loading, ErrorBox, Empty, Ar, Grades, StatusBadge, Section } from '../components';
import { FavBtn } from './Courses';

function DuaCard({ d, hadith }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card stack" id={d.id}>
      <div className="row between"><b>{d.category}</b><div className="row"><StatusBadge status={d.verification_status} /><FavBtn type="dua" id={d.id} /></div></div>
      {d.kind === 'quran' && <><Ar>{d.text_ar}</Ar><p style={{ margin: 0 }}>{d.translation_ru}</p></>}
      {d.kind === 'hadith' && (hadith ? <>
        <div className="notice small">Арабский текст самой формулы пока не выделен из полного текста хадиса (он содержит цепочку передатчиков) — выделяется редактором по источнику. Транслитерация и русский перевод отсутствуют.</div>
        <button className="btn sm ghost" onClick={() => setOpen(!open)}>{open ? 'Скрыть полный текст хадиса' : 'Показать полный текст хадиса'}</button>
        {open && <div className="stack"><Ar style={{ fontSize: '1.2rem' }}>{hadith.text_ar}</Ar><p className="small" dir="ltr">{hadith.text_en}</p></div>}</> : null)}
      <div className="small"><b>Когда читается:</b> {d.when_to_recite || 'не указано'}</div>
      {d.confirmed_virtue ? <div className="small"><b>Подтверждённое достоинство (по тексту источника):</b> {d.confirmed_virtue}</div> : <div className="small muted">Особое достоинство не указано.</div>}
      {d.repetitions && <div className="small"><b>Повторений:</b> {d.repetitions} (по тексту хадиса)</div>}
      <div className="small muted">
        {d.kind === 'hadith' ? <>Источник: {d.collection} №{d.hadith_number} · передатчик: {d.narrator || '—'} · составитель: {d.collector}</> : <>Источник: Коран, {d.source_id?.replace('q.', '').replace('.', ':')} · перевод Э. Кулиева</>}
        {d.source_url && <> · <a href={d.source_url} target="_blank" rel="noreferrer noopener">Проверить ↗</a></>}
      </div>
      {d.kind === 'hadith' && (d.grades?.length ? <Grades h={{ grades: d.grades, grade_disagreement: d.grade_disagreement }} /> : <div className="small muted">Оценка: для сборника аль-Бухари указать общепринятую оценку с атрибуцией.</div>)}
      {d.review_notes && d.kind === 'hadith' && <div className="small muted">⚠ {d.review_notes}</div>}
    </div>
  );
}

export default function Duas() {
  const { data, loading, error, reload } = useFetch('/duas');
  const [tab, setTab] = useState('duas'); const [cat, setCat] = useState('Все');
  const [sp] = useSearchParams();
  const hmap = useMemo(() => Object.fromEntries((data?.hadiths || []).map((h) => [h.id, h])), [data]);
  const cats = useMemo(() => ['Все', ...new Set((data?.duas || []).map((d) => d.category.replace(/ \(.*\)/, '')))], [data]);
  const byId = useMemo(() => Object.fromEntries((data?.duas || []).map((d) => [d.id, d])), [data]);
  if (loading) return <Loading rows={5} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const focus = sp.get('id');
  const list = data.duas.filter((d) => (focus ? d.id === focus : cat === 'Все' || d.category.startsWith(cat)));
  return (
    <div className="stack">
      <div><h1>Дуа и азкары</h1><p className="muted">Каждое дуа — с источником, передатчиком, оценкой достоверности (с именами оценщиков) и временем чтения. Награды и число повторений указаны только если они есть в тексте источника.</p></div>
      <div className="tabs"><button className={'tab-btn' + (tab === 'duas' ? ' on' : '')} onClick={() => setTab('duas')}>Дуа ({data.duas.length})</button><button className={'tab-btn' + (tab === 'adhkar' ? ' on' : '')} onClick={() => setTab('adhkar')}>Азкары ({data.adhkar.length})</button></div>
      {tab === 'duas' ? <>
        {!focus && <div className="chips">{cats.map((c) => <button key={c} className={'chip' + (c === cat ? ' on' : '')} onClick={() => setCat(c)}>{c}</button>)}</div>}
        <div className="stack">{list.map((d) => <DuaCard key={d.id} d={d} hadith={hmap[d.source_id]} />)}{!list.length && <Empty icon="dua" title="Нет дуа в этой категории" />}</div>
      </> : (
        <div className="stack">{data.adhkar.map((g) => (
          <div key={g.id} className="card stack"><div className="row between"><h3 style={{ margin: 0 }}>{g.category}</h3><StatusBadge status={g.verification_status} /></div>
            {g.dua_ids.length ? g.dua_ids.map((id) => byId[id] && <div key={id} className="small"><b>•</b> {byId[id].category} — {byId[id].collection} №{byId[id].hadith_number}{g.repetitions?.[id] ? <b> · {g.repetitions[id]} раза (по тексту хадиса)</b> : <span className="muted"> · число повторений в источнике не указано</span>}</div>) : <div className="muted small">Источники ещё не подобраны.</div>}
            {g.note && <div className="small muted">{g.note}</div>}</div>))}</div>)}
    </div>
  );
}
