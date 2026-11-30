/**
 * Полная копия базы, очистка и восстановление.
 * Тот же код гоняют тесты, кнопки в приложении и команды npm run backup / restore / wipe.
 */

export const BACKUP_FORMAT = 'ichnm-inventory-backup';
export const BACKUP_VERSION = 1;
export const WIPE_CONFIRMATION = 'УДАЛИТЬ';

function clone(value) {
  return JSON.parse(JSON.stringify(value == null ? null : value));
}

function emailOf(actor) {
  return String(actor && actor.email || '').trim().toLowerCase();
}

export function exportBackup(db, options) {
  const includeLogs = !options || options.includeLogs !== false;
  const tables = {
    reagents: clone(db.reagents || []),
    containers: clone(db.containers || []),
    movements: clone(db.movements || []),
    users: clone(db.users || []),
    settings: clone(db.settings || [])
  };
  if (includeLogs) {
    tables.accessLog = clone(db.accessLog || []);
    tables.searchLog = clone(db.searchLog || []);
    tables.structureEdits = clone(db.structureEdits || []);
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    includeLogs,
    tables
  };
}

export function wipeDb(db, actor, confirmation) {
  if (confirmation !== WIPE_CONFIRMATION) {
    return { ok: false, error: 'Чтобы стереть базу, введите слово УДАЛИТЬ' };
  }
  const email = emailOf(actor);
  if (!email) return { ok: false, error: 'Не удалось определить администратора' };
  const existing = (db.users || []).find((user) => String(user.email || '').toLowerCase() === email);
  db.reagents = [];
  db.containers = [];
  db.movements = [];
  db.accessLog = [];
  db.searchLog = [];
  db.structureEdits = [];
  db.users = [{
    id: existing && existing.id || '',
    authUserId: existing && existing.authUserId || '',
    email,
    role: 'admin',
    name: existing && existing.name || actor.name || '',
    active: true,
    addedAt: existing && existing.addedAt || new Date().toISOString(),
    addedBy: existing && existing.addedBy || 'wipe'
  }];
  db.settings = [{ key: 'add_reagents', value: 'admin' }];
  return { ok: true, kept: email };
}

export function restoreBackup(db, payload, actor) {
  if (!payload || payload.format !== BACKUP_FORMAT || Number(payload.version) !== BACKUP_VERSION) {
    return { ok: false, error: 'Это не файл резервной копии инвентаря (ожидается JSON с format ichnm-inventory-backup)' };
  }
  const tables = payload.tables || {};
  if (!Array.isArray(tables.reagents) || !Array.isArray(tables.containers)) {
    return { ok: false, error: 'В копии нет таблиц реактивов и контейнеров' };
  }
  db.reagents = clone(tables.reagents);
  db.containers = clone(tables.containers);
  db.movements = clone(tables.movements || []);
  db.users = clone(tables.users || []);
  db.settings = clone(tables.settings && tables.settings.length ? tables.settings : [{ key: 'add_reagents', value: 'admin' }]);
  db.accessLog = clone(tables.accessLog || []);
  db.searchLog = clone(tables.searchLog || []);
  db.structureEdits = clone(tables.structureEdits || []);
  const email = emailOf(actor);
  if (email) {
    const me = db.users.find((user) => String(user.email || '').toLowerCase() === email);
    if (!me) {
      db.users.push({
        id: actor.id || '',
        authUserId: actor.authUserId || '',
        email,
        role: 'admin',
        name: actor.name || '',
        active: true,
        addedAt: new Date().toISOString(),
        addedBy: 'restore'
      });
    } else {
      me.email = email;
      me.role = 'admin';
      me.active = true;
      if (!me.authUserId && actor.authUserId) me.authUserId = actor.authUserId;
      if (!me.id && actor.id) me.id = actor.id;
    }
  }
  return {
    ok: true,
    reagents: db.reagents.length,
    containers: db.containers.length,
    movements: db.movements.length
  };
}
