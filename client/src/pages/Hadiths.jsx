import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFetch, Loading, ErrorBox, Empty, HadithCard, Icon } from '../components';
import { FavBtn } from './Courses';

export default function Hadiths() {
  const [sp] = useSearchParams();
  const [topic, setTopic] = useState(''); const [q, setQ] = useState(''); const [applied, setApplied] = useState('');
  const id = sp.get('id');
  const url = `/hadiths?${id ? 'id=' + encodeURIComponent(id) : `${topic ? 'topic=' + topic + '&' : ''}${applied ? 'q=' + encodeURIComponent(applied) : ''}`}`;
  const { data, loading, error, reload } = useFetch(url);
  const [topics] = [data?.topics || []];
  return (
    <div className="stack">
      <div><h1>Хадисы</h1><p className="muted">Тематическая библиотека. Для каждого хадиса указаны передатчик-сподвижник, составитель сборника, номер, оценки учёных (кто оценил) и ссылка на проверку. Нумерация взята из hadith-API и требует сверки с печатным изданием.</p></div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }}><input className="input grow" placeholder="Поиск: «намерение», «Абу Хурайра», «mercy»…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Поиск хадисов" /><button className="btn primary"><Icon name="search" width="18" /> Найти</button></form>
      <div className="chips"><button className={'chip' + (!topic ? ' on' : '')} onClick={() => setTopic('')}>Все</button>{topics.map((t) => <button key={t.id} className={'chip' + (topic === t.id ? ' on' : '')} onClick={() => setTopic(t.id)}>{t.title} ({t.n})</button>)}</div>
      {loading ? <Loading rows={4} /> : error ? <ErrorBox error={error} retry={reload} /> : data.hadiths.length ? <div className="stack">{data.hadiths.map((h) => <HadithCard key={h.id} h={h} actions={<FavBtn type="hadith" id={h.id} />} />)}</div> : <Empty icon="hadith" title="Хадисы не найдены">Измените запрос или тему.</Empty>}
    </div>
  );
}
