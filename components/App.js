'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { explainDbError } from '../lib/db-error.js';
import { formulasEqual } from '../lib/inventory.js';
import { describeKeepalive, sourceLabel } from '../lib/keepalive.js';
import { browserSupabase, browserSupabaseError, demoMode } from '../lib/supabase-browser.js';
import { MISSING_PUBLIC_CONFIG, publicSupabaseConfig } from '../lib/supabase-keys.js';

const UNITS = [['mg', 'мг'], ['g', 'г'], ['kg', 'кг'], ['mL', 'мл'], ['L', 'л']];

function fold(value) {
  return String(value || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function formatTs(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', hour12: false });
}

function cleanSvg(svg) {
  return String(svg || '').replace(/<script[\s\S]*?<\/script>/gi, '');
}

async function callApi(token, path, payload) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const response = await fetch(path, {
    method: payload ? 'POST' : 'GET',
    headers,
    body: payload ? JSON.stringify(payload) : undefined
  });
  const data = await response.json().catch(() => ({ ok: false, error: 'Пустой ответ сервера' }));
  if (!response.ok && data.ok !== false) data.ok = false;
  if (!data.error && !response.ok) data.error = 'Ошибка ' + response.status;
  data.status = response.status;
  return data;
}

async function packBackup(backup) {
  const json = JSON.stringify(backup);
  if (typeof CompressionStream === 'undefined' || json.length < 400000) return { backup };
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { gzipBase64: btoa(binary) };
}

function download(filename, text, type) {
  const blob = new Blob([text], { type: type || 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function Check({ children, ...props }) {
  return <label className="check"><input {...props} /><span>{children}</span></label>;
}

function Structure({ svg, large, organic }) {
  const show = large ? Boolean(svg) : Boolean(svg && organic);
  if (!show) return <span className="dash" title="Нет органической структуры">—</span>;
  return <span className={large ? 'structure-large' : 'thumb'} dangerouslySetInnerHTML={{ __html: cleanSvg(svg) }} />;
}

function matches(reagent, query, missing) {
  if (missing && reagent.hasStructure) return false;
  const q = fold(query);
  if (!q) return true;
  const hay = fold([
    reagent.name, reagent.synonyms, reagent.cas, reagent.formula, reagent.smiles,
    reagent.notes, reagent.place,
    ...(reagent.containers || []).map((item) => [item.label, item.location, item.notes].join(' '))
  ].join(' '));
  const tokens = q.split(' ').filter(Boolean);
  if (tokens.every((token) => hay.includes(token))) return true;
  return Boolean(reagent.formula) && formulasEqual(reagent.formula, query.trim());
}

function authProblemFromUrl() {
  if (typeof window === 'undefined') return '';
  try {
    const hash = new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const description = hash.get('error_description') || query.get('error_description') || '';
    const code = hash.get('error') || query.get('error') || '';
    if (!description && !code) return '';
    return decodeURIComponent(String(description || code).replace(/\+/g, ' '));
  } catch (error) {
    return error.message || String(error);
  }
}

function sortReagents(list, sort) {
  const dir = sort.dir === 'desc' ? -1 : 1;
  const key = sort.key;
  return list.slice().sort((a, b) => {
    const av = String(a[key] || '');
    const bv = String(b[key] || '');
    return av.localeCompare(bv, 'ru', { numeric: true }) * dir;
  });
}

export default function App() {
  const demo = demoMode();
  const [phase, setPhase] = useState('loading');
  const [token, setToken] = useState('');
  const [me, setMe] = useState(null);
  const [reagents, setReagents] = useState([]);
  const [canAdd, setCanAdd] = useState(false);
  const [addReagents, setAddReagents] = useState('admin');
  const [keepalive, setKeepalive] = useState(null);
  const [screen, setScreen] = useState('search');
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [query, setQuery] = useState('');
  const [missing, setMissing] = useState(false);
  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });
  const [hitIds, setHitIds] = useState(null);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginNote, setLoginNote] = useState('');
  const loggedVisit = useRef(false);

  function notify(message) {
    setToast(message);
    window.clearTimeout(notify._t);
    notify._t = window.setTimeout(() => setToast(''), 4200);
  }

  async function api(payload) {
    return callApi(token, '/api/inventory', payload);
  }

  async function loadCatalog(accessToken) {
    try {
      const data = await callApi(accessToken || token, '/api/inventory');
      if (data.status === 403) {
        setPhase('denied');
        setMe({ email: data.email || loginEmail });
        return;
      }
      if (!data.ok) {
        setPhase('error');
        setLoginNote(explainDbError(data.error) || 'Не удалось открыть каталог');
        return;
      }
      setMe(data.me);
      setReagents(data.reagents || []);
      setCanAdd(!!data.canAdd);
      setAddReagents(data.addReagents || 'admin');
      setKeepalive(data.keepalive || null);
      setPhase('ready');
      if (!loggedVisit.current) {
        loggedVisit.current = true;
        callApi(accessToken || token, '/api/inventory', { action: 'logAccess' }).catch(() => {});
      }
    } catch (error) {
      setLoginNote(explainDbError(error));
      setPhase('error');
    }
  }

  useEffect(() => {
    let ignore = false;
    if (demo) {
      loadCatalog('').then(() => { if (ignore) return; });
      return () => { ignore = true; };
    }
    let supabase;
    try {
      const urlProblem = authProblemFromUrl();
      if (urlProblem) setLoginNote(urlProblem);
      supabase = browserSupabase();
    } catch (error) {
      setLoginNote(explainDbError(error));
      setPhase('setup');
      return () => { ignore = true; };
    }
    if (!supabase) {
      setLoginNote(browserSupabaseError()?.message || publicSupabaseConfig().message || MISSING_PUBLIC_CONFIG);
      setPhase('setup');
      return () => { ignore = true; };
    }
    let unsubscribe = () => {};
    supabase.auth.getSession().then((result) => {
      if (ignore) return;
      if (result?.error) {
        setLoginNote(result.error.message || 'Не удалось прочитать сессию');
        setPhase('login');
        return;
      }
      const session = result?.data?.session;
      if (!session) {
        setPhase('login');
        return;
      }
      setToken(session.access_token);
      loadCatalog(session.access_token);
    }).catch((error) => {
      if (ignore) return;
      setLoginNote(explainDbError(error));
      setPhase('login');
    });
    try {
      const sub = supabase.auth.onAuthStateChange((_event, session) => {
        try {
          if (!session) return;
          setToken(session.access_token);
          loadCatalog(session.access_token);
        } catch (error) {
          setLoginNote(explainDbError(error));
          setPhase('login');
        }
      });
      unsubscribe = () => sub?.data?.subscription?.unsubscribe?.();
    } catch (error) {
      setLoginNote(explainDbError(error));
      setPhase('login');
    }
    return () => { ignore = true; unsubscribe(); };
    // loadCatalog closes over token; the first call passes the token explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  const results = useMemo(() => {
    const pool = hitIds ? reagents.filter((item) => hitIds.has(item.id)) : reagents.filter((item) => matches(item, query, missing));
    return sortReagents(pool, sort);
  }, [reagents, query, missing, sort, hitIds]);

  function openReagent(id) {
    setSelectedId(id);
    setScreen('detail');
    setDetail(reagents.find((item) => item.id === id) || null);
    callApi(token, '/api/inventory?view=reagent&id=' + encodeURIComponent(id)).then((data) => {
      if (data.ok && data.reagent) {
        setDetail(data.reagent);
        setReagents((list) => list.map((item) => item.id === data.reagent.id ? { ...item, ...data.reagent } : item));
      }
    });
  }

  async function runSearch(event) {
    if (event) event.preventDefault();
    const found = reagents.filter((item) => matches(item, query, missing));
    callApi(token, '/api/inventory', {
      action: 'logText',
      query,
      missingStructure: missing,
      total: found.length
    }).catch(() => {});
  }

  async function searchStructure(smiles, mode) {
    setBusy(true);
    const data = await api({ action: 'searchStructure', smiles, mode, text: query });
    setBusy(false);
    if (!data.ok) {
      notify(data.error || 'Структура не разобрана');
      return;
    }
    const ids = new Set((data.reagents || []).map((item) => item.id));
    setReagents((list) => {
      const merged = new Map(list.map((item) => [item.id, item]));
      for (const item of data.reagents || []) merged.set(item.id, { ...(merged.get(item.id) || {}), ...item });
      return Array.from(merged.values());
    });
    setHitIds(ids);
    setQuery('');
    setMissing(false);
    setScreen('search');
    setSort({ key: 'name', dir: 'asc' });
    notify((data.queryFormulaPretty ? 'Формула запроса ' + data.queryFormulaPretty + '. ' : '') + 'Найдено: ' + data.total);
  }

  async function mutate(payload, success) {
    setBusy(true);
    const data = await api(payload);
    setBusy(false);
    if (!data.ok) {
      notify(data.error || 'Не получилось');
      return null;
    }
    if (success) notify(success);
    if (data.reload) await loadCatalog(token);
    if (data.reagent) {
      setDetail(data.reagent);
      setReagents((list) => {
        const exists = list.some((item) => item.id === data.reagent.id);
        const next = exists
          ? list.map((item) => item.id === data.reagent.id ? { ...item, ...data.reagent } : item)
          : [data.reagent, ...list];
        return next.filter((item) => item.active !== false);
      });
    }
    return data;
  }

  if (phase === 'loading') return <main className="app"><p>Открываем каталог…</p></main>;
  if (phase === 'setup') {
    return (
      <main className="app"><section className="panel login">
        <p className="kicker">Нужна настройка</p>
        <h1>Сайт ещё не подключён к Supabase</h1>
        <p>{loginNote || MISSING_PUBLIC_CONFIG}</p>
        <p className="hint">Переменные читаются во время сборки. После того как впишете их в Netlify, откройте Deploys и нажмите «Trigger deploy» → «Clear cache and deploy site».</p>
      </section></main>
    );
  }
  if (phase === 'login') return <Login email={loginEmail} setEmail={setLoginEmail} note={loginNote} setNote={setLoginNote} />;
  if (phase === 'denied') {
    return (
      <main className="app"><section className="panel denied">
        <p className="kicker">Доступ закрыт</p>
        <h1>Этого адреса нет в списке лаборатории</h1>
        <p>Вошли как {me?.email || 'неизвестный адрес'}. Попросите администратора добавить почту в разделе «Люди» и откройте ссылку из письма ещё раз.</p>
      </section></main>
    );
  }
  if (phase === 'error') {
    return <main className="app"><section className="panel"><h1>Не открылось</h1><p>{loginNote}</p></section></main>;
  }

  const selected = detail && detail.id === selectedId ? detail : reagents.find((item) => item.id === selectedId);

  return (
    <>
      <nav className="nav">
        <button type="button" className={screen !== 'admin' ? 'active' : ''} onClick={() => setScreen('search')}>Поиск</button>
        {me?.role === 'admin' ? <button type="button" className={screen === 'admin' ? 'active' : ''} onClick={() => setScreen('admin')}>Админ</button> : null}
      </nav>
      <main className="app">
        <header className="top">
          <h1 className="brand"><span>Лаборатория</span>Инвентарь реактивов</h1>
          <div className="who">
            {me?.role === 'admin' && keepalive && !keepalive.demo ? <KeepaliveBadge keepalive={keepalive} onOpen={() => setScreen('admin')} /> : null}
            <div>{me?.email}</div>
            <div className="role">{me?.role === 'admin' ? 'администратор' : 'пользователь'}</div>
          </div>
        </header>
        {demo ? <p className="banner">Учебный просмотр: каталог из файла лаборатории, правки живут только в памяти этого сервера.</p> : null}
        {screen === 'admin' ? (
          <Admin token={token} api={api} notify={notify} addReagents={addReagents} keepalive={keepalive} onKeepalive={setKeepalive} onChanged={() => loadCatalog(token)} busy={busy} setBusy={setBusy} />
        ) : screen === 'detail' && selected ? (
          <Detail
            reagent={selected}
            canAdd={canAdd}
            busy={busy}
            onBack={() => setScreen('search')}
            onEdit={() => setEditor({ mode: 'edit', reagent: selected })}
            onTake={(payload) => mutate({ action: 'take', ...payload }, 'Списано')}
            onAmount={(container) => mutate({ action: 'saveContainer', container }, 'Остаток записан')}
          />
        ) : (
          <Search
            query={query}
            setQuery={setQuery}
            missing={missing}
            setMissing={setMissing}
            results={results}
            sort={sort}
            setSort={setSort}
            onSearch={runSearch}
            onShowAll={() => { setQuery(''); setMissing(false); setHitIds(null); }}
            onQuery={(value) => { setHitIds(null); setQuery(value); }}
            onOpen={openReagent}
            canAdd={canAdd}
            onAdd={() => setEditor({ mode: 'add', reagent: null })}
            onStructure={searchStructure}
            busy={busy}
          />
        )}
      </main>
      {editor ? (
        <StructureDialog
          editor={editor}
          token={token}
          busy={busy}
          onClose={() => setEditor(null)}
          onSave={async (payload) => {
            const data = await mutate(payload, editor.mode === 'add' ? 'Вещество добавлено' : 'Структура сохранена');
            if (data) setEditor(null);
          }}
        />
      ) : null}
      {toast ? <div className="toast" role="status">{toast}</div> : null}
      {me ? <SignOut demo={demo} onOut={() => { setPhase('login'); setToken(''); }} /> : null}
    </>
  );
}

function SignOut({ demo, onOut }) {
  if (demo) return null;
  return (
    <div className="app" style={{ paddingTop: 0 }}>
      <button type="button" className="ghost" onClick={async () => {
        const supabase = browserSupabase();
        if (supabase) await supabase.auth.signOut();
        onOut();
      }}>Выйти</button>
    </div>
  );
}

function Login({ email, setEmail, note, setNote }) {
  const [pending, setPending] = useState(false);
  async function send(event) {
    event.preventDefault();
    const supabase = browserSupabase();
    setPending(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin }
    });
    setPending(false);
    setNote(error ? error.message : 'Письмо отправлено. Откройте его на этом телефоне и нажмите ссылку.');
  }
  async function google() {
    const supabase = browserSupabase();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin }
    });
    if (error) setNote(error.message);
  }
  return (
    <main className="app">
      <section className="panel login">
        <p className="kicker">Лаборатория</p>
        <h1>Инвентарь реактивов</h1>
        <p className="hint">Вход по почте из списка допуска. Ссылка приходит письмом, аккаунт Google тоже подходит, если его включили в Supabase.</p>
        <form onSubmit={send}>
          <label className="field" htmlFor="email">Почта</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="name@gmail.com" />
          <div className="row" style={{ marginTop: 12 }}>
            <button className="primary" type="submit" disabled={pending}>Прислать ссылку</button>
            <button className="ghost" type="button" onClick={google}>Войти через Google</button>
          </div>
        </form>
        {note ? <p>{note}</p> : null}
      </section>
    </main>
  );
}

function Search({ query, onQuery, missing, setMissing, results, sort, setSort, onSearch, onShowAll, onOpen, canAdd, onAdd, onStructure, busy }) {
  const [structureOpen, setStructureOpen] = useState(false);
  const [smiles, setSmiles] = useState('');
  const [mode, setMode] = useState('substructure');
  function toggleSort(key) {
    setSort((current) => current.key === key
      ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: 'asc' });
  }
  const columns = [
    ['name', 'Название'],
    ['formula', 'Формула'],
    ['cas', 'CAS'],
    ['totalsText', 'Остаток'],
    ['place', 'Место']
  ];
  return (
    <section className="stack">
      <form className="panel" onSubmit={onSearch}>
        <label className="field" htmlFor="q">Название, синоним, CAS или формула</label>
        <input id="q" type="search" enterKeyHint="search" value={query} onChange={(event) => onQuery(event.target.value)} placeholder="этанол или C2H6O" />
        <div className="row" style={{ marginTop: 10 }}>
          <button className="primary" type="submit">Найти</button>
          <button className="ghost" type="button" onClick={onShowAll}>Все</button>
          {canAdd ? <button className="ghost" type="button" onClick={onAdd}>Добавить вещество</button> : null}
        </div>
        <Check type="checkbox" checked={missing} onChange={(event) => setMissing(event.target.checked)}>Только без структуры</Check>
        <details open={structureOpen} onToggle={(event) => setStructureOpen(event.currentTarget.open)}>
          <summary>Поиск по структуре</summary>
          <p className="hint">Точное совпадение находит ту же молекулу, даже если SMILES записан иначе, и не различает энантиомеры. Подструктура ищет фрагмент: бензольное кольцо найдёт толуол и фенол и не найдёт циклогексан.</p>
          {structureOpen ? <JsmeBox smiles={smiles} onSmiles={setSmiles} /> : null}
          <label className="field" htmlFor="smiles">SMILES</label>
          <input id="smiles" type="text" value={smiles} onChange={(event) => setSmiles(event.target.value)} placeholder="c1ccccc1" autoComplete="off" />
          <div>
            <Check type="radio" name="mode" value="substructure" checked={mode === 'substructure'} onChange={() => setMode('substructure')}>Подструктура</Check>
            <Check type="radio" name="mode" value="exact" checked={mode === 'exact'} onChange={() => setMode('exact')}>Точное совпадение</Check>
          </div>
          <button className="primary" type="button" disabled={busy} onClick={() => onStructure(smiles, mode)}>Искать структуру</button>
        </details>
      </form>
      <p className="hint">{results.length} в списке. На телефоне таблицу можно сдвинуть вбок, название остаётся на месте.</p>
      <div className="table-wrap">
        <table className="reagents">
          <thead>
            <tr>
              <th>Структура</th>
              {columns.map(([key, label]) => (
                <th key={key}>
                  <button type="button" onClick={() => toggleSort(key)}>
                    {label}{sort.key === key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {results.map((reagent) => (
              <tr key={reagent.id} onClick={() => onOpen(reagent.id)}>
                <td><Structure svg={reagent.svg} organic={reagent.organic} /></td>
                <td className="name">{reagent.name}{reagent.synonyms ? <span className="sub">{reagent.synonyms}</span> : null}</td>
                <td>{reagent.formulaPretty || reagent.formula || '—'}</td>
                <td>{reagent.cas || '—'}</td>
                <td>{reagent.totalsText}</td>
                <td>{reagent.place || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Detail({ reagent, canAdd, busy, onBack, onEdit, onTake, onAmount }) {
  const [picked, setPicked] = useState({});
  const [note, setNote] = useState('');
  const [amounts, setAmounts] = useState({});
  function patch(id, field, value) {
    setPicked((current) => ({ ...current, [id]: { mode: 'partial', unit: 'g', ...(current[id] || {}), [field]: value, on: true } }));
  }
  return (
    <section className="stack">
      <button type="button" className="ghost" onClick={onBack}>← К списку</button>
      <article className="panel">
        <p className="kicker">{reagent.category || 'Вещество'}{reagent.catalogNo ? ' · № ' + reagent.catalogNo : ''}</p>
        <h2>{reagent.name}</h2>
        {reagent.synonyms ? <p className="hint">{reagent.synonyms}</p> : null}
        <Structure svg={reagent.svg} large organic />
        {!reagent.organic && reagent.svg ? <p className="hint">Неорганическое соединение: в таблице стоит прочерк, здесь видна схема ионов.</p> : null}
        <p>{reagent.formulaPretty || 'формула не записана'}{reagent.molarMassLabel ? ' · ' + reagent.molarMassLabel : ''}</p>
        <p>CAS {reagent.cas || '—'}{reagent.density ? ' · плотность ' + String(reagent.density).replace('.', ',') + ' г/мл' : ''}</p>
        {reagent.inchikey ? <p className="mono">{reagent.inchikey}</p> : null}
        {reagent.notes ? <p>{reagent.notes}</p> : null}
        <p className="hint">Остаток: {reagent.totalsText}. Контейнеров: {reagent.containerCount}.</p>
        {canAdd ? <button type="button" className="primary" onClick={onEdit}>Редактировать структуру</button> : null}
      </article>
      <article className="panel">
        <h2>Контейнеры</h2>
        {(reagent.containers || []).map((container) => {
          const state = picked[container.id] || { mode: 'partial', unit: container.unit || 'g', on: false };
          return (
            <div className="container-line" key={container.id}>
              <Check
                type="checkbox"
                checked={!!state.on}
                onChange={(event) => setPicked((current) => ({ ...current, [container.id]: { ...state, on: event.target.checked } }))}
              >
                {container.label || 'без этикетки'} · {container.location || 'место не указано'} · {container.amountLabel}
              </Check>
              {state.on && container.status !== 'unknown' ? (
                <div className="take-extra">
                  <Check type="radio" name={'mode-' + container.id} checked={state.mode !== 'all'} onChange={() => patch(container.id, 'mode', 'partial')}>часть</Check>
                  <Check type="radio" name={'mode-' + container.id} checked={state.mode === 'all'} onChange={() => patch(container.id, 'mode', 'all')}>весь контейнер</Check>
                  {state.mode !== 'all' ? (
                    <>
                      <input type="text" inputMode="decimal" value={state.amount || ''} onChange={(event) => patch(container.id, 'amount', event.target.value)} placeholder="сколько" />
                      <select value={state.unit || 'g'} onChange={(event) => patch(container.id, 'unit', event.target.value)}>
                        {UNITS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </>
                  ) : null}
                </div>
              ) : null}
              {container.status === 'unknown' && canAdd ? (
                <div className="take-extra">
                  <input type="text" inputMode="decimal" value={amounts[container.id]?.amount || ''} placeholder="остаток" onChange={(event) => setAmounts((current) => ({ ...current, [container.id]: { ...(current[container.id] || {}), amount: event.target.value } }))} />
                  <select value={amounts[container.id]?.unit || 'g'} onChange={(event) => setAmounts((current) => ({ ...current, [container.id]: { ...(current[container.id] || {}), unit: event.target.value } }))}>
                    {UNITS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  <button type="button" className="ghost" disabled={busy} onClick={() => onAmount({
                    id: container.id,
                    reagentId: reagent.id,
                    label: container.label,
                    room: container.room,
                    cabinet: container.cabinet,
                    shelf: container.shelf,
                    position: container.position,
                    form: container.form,
                    amount: amounts[container.id]?.amount || '',
                    unit: amounts[container.id]?.unit || 'g',
                    notes: container.notes
                  })}>Записать количество</button>
                </div>
              ) : null}
            </div>
          );
        })}
        <label className="field" htmlFor="note">Заметка к списанию</label>
        <input id="note" type="text" value={note} onChange={(event) => setNote(event.target.value)} placeholder="практикум, группа" />
        <div className="row" style={{ marginTop: 10 }}>
          <button type="button" className="primary" disabled={busy} onClick={() => {
            const items = Object.entries(picked).filter(([, value]) => value.on).map(([containerId, value]) => ({
              containerId,
              mode: value.mode || 'partial',
              amount: value.amount,
              unit: value.unit
            }));
            onTake({ reagentId: reagent.id, note, items });
          }}>Списать</button>
        </div>
      </article>
      <article className="panel">
        <h2>Движение</h2>
        {(reagent.movements || []).length ? reagent.movements.map((item) => (
          <p key={item.id}>{formatTs(item.ts)} · {item.userEmail} · {item.actionLabel} {item.amountLabel} {item.containerLabel ? '· ' + item.containerLabel : ''} {item.remainingLabel ? '· осталось ' + item.remainingLabel : ''} {item.note ? '· ' + item.note : ''}</p>
        )) : <p className="hint">Записей пока нет.</p>}
      </article>
    </section>
  );
}

function StructureDialog({ editor, token, busy, onClose, onSave }) {
  const reagent = editor.reagent;
  const [name, setName] = useState(reagent?.name || '');
  const [synonyms, setSynonyms] = useState(reagent?.synonyms || '');
  const [cas, setCas] = useState(reagent?.cas || '');
  const [density, setDensity] = useState(reagent?.density || '');
  const [notes, setNotes] = useState(reagent?.notes || '');
  const [smiles, setSmiles] = useState(reagent?.smiles || '');
  const [source, setSource] = useState('manual');
  const [pubNote, setPubNote] = useState('');
  async function lookup(kind) {
    const params = new URLSearchParams();
    if (kind === 'smiles') params.set('smiles', smiles);
    else params.set('q', cas || name);
    const data = await callApi(token, '/api/pubchem?' + params.toString());
    if (!data.ok) { setPubNote(data.error || 'Не найдено'); return; }
    if (data.smiles) setSmiles(data.smiles);
    if (editor.mode === 'add' && data.name && !name) setName(data.name);
    if (data.cas && !cas) setCas(data.cas);
    setSource('pubchem');
    setPubNote('PubChem: ' + (data.iupac || data.name || 'структура подставлена'));
  }
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <p className="kicker">{editor.mode === 'add' ? 'Новое вещество' : 'Структура'}</p>
        <h2>{editor.mode === 'add' ? 'Добавить' : 'Редактировать структуру'}</h2>
        {editor.mode === 'add' ? (
          <>
            <label className="field" htmlFor="name">Название</label>
            <input id="name" type="text" value={name} onChange={(event) => setName(event.target.value)} />
            <label className="field" htmlFor="syn">Синонимы через ;</label>
            <input id="syn" type="text" value={synonyms} onChange={(event) => setSynonyms(event.target.value)} />
            <label className="field" htmlFor="cas">CAS</label>
            <input id="cas" type="text" value={cas} onChange={(event) => setCas(event.target.value)} />
          </>
        ) : <p>{reagent.name}{reagent.cas ? ' · CAS ' + reagent.cas : ''}</p>}
        <p className="hint">Редактор открывается с текущей структурой. Можно стереть SMILES и сохранить пустым: формула, InChI, отпечаток и картинка очистятся.</p>
        <JsmeBox smiles={smiles} onSmiles={setSmiles} />
        <label className="field" htmlFor="edit-smiles">SMILES</label>
        <input id="edit-smiles" type="text" value={smiles} onChange={(event) => { setSmiles(event.target.value); setSource('manual'); }} autoComplete="off" />
        <div className="row">
          <button type="button" className="ghost" onClick={() => lookup('name')}>Найти по названию или CAS в PubChem</button>
          <button type="button" className="ghost" onClick={() => lookup('smiles')}>Название по SMILES</button>
        </div>
        {pubNote ? <p className="hint">{pubNote}</p> : null}
        {editor.mode === 'add' ? (
          <>
            <label className="field" htmlFor="density">Плотность, г/мл</label>
            <input id="density" type="text" inputMode="decimal" value={density} onChange={(event) => setDensity(event.target.value)} />
            <label className="field" htmlFor="notes">Заметка</label>
            <textarea id="notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
          </>
        ) : null}
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="primary" disabled={busy} onClick={() => {
            if (editor.mode === 'add') {
              onSave({ action: 'saveReagent', reagent: { name, synonyms, cas, density, notes, smiles, structureSource: source } });
            } else {
              onSave({ action: 'editStructure', reagentId: reagent.id, smiles, structureSource: source });
            }
          }}>Сохранить</button>
          {editor.mode === 'edit' ? <button type="button" className="danger" disabled={busy} onClick={() => onSave({ action: 'editStructure', reagentId: reagent.id, smiles: '' })}>Удалить структуру</button> : null}
          <button type="button" className="ghost" onClick={onClose}>Закрыть</button>
        </div>
      </div>
    </div>
  );
}

function loadJsme() {
  if (typeof window === 'undefined') return Promise.reject(new Error('нет окна'));
  if (window.JSApplet) return Promise.resolve();
  if (window.__jsmePromise) return window.__jsmePromise;
  window.__jsmePromise = new Promise((resolve, reject) => {
    window.jsmeOnLoad = () => resolve();
    const script = document.createElement('script');
    script.src = 'https://jsme-editor.github.io/dist/jsme/jsme.nocache.js';
    script.async = true;
    script.onerror = () => reject(new Error('Редактор не загрузился'));
    document.head.appendChild(script);
  });
  return window.__jsmePromise;
}

function JsmeBox({ smiles, onSmiles }) {
  const host = useRef(null);
  const applet = useRef(null);
  const id = useRef('jsme-' + Math.random().toString(36).slice(2, 9));
  const [failed, setFailed] = useState(false);
  const smilesRef = useRef(smiles);
  smilesRef.current = smiles;
  useEffect(() => {
    let dead = false;
    const elementId = id.current;
    loadJsme().then(() => {
      if (dead || !window.JSApplet || !document.getElementById(elementId) || applet.current) return;
      const width = Math.max(280, host.current?.clientWidth || 320);
      const next = new window.JSApplet.JSME(elementId, width + 'px', '300px', { options: 'canonize,noautoez' });
      applet.current = next;
      const initial = smilesRef.current;
      if (initial) next.readGenericMolecularInput(initial);
      next.setCallBack('AfterStructureModified', () => {
        try { onSmiles(next.smiles() || ''); } catch { /* редактор ещё не готов */ }
      });
    }).catch(() => { if (!dead) setFailed(true); });
    const timer = window.setTimeout(() => { if (!applet.current) setFailed(true); }, 8000);
    return () => {
      dead = true;
      applet.current = null;
      window.clearTimeout(timer);
    };
    // Редактор создаётся один раз; новые SMILES приходят отдельным эффектом.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!applet.current || !smiles) return;
    try {
      if ((applet.current.smiles() || '') !== smiles) applet.current.readGenericMolecularInput(smiles);
    } catch { /* некорректный SMILES остаётся в поле */ }
  }, [smiles]);
  return (
    <>
      <div id={id.current} ref={host} className="jsme" />
      {failed ? <p className="hint">Редактор не загрузился. Вставьте SMILES в поле ниже. Бензол: c1ccccc1</p> : null}
    </>
  );
}

function KeepaliveBadge({ keepalive, onOpen }) {
  const status = describeKeepalive(keepalive.lastOkAt);
  const text = keepalive.missing
    ? 'пинг не настроен'
    : (status.level === 'red' ? 'база может уснуть' : 'база ' + status.ago);
  return (
    <button type="button" className={'ping ' + (keepalive.missing ? 'red' : status.level)} onClick={onOpen}>
      <i />
      {text}
    </button>
  );
}

function KeepalivePanel({ keepalive }) {
  if (!keepalive) return null;
  if (keepalive.demo) {
    return (
      <article className="panel">
        <p className="kicker">Пробуждение базы</p>
        <p className="hint">В учебном просмотре пинг не отправляется. На боевом сайте его делает GitHub каждые два дня.</p>
      </article>
    );
  }
  const status = describeKeepalive(keepalive.lastOkAt);
  const level = keepalive.missing ? 'red' : status.level;
  return (
    <article className={'panel ping-panel ' + level}>
      <p className="kicker">Пробуждение базы</p>
      <p className={'ping ' + level}><i />{keepalive.missing ? 'Таблица пингов ещё не создана' : (status.level === 'green' ? 'База на связи' : (status.level === 'yellow' ? 'Пинг задерживается' : 'База может уснуть'))}</p>
      {keepalive.missing ? (
        <p>В Supabase ещё не выполнен файл <span className="mono">supabase/migrations/0002_keepalive.sql</span>.</p>
      ) : (
        <>
          <p>Последний успешный пинг: {keepalive.lastOkAt ? formatTs(keepalive.lastOkAt) + ' (' + status.ago + ')' : 'ещё не было'}.</p>
          <p className="hint">Ожидается {status.interval}. Зелёный — новее 3,5 суток, жёлтый — до 6 суток, дальше красный.</p>
        </>
      )}
      {keepalive.error ? <p>{keepalive.error}</p> : null}
      {level === 'red' ? (
        <p>Если индикатор красный, откройте на GitHub вкладку Actions и проверьте действие «Не давать Supabase уснуть». Если проект в Supabase уже остановлен, нажмите там Restore и запустите действие ещё раз.</p>
      ) : null}
      {(keepalive.recent || []).length ? (
        <div className="table-wrap">
          <table className="reagents">
            <thead><tr><th>Когда</th><th>Откуда</th><th>Результат</th></tr></thead>
            <tbody>
              {keepalive.recent.map((row) => (
                <tr key={row.id}>
                  <td>{formatTs(row.ts)}</td>
                  <td>{sourceLabel(row.source)}</td>
                  <td>{row.ok ? 'ок' : 'ошибка'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  );
}

function Admin({ token, api, notify, onChanged, busy, setBusy, addReagents, keepalive, onKeepalive }) {
  const [data, setData] = useState(null);
  const [email, setEmail] = useState('');
  const [personName, setPersonName] = useState('');
  const [role, setRole] = useState('user');
  const [active, setActive] = useState(true);
  const [confirmation, setConfirmation] = useState('');
  const [includeLogs, setIncludeLogs] = useState(true);
  const [section, setSection] = useState('backup');

  async function reload() {
    const payload = await callApi(token, '/api/inventory?view=admin');
    setData(payload);
    if (payload && payload.keepalive) onKeepalive(payload.keepalive);
  }
  useEffect(() => { reload(); }, []);

  return (
    <section className="stack">
      <KeepalivePanel keepalive={data?.keepalive || keepalive} />
      <div className="panel">
        <div className="row">
          <button type="button" className={section === 'backup' ? 'primary' : 'ghost'} onClick={() => setSection('backup')}>Копия базы</button>
          <button type="button" className={section === 'people' ? 'primary' : 'ghost'} onClick={() => setSection('people')}>Люди</button>
          <button type="button" className={section === 'logs' ? 'primary' : 'ghost'} onClick={() => setSection('logs')}>Журналы</button>
        </div>
      </div>
      {section === 'backup' ? (
        <Backup data={data} includeLogs={includeLogs} setIncludeLogs={setIncludeLogs} confirmation={confirmation} setConfirmation={setConfirmation} busy={busy} setBusy={setBusy} api={api} notify={notify} onChanged={async () => { await onChanged(); await reload(); }} addReagents={data?.addReagents || addReagents} reload={reload} />
      ) : null}
      {section === 'people' ? (
        <People data={data} email={email} setEmail={setEmail} personName={personName} setPersonName={setPersonName} role={role} setRole={setRole} active={active} setActive={setActive} busy={busy} api={api} notify={notify} reload={reload} />
      ) : null}
      {section === 'logs' ? <Logs data={data} /> : null}
    </section>
  );
}

function Backup({ includeLogs, setIncludeLogs, confirmation, setConfirmation, busy, setBusy, api, notify, onChanged, addReagents, reload }) {
  async function downloadBackup() {
    setBusy(true);
    const data = await api({ action: 'exportBackup', includeLogs });
    setBusy(false);
    if (!data.ok) { notify(data.error); return; }
    download('inventar-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(data.backup));
  }
  async function restoreFile(file) {
    const text = await file.text();
    let backup;
    try { backup = JSON.parse(text); } catch { notify('Это не JSON-копия'); return; }
    setBusy(true);
    const packed = await packBackup(backup);
    const data = await api({ action: 'restoreBackup', ...packed });
    setBusy(false);
    if (!data.ok) { notify(data.error); return; }
    notify('Копия восстановлена');
    await onChanged();
  }
  async function importFile(file) {
    setBusy(true);
    const name = file.name.toLowerCase();
    let payload;
    if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      payload = { action: 'importUpload', filename: file.name, base64 };
    } else {
      payload = { action: 'importUpload', filename: file.name, csv: await file.text() };
    }
    const data = await api(payload);
    setBusy(false);
    if (!data.ok && data.errors) notify(data.error || 'Импорт с ошибками');
    else if (!data.ok) notify(data.error || 'Импорт не прошёл');
    else notify('Импорт: новых веществ ' + (data.createdReagents || 0) + ', новых банок ' + (data.createdContainers || 0));
    await onChanged();
  }
  async function wipe() {
    setBusy(true);
    const data = await api({ action: 'wipe', confirmation });
    setBusy(false);
    if (!data.ok) { notify(data.error); return; }
    setConfirmation('');
    notify('База стёрта. Ваш доступ администратора сохранён.');
    await onChanged();
  }
  async function setMode(value) {
    const data = await api({ action: 'setSetting', key: 'add_reagents', value });
    if (!data.ok) notify(data.error);
    else { notify(value === 'all' ? 'Добавлять и править могут все допущенные' : 'Добавлять и править может только администратор'); await reload(); }
  }
  async function csv() {
    const data = await api({ action: 'exportCsv' });
    if (data.ok) download('reagenty.csv', data.csv, 'text/csv');
  }
  async function template() {
    const data = await api({ action: 'templateCsv' });
    if (data.ok) download(data.filename || 'shablon.csv', data.csv, 'text/csv');
  }
  return (
    <>
      <article className="panel" id="backup-panel">
        <p className="kicker">Резервная копия</p>
        <h2>Скачать, стереть, восстановить</h2>
        <p className="hint">Файл содержит вещества, контейнеры, движение, людей и настройку. Журналы можно не класть в копию.</p>
        <Check type="checkbox" checked={includeLogs} onChange={(event) => setIncludeLogs(event.target.checked)}>Включить журналы входов, поиска и правок структуры</Check>
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={downloadBackup}>Скачать копию</button>
          <button type="button" className="ghost" disabled={busy} onClick={csv}>Скачать CSV каталога</button>
          <button type="button" className="ghost" disabled={busy} onClick={template}>Шаблон CSV</button>
        </div>
      </article>
      <article className="panel danger-zone">
        <h2>Стереть базу</h2>
        <p>Удалятся вещества, банки, движение и журналы. Останется только ваш вход администратора. Чтобы подтвердить, введите <b>УДАЛИТЬ</b>.</p>
        <label className="field" htmlFor="wipe">Подтверждение</label>
        <input id="wipe" type="text" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="УДАЛИТЬ" autoComplete="off" />
        <button type="button" className="danger" disabled={busy || confirmation !== 'УДАЛИТЬ'} onClick={wipe}>Стереть всё, кроме моего доступа</button>
      </article>
      <article className="panel">
        <h2>Восстановить из копии</h2>
        <p className="hint">JSON, который скачали кнопкой выше. Текущий каталог будет заменён. Ваш адрес останется администратором, даже если в файле его нет.</p>
        <input type="file" accept="application/json,.json" onChange={(event) => { const file = event.target.files?.[0]; if (file) restoreFile(file); event.target.value = ''; }} />
        <h2>Импорт таблицы</h2>
        <p className="hint">CSV или Excel по шаблону: одна строка на банку. Повторный импорт обновляет ту же этикетку и не затирает уже вписанный остаток пустой ячейкой.</p>
        <input type="file" accept=".csv,.xlsx,.xls,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) importFile(file); event.target.value = ''; }} />
      </article>
      <article className="panel">
        <h2>Кто может добавлять вещества и править структуры</h2>
        <Check type="radio" name="add" checked={(addReagents || 'admin') !== 'all'} onChange={() => setMode('admin')}>Только администратор</Check>
        <Check type="radio" name="add" checked={addReagents === 'all'} onChange={() => setMode('all')}>Все, кто есть в списке</Check>
      </article>
    </>
  );
}

function People({ data, email, setEmail, personName, setPersonName, role, setRole, active, setActive, busy, api, notify, reload }) {
  async function save(event) {
    event.preventDefault();
    const result = await api({ action: 'saveUser', user: { email, name: personName, role, active } });
    if (!result.ok) notify(result.error);
    else { notify('Список обновлён'); setEmail(''); setPersonName(''); await reload(); }
  }
  return (
    <article className="panel">
      <h2>Кто может войти</h2>
      <form onSubmit={save}>
        <label className="field" htmlFor="person-email">Почта</label>
        <input id="person-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <label className="field" htmlFor="person-name">Имя</label>
        <input id="person-name" type="text" value={personName} onChange={(event) => setPersonName(event.target.value)} />
        <label className="field" htmlFor="person-role">Роль</label>
        <select id="person-role" value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="user">пользователь</option>
          <option value="admin">администратор</option>
        </select>
        <Check type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)}>Доступ открыт</Check>
        <button className="primary" type="submit" disabled={busy}>Сохранить человека</button>
      </form>
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="reagents">
          <thead><tr><th>Почта</th><th>Имя</th><th>Роль</th><th>Доступ</th></tr></thead>
          <tbody>
            {(data?.users || []).map((user) => (
              <tr key={user.email} onClick={() => { setEmail(user.email); setPersonName(user.name || ''); setRole(user.role); setActive(user.active !== false); }}>
                <td className="name">{user.email}</td>
                <td>{user.name}</td>
                <td>{user.role === 'admin' ? 'администратор' : 'пользователь'}</td>
                <td>{user.active === false ? 'закрыт' : 'открыт'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function Logs({ data }) {
  return (
    <>
      <LogTable title="Входы" rows={data?.accessLog} columns={['ts', 'userEmail', 'event', 'detail']} labels={['Когда', 'Кто', 'Событие', 'Подробность']} />
      <LogTable title="Поиск" rows={data?.searchLog} columns={['ts', 'userEmail', 'queryType', 'queryText', 'resultCount']} labels={['Когда', 'Кто', 'Тип', 'Запрос', 'Сколько']} />
      <LogTable title="Правки структуры" rows={data?.structureEdits} columns={['ts', 'userEmail', 'reagentName', 'oldSmiles', 'newSmiles']} labels={['Когда', 'Кто', 'Вещество', 'Было', 'Стало']} />
    </>
  );
}

function LogTable({ title, rows, columns, labels }) {
  return (
    <article className="panel">
      <h2>{title}</h2>
      <div className="table-wrap">
        <table className="reagents">
          <thead><tr>{labels.map((label) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>
            {(rows || []).map((row) => (
              <tr key={row.id}>
                {columns.map((key) => <td key={key}>{key === 'ts' ? formatTs(row[key]) : (row[key] || '—')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
