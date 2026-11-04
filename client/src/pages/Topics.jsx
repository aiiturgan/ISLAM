import { Link, useSearchParams } from 'react-router-dom';
import { useFetch, Loading, ErrorBox, Empty, StatusBadge } from '../components';
import { LessonList } from './Courses';

export function Tahara() {
  return (
    <div className="stack">
      <div><h1>Омовение, гусль и таяммум</h1><p className="muted">Курс о ритуальной чистоте по ханафитскому мазхабу. Источники: Коран 5:6 и 4:43, хадисы из аль-Бухари. Положения помечены как требующие проверки по ханафитским книгам. Хайз, нифас и истиха́да в курс не включены — они требуют отдельного разбора по книге и проверки учёным.</p></div>
      <LessonList moduleId="m03_tahara" />
    </div>
  );
}

export function History() {
  return (
    <div className="stack">
      <div><h1>История ислама</h1><p className="muted">От Аравии до исламской науки. Достоверные сведения (Коран, хадисы) отделены от исторической традиции; сведения без источника помечены.</p></div>
      <div className="grid g2"><Link to="/people" className="card hover"><b>Сподвижники и имамы →</b><div className="muted small">Десять обещанных Раем, четыре имама мазхабов</div></Link>
        <Link to="/courses/m13_ethics" className="card hover"><b>Нравственность и повседневная жизнь →</b><div className="muted small">Модуль 13</div></Link></div>
      <LessonList moduleId="m09_history" />
    </div>
  );
}

export function SearchPage() {
  const [sp] = useSearchParams(); const term = sp.get('q') || '';
  const { data, loading, error, reload } = useFetch(term.length > 1 ? '/search?q=' + encodeURIComponent(term) : null, [term]);
  const T = { lesson: 'Урок', hadith: 'Хадис', dua: 'Дуа', ruling: 'Фикх', bio: 'Биография' };
  return (
    <div className="stack"><h1>Поиск: «{term}»</h1>
      {loading ? <Loading /> : error ? <ErrorBox error={error} retry={reload} /> : !data?.results.length ? <Empty icon="search" title="Ничего не найдено">Попробуйте другие слова или поищите по Корану в разделе «Коран».</Empty> : (
        <div className="stack">{data.results.map((r) => (
          <Link key={r.ref_type + r.ref_id} to={r.link || '/'} className="card hover"><div className="row between"><span className="badge">{T[r.ref_type] || r.ref_type}</span><StatusBadge status={r.verification_status} /></div><b>{r.title}</b><div className="small muted">{r.snippet}…</div></Link>))}</div>)}
    </div>
  );
}
