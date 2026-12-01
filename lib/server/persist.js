import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { explainDbError } from '../db-error.js';
import { fetchStrippingNewKeyBearer, isJwt, isNewSupabaseKey } from '../supabase-keys.js';
import {
  accessFromDb, accessToDb, containerFromDb, containerToDb, editFromDb, editToDb,
  movementFromDb, movementToDb, profileFromDb, profileToDb, reagentFromDb, reagentToDb,
  searchFromDb, searchToDb
} from '../rows.js';

const PAGE = 1000;

function clientOptions(apiKey, accessToken) {
  const headers = {};
  if (accessToken && isJwt(accessToken)) headers.Authorization = 'Bearer ' + accessToken;
  else if (!isNewSupabaseKey(apiKey) && isJwt(apiKey)) headers.Authorization = 'Bearer ' + apiKey;
  return {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers,
      fetch: fetchStrippingNewKeyBearer(apiKey)
    }
  };
}

export function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Не заданы NEXT_PUBLIC_SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(url, key, clientOptions(key));
}

export function userClient(token) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error('Не заданы адрес Supabase и публичный ключ');
  return createClient(url, anon, clientOptions(anon, token));
}

async function selectAll(client, table) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from(table).select('*').range(from, from + PAGE - 1);
    if (error) throw new Error(table + ': ' + explainDbError(error));
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export async function loadDatabase(client) {
  const [reagents, containers, movements, profiles, settings, accessLog, searchLog, structureEdits] = await Promise.all([
    selectAll(client, 'reagents'),
    selectAll(client, 'containers'),
    selectAll(client, 'movements'),
    selectAll(client, 'profiles'),
    selectAll(client, 'settings'),
    selectAll(client, 'access_log'),
    selectAll(client, 'search_log'),
    selectAll(client, 'structure_edits')
  ]);
  return {
    reagents: reagents.map(reagentFromDb),
    containers: containers.map(containerFromDb),
    movements: movements.map(movementFromDb),
    users: profiles.map(profileFromDb),
    settings: settings.map((row) => ({ key: row.key, value: row.value })),
    accessLog: accessLog.map(accessFromDb),
    searchLog: searchLog.map(searchFromDb),
    structureEdits: structureEdits.map(editFromDb)
  };
}

function stampOf(rows, key) {
  return new Map(rows.map((row) => [String(row[key] || ''), JSON.stringify(row)]));
}

export function stampDatabase(db) {
  return {
    reagents: stampOf(db.reagents, 'id'),
    containers: stampOf(db.containers, 'id'),
    movements: stampOf(db.movements, 'id'),
    users: stampOf(db.users, 'email'),
    settings: stampOf(db.settings || [], 'key'),
    accessLog: stampOf(db.accessLog || [], 'id'),
    searchLog: stampOf(db.searchLog || [], 'id'),
    structureEdits: stampOf(db.structureEdits || [], 'id')
  };
}

function diff(before, rows, key) {
  const after = new Map(rows.map((row) => [String(row[key] || ''), row]));
  const upserts = [];
  for (const [id, row] of after) {
    if (before.get(id) !== JSON.stringify(row)) upserts.push(row);
  }
  const deletes = [];
  for (const id of before.keys()) {
    if (id && !after.has(id)) deletes.push(id);
  }
  return { upserts, deletes };
}

async function chunk(items, size, fn) {
  for (let i = 0; i < items.length; i += size) {
    const part = items.slice(i, i + size);
    if (!part.length) continue;
    const { error } = await fn(part);
    if (error) throw new Error(explainDbError(error));
  }
}

async function removeIds(client, table, column, ids) {
  await chunk(ids, 100, (part) => client.from(table).delete().in(column, part));
}

export async function saveDatabase(client, before, db) {
  for (const user of db.users) {
    if (!user.id) user.id = randomUUID();
  }
  for (const row of [...db.accessLog, ...db.searchLog, ...db.structureEdits, ...db.movements, ...db.containers, ...db.reagents]) {
    if (row && !row.id) row.id = randomUUID();
  }
  const reagents = diff(before.reagents, db.reagents, 'id');
  const containers = diff(before.containers, db.containers, 'id');
  const movements = diff(before.movements, db.movements, 'id');
  const users = diff(before.users, db.users, 'email');
  const settings = diff(before.settings, db.settings || [], 'key');
  const accessLog = diff(before.accessLog, db.accessLog || [], 'id');
  const searchLog = diff(before.searchLog, db.searchLog || [], 'id');
  const edits = diff(before.structureEdits, db.structureEdits || [], 'id');

  await removeIds(client, 'structure_edits', 'id', edits.deletes);
  await removeIds(client, 'search_log', 'id', searchLog.deletes);
  await removeIds(client, 'access_log', 'id', accessLog.deletes);
  await removeIds(client, 'movements', 'id', movements.deletes);
  await removeIds(client, 'containers', 'id', containers.deletes);
  await removeIds(client, 'reagents', 'id', reagents.deletes);
  await removeIds(client, 'profiles', 'email', users.deletes);

  await chunk(reagents.upserts.map(reagentToDb), 40, (part) => client.from('reagents').upsert(part));
  await chunk(containers.upserts.map(containerToDb), 200, (part) => client.from('containers').upsert(part));
  await chunk(movements.upserts.map(movementToDb), 200, (part) => client.from('movements').upsert(part));
  await chunk(users.upserts.map(profileToDb), 100, (part) => client.from('profiles').upsert(part));
  await chunk(settings.upserts, 50, (part) => client.from('settings').upsert(part));
  await chunk(accessLog.upserts.map(accessToDb), 200, (part) => client.from('access_log').upsert(part));
  await chunk(searchLog.upserts.map(searchToDb), 200, (part) => client.from('search_log').upsert(part));
  await chunk(edits.upserts.map(editToDb), 200, (part) => client.from('structure_edits').upsert(part));
}
