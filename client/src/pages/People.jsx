import { Link, useParams } from 'react-router-dom';
import { useFetch, Loading, ErrorBox, Empty, StatusBadge, HadithCard, Section } from '../components';
import { FavBtn } from './Courses';

export function People() {
  const { data, loading, error, reload } = useFetch('/people');
  if (loading) return <Loading rows={5} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const g = (k) => data.people.filter((p) => p.kind === k);
  const Card = ({ p }) => <Link to={`/people/${p.id}`} className="card hover stack"><div className="row between"><b>{p.name_ru}</b><StatusBadge status={p.verification_status} /></div><div className="small muted">{p.full_name}</div>{p.school && <span className="badge">{p.school} мазхаб</span>}</Link>;
  return (
    <div className="stack">
      <div><h1>Сподвижники и учёные</h1><p className="muted">Подтверждены только достоинства, названные в достоверных хадисах (с оценками). Подробные биографии ожидают работы с Ибн Саадом, Ибн Хаджаром, аз-Захаби и др. — пустые разделы честно отмечены.</p></div>
      <h2>Десять обещанных Раем</h2><div className="grid g2">{g('sahabi').map((p) => <Card key={p.id} p={p} />)}</div>
      <h2>Четыре имама</h2><div className="grid g2">{g('imam').map((p) => <Card key={p.id} p={p} />)}</div>
      <Link className="btn" to="/courses/lesson/m10.quiz">Тест по сподвижникам</Link> <Link className="btn" to="/courses/lesson/m11.quiz">Тест по имамам</Link>
    </div>
  );
}

const SEC = { childhood_before_islam: 'Детство и жизнь до ислама', acceptance_of_islam: 'Принятие ислама', relation_with_prophet: 'Отношения с Пророком ﷺ', main_events: 'Основные события', qualities: 'Качества', contribution: 'Вклад в ислам', biography: 'Биография', teachers: 'Учителя', students: 'Ученики', methodology: 'Методология', works: 'Труды' };
export function PersonPage() {
  const { id } = useParams(); const { data, loading, error, reload } = useFetch(`/people/${id}`);
  if (loading) return <Loading rows={5} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const { person: p, hadiths } = data; const d = p.data || {};
  const empty = Object.entries(d.sections || {}).filter(([, v]) => !v || (Array.isArray(v) && !v.length)).map(([k]) => SEC[k] || k);
  return (
    <div className="stack">
      <div className="crumbs"><Link to="/people">← Все</Link></div>
      <div className="row between"><h1 style={{ margin: 0 }}>{p.name_ru}</h1><div className="row"><StatusBadge status={p.verification_status} /><FavBtn type="person" id={p.id} /></div></div>
      <div className="muted">{p.full_name}{d.origin ? ` · ${d.origin}` : ''}{d.school ? ` · ${d.school} мазхаб` : ''}{d.death_year_h_draft ? ` · год смерти (по хиджре, не проверено): ${d.death_year_h_draft}` : ''}</div>
      <div className="notice warn">Сведения ниже общеизвестны, но источник в системе не подтверждён. Подробные разделы не заполнены, чтобы не приписывать ничего без ссылки на источник.</div>
      <Section title="Общие сведения"><ul>{(d.draft_facts || []).map((f, i) => <li key={i}>{f.text}</li>)}</ul>{d.review_notes && <div className="small muted">⚠ {d.review_notes}</div>}</Section>
      {!!hadiths.length && <Section title="Подтверждено хадисами"><div className="stack">{hadiths.map((h) => <HadithCard key={h.id} h={h} />)}</div></Section>}
      {d.dossier && <Section title="Досье Абу Ханифы (черновик)"><div className="card soft stack"><div><b>Ученики:</b> {d.dossier.students.map((s) => `${s.name} (ум. ~${s.death_year_h_draft} г.х., не проверено)`).join('; ')}</div>
        <div><b>Основы права (требует проверки):</b> {d.dossier.methodology.sources_of_law.join(', ')}</div><div className="small muted">{d.dossier.methodology.note}</div></div></Section>}
      {!!d.works?.length || d.sections?.works ? <Section title="Труды"><ul>{(d.sections?.works || []).map((w, i) => <li key={i}>{w}</li>)}</ul></Section> : null}
      {!!empty.length && <Section title="Ожидает источников"><p className="muted">Разделы без проверенных данных: {empty.join(', ')}.</p><div className="small muted">Нужны источники: {(d.sources_required || []).join('; ')}</div></Section>}
    </div>
  );
}
