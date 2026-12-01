import { NextResponse } from 'next/server';
import zlib from 'node:zlib';
import * as Domain from '../../../lib/domain.js';
import { exportBackup } from '../../../lib/backup.js';
import { explainDbError } from '../../../lib/db-error.js';
import { actorFromRequest } from '../../../lib/server/auth.js';
import { ensureChemistry } from '../../../lib/server/chem.js';
import { isDemo, demoDatabase } from '../../../lib/server/memory.js';
import { loadDatabase, saveDatabase, serviceClient, stampDatabase } from '../../../lib/server/persist.js';
import { xlsxToCsv } from '../../../lib/spreadsheet.js';

export const dynamic = 'force-dynamic';
// Бесплатный Netlify обрывает функцию примерно через 10 секунд. Дольше не просим.
export const maxDuration = 10;

async function writeLog(actor, body) {
  if (isDemo()) {
    const db = await demoDatabase();
    if (body.action === 'logAccess') {
      Domain.logAccess(db, { id: crypto.randomUUID(), ts: new Date().toISOString(), userEmail: actor.email, event: 'visit', detail: 'вход' });
    } else {
      Domain.searchText(db, body.query, ctx(), actor, { missingStructure: !!body.missingStructure });
    }
    return;
  }
  const client = serviceClient();
  if (body.action === 'logAccess') {
    const { error } = await client.from('access_log').insert({ user_email: actor.email, event: 'visit', detail: 'вход' });
    if (error) throw new Error(explainDbError(error));
    return;
  }
  const { error } = await client.from('search_log').insert({
    user_email: actor.email,
    query_type: 'text',
    query_text: String(body.query || '').slice(0, 500),
    smiles: '',
    mode: '',
    result_count: Number.isFinite(body.total) ? body.total : null
  });
  if (error) throw new Error(explainDbError(error));
}

async function recordDenial(email) {
  if (isDemo() || !email) return;
  try {
    await serviceClient().from('access_log').insert({
      user_email: email,
      event: 'denied',
      detail: 'нет в списке допуска'
    });
  } catch { /* журнал не должен скрывать отказ */ }
}

function ctx() {
  return {
    now: () => new Date().toISOString(),
    id: () => crypto.randomUUID()
  };
}

function strip(view) {
  if (!view || typeof view !== 'object') return view;
  const copy = { ...view };
  delete copy.molblock;
  delete copy.fingerprint;
  return copy;
}

function lean(result) {
  if (!result || typeof result !== 'object') return result;
  const copy = { ...result };
  if (Array.isArray(copy.reagents)) copy.reagents = copy.reagents.map(strip);
  if (copy.reagent) copy.reagent = strip(copy.reagent);
  return copy;
}

async function openDb() {
  if (isDemo()) return { db: await demoDatabase(), client: null };
  const client = serviceClient();
  return { db: await loadDatabase(client), client };
}

async function persist(client, before, db) {
  if (client) await saveDatabase(client, before, db);
}

function catalogPayload(db, actor, keepalive) {
  const list = db.reagents
    .filter((reagent) => reagent.active !== false)
    .map((reagent) => strip(Domain.presentReagent(db, reagent)));
  return {
    ok: true,
    demo: !!actor.demo,
    me: { email: actor.email, role: actor.role, name: actor.name || '' },
    canAdd: Domain.canEditCatalog(actor, db),
    addReagents: Domain.getSetting(db, 'add_reagents', 'admin'),
    reagents: list,
    keepalive: actor.role === 'admin' ? keepalive : null
  };
}

async function readKeepalive(client, demo) {
  if (demo || !client) return { demo: true, missing: false, lastOkAt: null, recent: [] };
  const { data, error } = await client
    .from('keepalive_log')
    .select('id, ts, source, ok')
    .order('ts', { ascending: false })
    .limit(20);
  if (error) {
    const missing = error.code === 'PGRST205' || /keepalive_log/.test(error.message || '');
    if (missing) return { demo: false, missing: true, lastOkAt: null, recent: [] };
    return { demo: false, missing: false, error: explainDbError(error), lastOkAt: null, recent: [] };
  }
  const recent = (data || []).map((row) => ({
    id: row.id,
    ts: row.ts,
    source: row.source,
    ok: row.ok !== false
  }));
  const last = recent.find((row) => row.ok);
  return { demo: false, missing: false, lastOkAt: last ? last.ts : null, recent };
}

export async function GET(request) {
  const actor = await actorFromRequest(request);
  if (!actor.ok) {
    if (actor.denied) await recordDenial(actor.email);
    return NextResponse.json({ ok: false, error: actor.error }, { status: actor.status || 401 });
  }
  try {
    if (isDemo()) await ensureChemistry();
    const { db, client } = await openDb();
    const view = new URL(request.url).searchParams.get('view') || 'catalog';
    const keepalive = actor.role === 'admin' ? await readKeepalive(client, !!actor.demo) : null;
    if (view === 'admin') {
      if (actor.role !== 'admin') return NextResponse.json({ ok: false, error: 'Это может сделать только администратор' }, { status: 403 });
      return NextResponse.json({
        ok: true,
        users: Domain.publicUsers(db),
        accessLog: db.accessLog.slice().sort((a, b) => String(b.ts).localeCompare(String(a.ts))).slice(0, 300),
        searchLog: db.searchLog.slice().sort((a, b) => String(b.ts).localeCompare(String(a.ts))).slice(0, 300),
        structureEdits: (db.structureEdits || []).slice().sort((a, b) => String(b.ts).localeCompare(String(a.ts))).slice(0, 300),
        addReagents: Domain.getSetting(db, 'add_reagents', 'admin'),
        hidden: db.reagents.filter((item) => item.active === false).map((item) => strip(Domain.presentReagent(db, item))),
        keepalive
      });
    }
    if (view === 'reagent') {
      const detail = Domain.reagentDetail(db, new URL(request.url).searchParams.get('id'));
      return NextResponse.json(detail.ok ? { ...detail, reagent: strip(detail.reagent) } : detail, { status: detail.ok ? 200 : 404 });
    }
    return NextResponse.json(catalogPayload(db, actor, keepalive));
  } catch (error) {
    return NextResponse.json({ ok: false, error: explainDbError(error) || 'Не удалось прочитать базу' }, { status: 500 });
  }
}

function backupFromBody(body) {
  if (body.gzipBase64) {
    const json = zlib.gunzipSync(Buffer.from(body.gzipBase64, 'base64')).toString('utf8');
    return JSON.parse(json);
  }
  return body.backup;
}

export async function POST(request) {
  const actor = await actorFromRequest(request);
  if (!actor.ok) {
    if (actor.denied) await recordDenial(actor.email);
    return NextResponse.json({ ok: false, error: actor.error }, { status: actor.status || 401 });
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Непонятный запрос' }, { status: 400 });
  }
  try {
    if (body.action === 'logText' || body.action === 'logAccess') {
      await writeLog(actor, body);
      return NextResponse.json({ ok: true });
    }
    await ensureChemistry();
    const { db, client } = await openDb();
    const before = client ? stampDatabase(db) : null;
    if (body.action === 'importUpload') {
      let csv = body.csv || '';
      const name = String(body.filename || '').toLowerCase();
      if (body.base64 && (name.endsWith('.xlsx') || name.endsWith('.xls'))) {
        const converted = await xlsxToCsv(Buffer.from(body.base64, 'base64'));
        if (!converted.ok) return NextResponse.json(converted, { status: 400 });
        csv = converted.csv;
      }
      const result = Domain.importCsv(db, csv, ctx(), actor);
      await persist(client, before, db);
      return NextResponse.json({ ...result, reload: true });
    }
    if (body.action === 'restoreBackup') {
      body = { ...body, backup: backupFromBody(body) };
    }
    const result = Domain.handleAction(db, body, actor, ctx());
    await persist(client, before, db);
    return NextResponse.json(lean(result), { status: result && result.ok === false ? 400 : 200 });
  } catch (error) {
    return NextResponse.json({ ok: false, error: explainDbError(error) || 'Операция не выполнена' }, { status: 500 });
  }
}
