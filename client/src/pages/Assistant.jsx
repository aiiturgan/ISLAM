import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post, del } from '../api';
import { useFetch, Icon, Spinner, StatusBadge, useToast } from '../components';

const SUGGEST = ['Какие фарды у омовения по ханафитскому мазхабу?', 'Что такое ихляс?', 'Чем отличаются фард и ваджиб?', 'ما هي أركان الإسلام؟'];

export default function Assistant() {
  const st = useFetch('/chat/status'); const list = useFetch('/chat/conversations'); const toast = useToast();
  const [conv, setConv] = useState(null); const [msgs, setMsgs] = useState([]); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const end = useRef();
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);
  const open = async (id) => { setConv(id); const r = await get('/chat/conversations/' + id); setMsgs(r.messages); };
  const fresh = () => { setConv(null); setMsgs([]); };
  const remove = async (id) => { await del('/chat/conversations/' + id); if (conv === id) fresh(); list.reload(); };
  const send = async (m) => {
    const message = (m ?? text).trim(); if (!message || busy) return;
    setText(''); setMsgs((x) => [...x, { role: 'user', content: message }]); setBusy(true);
    try { const r = await post('/chat', { message, conversation_id: conv || undefined }); setConv(r.conversation_id); setMsgs((x) => [...x, { role: 'assistant', content: r.answer, sources: r.sources }]); list.reload(); }
    catch (e) { setMsgs((x) => [...x, { role: 'assistant', content: '⚠ ' + e.message, error: true }]); } finally { setBusy(false); }
  };
  const notReady = st.data && (!st.data.configured || !st.data.enabled);
  return (
    <div className="stack">
      <div><h1>AI-ассистент</h1><p className="muted">Отвечает только на основе материалов базы знаний HUDA и показывает источники. Если подтверждённого ответа нет — честно сообщает об этом. Это не фетва.</p></div>
      {notReady && <div className="notice warn"><b>Ассистент не подключён.</b> {st.data.enabled ? 'На сервере не задан ключ ANTHROPIC_API_KEY (файл server/.env, см. .env.example). Интеграция готова: после добавления ключа и перезапуска сервера ассистент заработает.' : 'Ассистент отключён администратором.'}</div>}
      {st.data && st.data.min_status !== 'verified' && st.data.min_status !== 'published' && <div className="notice small">Пока в базе нет материалов со статусом «проверено», ассистент использует и материалы «требует проверки» и обязан сообщать об этом. Администратор может ограничить источники только проверенными.</div>}
      <div className="chat">
        <div className="chat-list card" style={{ padding: 12 }}>
          <button className="btn sm primary" style={{ width: '100%', marginBottom: 10 }} onClick={fresh}><Icon name="plus" width="16" /> Новый диалог</button>
          {(list.data?.conversations || []).map((c) => <div key={c.id} className="row between" style={{ padding: '6px 4px' }}><button className="chip grow" style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', background: c.id === conv ? 'var(--primary-soft)' : undefined }} onClick={() => open(c.id)}>{c.title}</button><button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => remove(c.id)} aria-label="Удалить диалог"><Icon name="trash" width="14" /></button></div>)}
        </div>
        <div className="chat-main card" style={{ padding: 14 }}>
          <div className="msgs" aria-live="polite">
            {!msgs.length && <div className="empty"><Icon name="ai" /><h3>Задайте вопрос</h3><div className="chips" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>{SUGGEST.map((s) => <button key={s} className="chip" onClick={() => send(s)} disabled={notReady}>{s}</button>)}</div></div>}
            {msgs.map((m, i) => (
              <div key={i} className={'msg ' + m.role} dir="auto" style={m.error ? { borderColor: 'var(--danger)' } : undefined}>{m.content}
                {!!m.sources?.length && <div style={{ marginTop: 8 }}><div className="small muted">Источники:</div>{m.sources.map((s) => <Link key={s.n} to={s.link || '#'} className={'src' + (s.cited ? ' cited' : '')} title={s.label}>[S{s.n}] {s.title} <StatusBadge status={s.status} /></Link>)}</div>}</div>))}
            {busy && <div className="msg assistant"><Spinner /> Ищу в базе знаний…</div>}<div ref={end} />
          </div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); send(); }} style={{ marginTop: 8 }}>
            <input className="input grow" dir="auto" maxLength={1500} placeholder="Ваш вопрос (русский или арабский)…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Сообщение" />
            <button className="btn primary" disabled={busy || !text.trim()} aria-label="Отправить"><Icon name="send" width="20" /></button></form>
        </div>
      </div>
    </div>
  );
}
