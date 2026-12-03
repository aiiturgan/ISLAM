import { useState } from 'react';
import { useAuth } from '../auth';
import { get, post, put, patch, del } from '../api';
import { useFetch, Loading, ErrorBox, Empty, StatusBadge, STATUS, useToast } from '../components';

const lines = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean);

function Overview() {
  const { data, loading, error, reload } = useFetch('/admin/stats');
  if (loading) return <Loading />; if (error) return <ErrorBox error={error} retry={reload} />;
  const S = ({ t, v }) => <div className="card center"><div className="muted small">{t}</div><b style={{ fontSize: 30, fontFamily: 'var(--font-display)' }}>{v}</b></div>;
  const row = (o) => Object.entries(o || {}).map(([k, v]) => `${STATUS[k] || k}: ${v}`).join(' · ');
  return (<div className="stack"><div className="grid g3"><S t="Пользователи" v={data.users} /><S t="За 7 дней" v={data.users_week} /><S t="Уроков" v={data.lessons} /><S t="Пройдено уроков" v={data.completed} /><S t="Попыток тестов" v={data.quiz_results} /><S t="Вопросов ассистенту" v={data.chats} /></div>
    <div className="card stack"><h3 style={{ margin: 0 }}>Статусы проверки</h3>{['lessons', 'hadiths', 'duas', 'rulings'].map((k) => <div key={k}><b>{{ lessons: 'Уроки', hadiths: 'Хадисы', duas: 'Дуа', rulings: 'Фикхие положения' }[k]}:</b> <span className="muted">{row(data.status[k])}</span></div>)}
      <div className="notice small">Статусы <b>verified</b> и <b>published</b> присваиваются только администратором вручную, с примечанием о проверке. Автоматически они не меняются.</div></div></div>);
}

function Users() {
  const [q, setQ] = useState(''); const { data, loading, error, reload } = useFetch('/admin/users?q=' + encodeURIComponent(q)); const toast = useToast(); const { user: me } = useAuth();
  const upd = async (id, body) => { try { await patch('/admin/users/' + id, body); toast('Сохранено'); reload(); } catch (e) { toast(e.message); } };
  return (<div className="stack"><input className="input" placeholder="Поиск по email или имени" value={q} onChange={(e) => setQ(e.target.value)} />
    {loading ? <Loading /> : error ? <ErrorBox error={error} retry={reload} /> : <div className="card table-wrap"><table className="t"><thead><tr><th>Имя</th><th>Email</th><th>Роль</th><th>Активен</th><th>Регистрация</th></tr></thead><tbody>
      {data.users.map((u) => <tr key={u.id}><td>{u.display_name}</td><td>{u.email}</td><td><select className="input" style={{ minHeight: 34, padding: '2px 8px' }} value={u.role} disabled={u.id === me.id} onChange={(e) => upd(u.id, { role: e.target.value })}><option value="user">Ученик</option><option value="editor">Редактор</option><option value="admin">Администратор</option></select></td>
        <td><input type="checkbox" checked={u.is_active} disabled={u.id === me.id} onChange={(e) => upd(u.id, { is_active: e.target.checked })} aria-label="Активен" /></td><td className="muted">{new Date(u.created_at).toLocaleDateString('ru')}</td></tr>)}</tbody></table></div>}</div>);
}

function LessonEditor({ id, onClose, modules }) {
  const isNew = !id; const toast = useToast();
  const { data, loading } = useFetch(id ? '/admin/lessons/' + id : null);
  const [f, setF] = useState(null); const [err, setErr] = useState(null);
  const base = isNew ? { id: '', module_id: modules[0]?.id, position: 50, title: '', goal: '', audience: 'Новичок', published: true, body: {}, quiz: [] } : data && { ...data.lesson, quiz: data.quiz };
  const cur = f || (base && { ...base, simple: base.body?.simple || '', steps: (base.body?.steps || []).join('\n'), takeaways: (base.body?.takeaways || []).join('\n'), mistakes: (base.body?.mistakes || []).join('\n'), practice: base.body?.practice || '' });
  if (!isNew && loading) return <Loading />; if (!cur) return null;
  const set = (k, v) => setF({ ...cur, [k]: v });
  const setQ = (i, k, v) => set('quiz', cur.quiz.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const save = async () => {
    setErr(null);
    const body = { ...(base.body || {}), simple: cur.simple || undefined, steps: lines(cur.steps), takeaways: lines(cur.takeaways), mistakes: lines(cur.mistakes), practice: cur.practice || undefined };
    const quiz = cur.quiz.map((x) => ({ question: x.question, options: Array.isArray(x.options) ? x.options : lines(x.options), correct_index: Number(x.correct_index), explanation: x.explanation || null }));
    const payload = { module_id: cur.module_id, position: Number(cur.position), title: cur.title, goal: cur.goal || null, audience: cur.audience || null, body, published: cur.published, quiz };
    try { isNew ? await post('/admin/lessons', { ...payload, id: cur.id }) : await put('/admin/lessons/' + id, payload); toast('Урок сохранён. Если он был проверен, статус возвращён на «требует проверки».'); onClose(true); } catch (e) { setErr(e.message); }
  };
  return (
    <div className="card stack">
      <div className="row between"><h3 style={{ margin: 0 }}>{isNew ? 'Новый урок' : 'Редактирование: ' + id}</h3><button className="btn sm" onClick={() => onClose(false)}>Закрыть</button></div>
      {isNew && <div className="field"><label>ID (латиница, напр. m01.l99)</label><input className="input" value={cur.id} onChange={(e) => set('id', e.target.value)} /></div>}
      <div className="grid g2"><div className="field"><label>Модуль</label><select className="input" value={cur.module_id} onChange={(e) => set('module_id', e.target.value)}>{modules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}</select></div>
        <div className="field"><label>Позиция</label><input className="input" type="number" value={cur.position} onChange={(e) => set('position', e.target.value)} /></div></div>
      <div className="field"><label>Название</label><input className="input" value={cur.title} onChange={(e) => set('title', e.target.value)} /></div>
      <div className="field"><label>Цель обучения</label><input className="input" value={cur.goal || ''} onChange={(e) => set('goal', e.target.value)} /></div>
      <div className="field"><label>Простое объяснение</label><textarea className="input" value={cur.simple} onChange={(e) => set('simple', e.target.value)} /></div>
      <div className="grid g2"><div className="field"><label>Шаги (по строке)</label><textarea className="input" value={cur.steps} onChange={(e) => set('steps', e.target.value)} /></div><div className="field"><label>Выводы (по строке)</label><textarea className="input" value={cur.takeaways} onChange={(e) => set('takeaways', e.target.value)} /></div></div>
      <div className="grid g2"><div className="field"><label>Ошибки (по строке)</label><textarea className="input" value={cur.mistakes} onChange={(e) => set('mistakes', e.target.value)} /></div><div className="field"><label>Практическое задание</label><textarea className="input" value={cur.practice} onChange={(e) => set('practice', e.target.value)} /></div></div>
      <label className="row"><input type="checkbox" checked={cur.published} onChange={(e) => set('published', e.target.checked)} /> Показывать пользователям</label>
      <h3>Тест</h3>
      {cur.quiz.map((x, i) => <div key={i} className="card soft stack"><input className="input" placeholder="Вопрос" value={x.question} onChange={(e) => setQ(i, 'question', e.target.value)} />
        <textarea className="input" placeholder="Варианты (по строке)" value={Array.isArray(x.options) ? x.options.join('\n') : x.options} onChange={(e) => setQ(i, 'options', e.target.value)} />
        <div className="row"><label className="small">Номер правильного (с 0):</label><input className="input" style={{ width: 80 }} type="number" min="0" value={x.correct_index} onChange={(e) => setQ(i, 'correct_index', e.target.value)} /><input className="input grow" placeholder="Пояснение" value={x.explanation || ''} onChange={(e) => setQ(i, 'explanation', e.target.value)} /><button className="btn sm danger" onClick={() => set('quiz', cur.quiz.filter((_, j) => j !== i))}>Удалить</button></div></div>)}
      <button className="btn sm" onClick={() => set('quiz', [...cur.quiz, { question: '', options: ['', ''], correct_index: 0, explanation: '' }])}>+ Вопрос</button>
      {err && <div className="notice err">{err}</div>}<button className="btn primary" onClick={save}>Сохранить</button>
    </div>
  );
}

function Content() {
  const mods = useFetch('/admin/modules'); const [mod, setMod] = useState(''); const lessons = useFetch('/admin/lessons?module=' + mod); const [edit, setEdit] = useState(undefined); const toast = useToast(); const { user } = useAuth();
  if (mods.loading) return <Loading />;
  const done = (changed) => { setEdit(undefined); if (changed) lessons.reload(); };
  const delLesson = async (id) => { if (!confirm('Удалить урок ' + id + '? Действие необратимо.')) return; try { await del('/admin/lessons/' + id); lessons.reload(); toast('Удалено'); } catch (e) { toast(e.message); } };
  const toggleMod = async (m) => { await patch('/admin/modules/' + m.id, { published: !m.published }); mods.reload(); };
  if (edit !== undefined) return <LessonEditor id={edit} onClose={done} modules={mods.data.modules} />;
  return (<div className="stack"><div className="row between"><select className="input" style={{ maxWidth: 360 }} value={mod} onChange={(e) => setMod(e.target.value)}><option value="">Все модули</option>{mods.data.modules.map((m) => <option key={m.id} value={m.id}>{m.position}. {m.title}</option>)}</select><button className="btn primary" onClick={() => setEdit(null)}>+ Новый урок</button></div>
    <div className="card table-wrap"><table className="t"><thead><tr><th>Модуль</th><th>Уроки / статус</th></tr></thead><tbody>{mods.data.modules.map((m) => <tr key={m.id}><td>{m.position}. {m.title}</td><td><label className="row small"><input type="checkbox" checked={m.published} onChange={() => toggleMod(m)} /> опубликован</label></td></tr>)}</tbody></table></div>
    {lessons.loading ? <Loading /> : lessons.error ? <ErrorBox error={lessons.error} retry={lessons.reload} /> : <div className="card table-wrap"><table className="t"><thead><tr><th>ID</th><th>Название</th><th>Статус</th><th /></tr></thead><tbody>{lessons.data.lessons.map((l) => <tr key={l.id}><td>{l.id}</td><td>{l.title}{!l.published && <span className="badge draft" style={{ marginLeft: 6 }}>скрыт</span>}</td><td><StatusBadge status={l.verification_status} /></td><td><div className="row"><button className="btn sm" onClick={() => setEdit(l.id)}>Изменить</button>{user.role === 'admin' && <button className="btn sm danger" onClick={() => delLesson(l.id)}>Удалить</button>}</div></td></tr>)}</tbody></table></div>}</div>);
}

const ENTITIES = [['lesson', 'Уроки'], ['hadith', 'Хадисы'], ['dua', 'Дуа'], ['ruling', 'Фикх. положения'], ['module', 'Модули']];
function Review() {
  const { user } = useAuth(); const toast = useToast();
  const [entity, setEntity] = useState('lesson'); const [status, setStatus] = useState('review_required');
  const { data, loading, error, reload } = useFetch(`/admin/review?entity=${entity}&status=${status}`);
  const [sel, setSel] = useState(null); const [to, setTo] = useState('verified'); const [notes, setNotes] = useState('');
  const apply = async () => { try { await post('/admin/status', { entity, id: sel, status: to, notes: notes || undefined }); toast('Статус изменён и записан в журнал проверок'); setSel(null); setNotes(''); reload(); } catch (e) { toast(e.message); } };
  return (<div className="stack"><div className="notice small">Присваивайте <b>verified</b>/<b>published</b> только после реальной сверки с первоисточниками и ханафитскими книгами. Укажите в примечании, кто и по каким источникам проверил — запись попадёт в журнал проверок.</div>
    <div className="row"><select className="input" style={{ maxWidth: 220 }} value={entity} onChange={(e) => setEntity(e.target.value)}>{ENTITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <select className="input" style={{ maxWidth: 220 }} value={status} onChange={(e) => setStatus(e.target.value)}>{Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
    {sel && <div className="card stack"><b>{sel}</b><select className="input" value={to} onChange={(e) => setTo(e.target.value)}>{Object.entries(STATUS).filter(([v]) => user.role === 'admin' || !['verified', 'published'].includes(v)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <textarea className="input" placeholder="Примечание: кто проверил, по каким источникам (обязательно для verified/published)" value={notes} onChange={(e) => setNotes(e.target.value)} /><div className="row"><button className="btn primary" onClick={apply}>Применить</button><button className="btn" onClick={() => setSel(null)}>Отмена</button></div></div>}
    {loading ? <Loading /> : error ? <ErrorBox error={error} retry={reload} /> : !data.items.length ? <Empty title="Нет записей с таким статусом" /> : <div className="card table-wrap"><table className="t"><tbody>{data.items.map((i) => <tr key={i.id}><td>{i.id}</td><td>{i.title}</td><td><StatusBadge status={i.verification_status} /></td><td><button className="btn sm" onClick={() => setSel(i.id)}>Изменить статус</button></td></tr>)}</tbody></table></div>}
  </div>);
}

const SAMPLE = JSON.stringify({ lessons: [{ id: 'm01.l90', module_id: 'm01_basics', position: 90, title: 'Пример урока', goal: 'Проверка импорта', audience: 'Новичок', body: { simple: 'Текст объяснения.', steps: ['Шаг 1'] }, published: false, quiz: [{ question: 'Вопрос?', options: ['Да', 'Нет'], correct_index: 0, explanation: 'Потому что.' }] }] }, null, 2);
function ImportTab() {
  const [text, setText] = useState(SAMPLE); const [res, setRes] = useState(null); const [err, setErr] = useState(null); const toast = useToast();
  const run = async () => { setErr(null); setRes(null); let j; try { j = JSON.parse(text); } catch { return setErr('Некорректный JSON'); } try { setRes(await post('/admin/import', j)); } catch (e) { setErr(e.message); } };
  const reseed = async () => { if (!confirm('Повторно загрузить материалы из папки content/? Существующие записи не перезаписываются.')) return; try { const r = await post('/admin/reseed'); toast('Готово: ' + JSON.stringify(r.report).slice(0, 120)); } catch (e) { toast(e.message); } };
  return (<div className="stack"><div className="notice small">Импортированные уроки получают статус <b>draft</b>. Существующие id пропускаются.</div><textarea className="input" style={{ minHeight: 280, fontFamily: 'monospace' }} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
    {err && <div className="notice err">{err}</div>}{res && <div className="notice">Импортировано: {res.imported}, пропущено: {res.skipped}</div>}
    <div className="row"><button className="btn primary" onClick={run}>Импортировать JSON</button><button className="btn" onClick={reseed}>Загрузить материалы из content/</button></div></div>);
}

function Audit() {
  const a = useFetch('/admin/audit'); const r = useFetch('/admin/reviews');
  if (a.loading) return <Loading />; if (a.error) return <ErrorBox error={a.error} retry={a.reload} />;
  return (<div className="stack"><h3>Журнал проверок</h3><div className="card table-wrap"><table className="t"><tbody>{(r.data?.reviews || []).map((x) => <tr key={x.id}><td className="muted">{new Date(x.reviewed_at).toLocaleString('ru')}</td><td>{x.entity_type} <b>{x.entity_id}</b></td><td>{x.from_status} → <b>{x.to_status}</b></td><td>{x.email}</td><td className="small">{x.notes}</td></tr>)}{!r.data?.reviews.length && <tr><td className="muted">Пока нет записей.</td></tr>}</tbody></table></div>
    <h3>Журнал действий</h3><div className="card table-wrap"><table className="t"><tbody>{a.data.log.map((x) => <tr key={x.id}><td className="muted">{new Date(x.created_at).toLocaleString('ru')}</td><td>{x.email || '—'}</td><td><b>{x.action}</b> {x.entity} {x.entity_id}</td><td className="muted small">{x.ip}</td></tr>)}</tbody></table></div></div>);
}

function AiSettings() {
  const { data, loading, error, reload } = useFetch('/admin/settings/ai'); const toast = useToast(); const [f, setF] = useState(null);
  if (loading) return <Loading />; if (error) return <ErrorBox error={error} retry={reload} />;
  const cur = f || data.settings; const set = (k, v) => setF({ ...cur, [k]: v });
  const save = async () => { try { await put('/admin/settings/ai', { ...cur, max_tokens: Number(cur.max_tokens) }); toast('Настройки сохранены'); reload(); } catch (e) { toast(e.message); } };
  return (<div className="stack" style={{ maxWidth: 560 }}>
    <div className={'notice ' + (data.api_key_configured ? '' : 'warn')}>{data.api_key_configured ? '✓ AI-ключ задан на сервере' + (data.provider ? ' (' + data.provider + ').' : '.') : 'Ключ GEMINI_API_KEY не задан. Добавьте его в server/.env и перезапустите сервер. Ключ никогда не показывается в интерфейсе.'}</div>
    <label className="row"><input type="checkbox" checked={cur.enabled} onChange={(e) => set('enabled', e.target.checked)} /> Ассистент включён</label>
    <div className="field"><label>Модель</label><input className="input" value={cur.model} onChange={(e) => set('model', e.target.value)} />{data.env_model_override && <span className="small muted">Переопределена переменной AI_MODEL: {data.env_model_override}</span>}</div>
    <div className="field"><label>Минимальный статус материалов для ответов</label><select className="input" value={cur.min_status} onChange={(e) => set('min_status', e.target.value)}>{Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l} и выше</option>)}</select><span className="small muted">Для строгого режима выберите «Проверено»: ассистент будет отвечать только по материалам, прошедшим проверку.</span></div>
    <div className="field"><label>Максимум токенов ответа</label><input className="input" type="number" value={cur.max_tokens} onChange={(e) => set('max_tokens', e.target.value)} /></div>
    <button className="btn primary" onClick={save}>Сохранить</button></div>);
}

export default function Admin() {
  const { user } = useAuth(); const isAdmin = user.role === 'admin';
  const tabs = [['overview', 'Обзор', Overview], ['content', 'Контент', Content], ['review', 'Проверка', Review], ...(isAdmin ? [['users', 'Пользователи', Users], ['import', 'Импорт', ImportTab], ['audit', 'Журнал', Audit], ['ai', 'AI-настройки', AiSettings]] : [])];
  const [t, setT] = useState('overview'); const Cur = tabs.find((x) => x[0] === t)[2];
  return (<div className="stack"><h1>Администрирование</h1><div className="tabs">{tabs.map(([k, l]) => <button key={k} className={'tab-btn' + (t === k ? ' on' : '')} onClick={() => setT(k)}>{l}</button>)}</div><Cur /></div>);
}
