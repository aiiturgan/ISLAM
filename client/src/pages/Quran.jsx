import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get } from '../api';
import { useFetch, Loading, ErrorBox, Empty, Ar, StatusBadge, useToast } from '../components';
import { FavBtn } from './Courses';

export function Quran() {
  const { data, loading, error, reload } = useFetch('/quran/surahs');
  const [f, setF] = useState(''); const [hits, setHits] = useState(null); const [busy, setBusy] = useState(false);
  const list = useMemo(() => {
    if (!data) return [];
    const t = f.trim().toLowerCase(); if (!t) return data.surahs;
    return data.surahs.filter((s) => String(s.number) === t || s.name_ru?.toLowerCase().includes(t) || s.name_translit?.toLowerCase().includes(t) || s.name_ar.includes(t));
  }, [data, f]);
  const search = async (e) => { e.preventDefault(); const t = f.trim(); if (t.length < 2) return; setBusy(true); try { setHits((await get('/quran/search?q=' + encodeURIComponent(t))).results); } catch { setHits([]); } finally { setBusy(false); } };
  return (
    <div className="stack">
      <div><h1>Коран</h1><p className="muted">114 сур. Арабский текст (Uthmani, Хафс) и перевод Эльмира Кулиева — из Quran.com. Введите номер, название суры, «2:255» или слово из перевода.</p></div>
      <form className="row" onSubmit={search}><input className="input grow" placeholder="Поиск: «Ясин», «2:255», «терпение»…" value={f} onChange={(e) => { setF(e.target.value); setHits(null); }} aria-label="Поиск по Корану" /><button className="btn primary" disabled={busy}>Найти аяты</button></form>
      {hits && (hits.length ? <div className="stack"><h3>Найдено аятов: {hits.length}</h3>{hits.map((v) => (
        <Link key={v.id} to={`/quran/${v.surah_number}#${v.ayah}`} className="card hover"><div className="small muted">{v.name_ru} · {v.surah_number}:{v.ayah}</div><Ar style={{ fontSize: '1.3rem' }}>{v.text_ar}</Ar><p style={{ margin: 0 }}>{v.translation_ru}</p></Link>))}</div> : <Empty icon="search" title="Ничего не найдено">Попробуйте другое слово.</Empty>)}
      {!hits && (loading ? <Loading rows={6} /> : error ? <ErrorBox error={error} retry={reload} /> : (
        <div className="grid g3">{list.map((s) => (
          <Link key={s.number} to={`/quran/${s.number}`} className="card hover row" style={{ padding: 14 }}>
            <span className="ayah-no">{s.number}</span>
            <div className="grow"><b>{s.name_ru}</b><div className="small muted">{s.name_translit} · {s.verse_count} ая. · {s.revelation_place === 'makkah' ? 'Мекка' : 'Медина'}</div></div>
            <span className="ar" style={{ fontSize: '1.3rem', lineHeight: 1.2 }} lang="ar">{s.name_ar}</span>
          </Link>))}{!list.length && <Empty icon="search" title="Суры не найдены" />}</div>))}
    </div>
  );
}

export function SurahPage() {
  const { n } = useParams(); const num = Number(n);
  const { data, loading, error, reload } = useFetch(`/quran/surahs/${num}`);
  const bism = useFetch(num !== 1 && num !== 9 ? '/refs?ids=q.1.1' : null);
  const [size, setSize] = useState(() => Number(localStorage.getItem('huda-ar-size')) || 1.7);
  const [showTr, setShowTr] = useState(true); const toast = useToast();
  useEffect(() => { localStorage.setItem('huda-ar-size', size); }, [size]);
  useEffect(() => { if (data && location.hash) setTimeout(() => document.getElementById('a' + location.hash.slice(1))?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80); }, [data]);
  if (loading) return <Loading rows={6} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const { surah: s, verses } = data;
  const copy = async (v) => { try { await navigator.clipboard.writeText(`${v.text_ar}\n${v.translation_ru}\n— Коран ${s.number}:${v.ayah}, перевод Э. Кулиева`); toast('Скопировано'); } catch { toast('Не удалось скопировать'); } };
  return (
    <div className="stack">
      <div className="crumbs"><Link to="/quran">← Все суры</Link></div>
      <div className="card center"><span className="badge">Сура {s.number}</span><Ar style={{ textAlign: 'center', fontSize: '2.4rem' }}>{s.name_ar}</Ar><h2 style={{ margin: 0 }}>{s.name_ru}</h2>
        <div className="muted small">{s.name_translit} · {s.verse_count} аятов · {s.revelation_place === 'makkah' ? 'мекканская' : 'мединская'} · порядок ниспослания: {s.revelation_order}</div>
        <div className="small muted" style={{ marginTop: 8 }}>Тема, причины ниспослания и тафсир не заполнены: ожидают проверенных источников.</div></div>
      <div className="row between"><label className="row small">Размер арабского <input type="range" min="1.2" max="2.6" step="0.1" value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Размер арабского текста" /></label>
        <label className="row small"><input type="checkbox" checked={showTr} onChange={(e) => setShowTr(e.target.checked)} /> Показывать перевод</label></div>
      {bism.data?.verses?.[0] && <Ar style={{ textAlign: 'center', fontSize: size + 'rem' }}>{bism.data.verses[0].text_ar.replace(/\s*$/, '')}</Ar>}
      <div>{verses.map((v) => (
        <div key={v.id} className="ayah-row" id={'a' + v.ayah}>
          <div className="row between"><span className="ayah-no">{v.ayah}</span><div className="row"><button className="btn sm ghost" onClick={() => copy(v)}>Копировать</button><FavBtn type="verse" id={v.id} /></div></div>
          <Ar style={{ fontSize: size + 'rem' }}>{v.text_ar}</Ar>{showTr && <p style={{ marginTop: 6 }}>{v.translation_ru}</p>}
        </div>))}</div>
      <div className="small muted">Источник: <a href={`https://quran.com/${s.number}`} target="_blank" rel="noreferrer noopener">Quran.com ↗</a> · Перевод: Эльмир Кулиев · Статус: <StatusBadge status="review_required" /></div>
      <div className="row between">{num > 1 ? <Link className="btn" to={`/quran/${num - 1}`}>← Сура {num - 1}</Link> : <span />}{num < 114 && <Link className="btn primary" to={`/quran/${num + 1}`}>Сура {num + 1} →</Link>}</div>
    </div>
  );
}
