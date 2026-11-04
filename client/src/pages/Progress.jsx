import { Link } from 'react-router-dom';
import { useFetch, Loading, ErrorBox, Empty, Icon, useToast } from '../components';
import { del } from '../api';

const LINK = (f) => ({ lesson: `/courses/lesson/${f.ref_id}`, verse: `/quran/${f.ref_id.split('.')[1]}#${f.ref_id.split('.')[2]}`, hadith: `/hadiths?id=${f.ref_id}`, dua: `/duas?id=${f.ref_id}`, person: `/people/${f.ref_id}` })[f.ref_type];
const TYPE = { lesson: 'Урок', verse: 'Аят', hadith: 'Хадис', dua: 'Дуа', person: 'Биография' };

export default function Progress() {
  const p = useFetch('/progress'); const f = useFetch('/favorites'); const a = useFetch('/activity'); const toast = useToast();
  if (p.loading) return <Loading rows={5} />;
  if (p.error) return <ErrorBox error={p.error} retry={p.reload} />;
  const d = p.data; const pct = Math.round((d.done / Math.max(1, d.total)) * 100);
  const rm = async (x) => { try { await del('/favorites', { ref_type: x.ref_type, ref_id: x.ref_id }); f.reload(); } catch (e) { toast(e.message); } };
  const AT = { lesson_view: 'Открыт урок', quiz: 'Пройден тест' };
  return (
    <div className="stack">
      <div><h1>Прогресс и тесты</h1><p className="muted">Результаты сохраняются в вашем аккаунте. Урок засчитывается при результате теста от 60%.</p></div>
      <div className="grid g2">
        <div className="card row"><div className="ring" style={{ '--p': pct }}><b>{pct}%</b></div><div><h3 style={{ margin: 0 }}>{d.done} из {d.total} уроков</h3><div className="muted small">Средний балл тестов: {d.avg_score}%</div>{d.next && <Link to={`/courses/lesson/${d.next.id}`} className="btn sm primary" style={{ marginTop: 8 }}>Следующий урок</Link>}</div></div>
        <div className="card stack"><b>По модулям</b>{d.byModule.map((m) => <div key={m.id}><div className="row between small"><span>{m.title}</span><span className="muted">{m.done}/{m.total}</span></div><div className="progress"><i style={{ width: (m.total ? (m.done / m.total) * 100 : 0) + '%' }} /></div></div>)}</div>
      </div>
      <h2>Результаты тестов</h2>
      {d.results.length ? <div className="card table-wrap"><table className="t"><thead><tr><th>Урок</th><th>Результат</th><th>Дата</th></tr></thead><tbody>{d.results.map((r) => <tr key={r.id}><td><Link to={`/courses/lesson/${r.lesson_id}`}>{r.title}</Link></td><td><b>{r.score}/{r.total}</b> <span className="muted">({Math.round((r.score / r.total) * 100)}%)</span></td><td className="muted">{new Date(r.created_at).toLocaleString('ru')}</td></tr>)}</tbody></table></div> : <Empty icon="chart" title="Тестов пока нет">Откройте любой урок и пройдите тест внизу страницы.</Empty>}
      <h2>Избранное</h2>
      {f.data?.favorites.length ? <div className="grid g2">{f.data.favorites.map((x) => <div key={x.ref_type + x.ref_id} className="card row between"><Link to={LINK(x)}><span className="badge">{TYPE[x.ref_type]}</span> {x.ref_id}</Link><button className="icon-btn" onClick={() => rm(x)} aria-label="Убрать из избранного"><Icon name="trash" width="18" /></button></div>)}</div> : <Empty icon="heart" title="Избранное пусто">Нажимайте на сердечко рядом с уроками, аятами, хадисами и дуа.</Empty>}
      <h2>История обучения</h2>
      <div className="card">{a.data?.activity.length ? a.data.activity.slice(0, 15).map((x, i) => <div key={i} className="row between small" style={{ padding: '6px 0', borderBottom: '1px dashed var(--line)' }}><span>{AT[x.type] || x.type}: <Link to={`/courses/lesson/${x.ref_id}`}>{x.title || x.ref_id}</Link></span><span className="muted">{new Date(x.created_at).toLocaleString('ru')}</span></div>) : <span className="muted">Пока пусто.</span>}</div>
    </div>
  );
}
