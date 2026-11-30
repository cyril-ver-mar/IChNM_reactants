import test from 'node:test';
import assert from 'node:assert/strict';
import * as Domain from '../lib/domain.js';
import { exportBackup, restoreBackup, wipeDb, WIPE_CONFIRMATION } from '../lib/backup.js';
import { ctx, withChemistry } from './helpers.js';

function lab() {
  const db = Domain.createDb();
  const c = ctx();
  const admin = { email: 'cyril@lab.example', role: 'admin', ok: true, name: 'Кирилл' };
  Domain.ensureAdmin(db, admin.email, c);
  Domain.loadSample(db, admin.email, c);
  Domain.handleAction(db, { action: 'setSetting', key: 'add_reagents', value: 'all' }, admin, c);
  Domain.searchText(db, 'этанол', c, admin);
  const ethanol = db.reagents.find((item) => item.name === 'Этанол');
  Domain.editStructure(db, { reagentId: ethanol.id, smiles: 'OCC' }, c, admin);
  return { db, c, admin, ethanol };
}

function signature(db) {
  return {
    reagents: db.reagents.map((item) => ({
      id: item.id,
      name: item.name,
      smiles: item.smiles,
      formula: item.formula,
      exactKey: item.exactKey,
      fingerprint: item.fingerprint,
      inchi: item.inchi,
      inchikey: item.inchikey,
      molarMass: item.molarMass,
      svg: item.svg ? 'svg' : '',
      cas: item.cas
    })).sort((a, b) => String(a.id).localeCompare(String(b.id))),
    containers: db.containers.map((item) => ({
      id: item.id,
      reagentId: item.reagentId,
      label: item.label,
      amount: item.amount,
      unit: item.unit,
      status: item.status,
      shelf: item.shelf
    })).sort((a, b) => String(a.id).localeCompare(String(b.id))),
    movements: db.movements.length,
    searches: db.searchLog.length,
    edits: db.structureEdits.map((item) => item.oldSmiles + '->' + item.newSmiles),
    setting: Domain.getSetting(db, 'add_reagents', 'admin')
  };
}

test('backup, wipe and restore round trip', async () => {
  await withChemistry();
  const { db, admin } = lab();
  const before = signature(db);
  const backup = exportBackup(db, { includeLogs: true });
  assert.equal(backup.format, 'ichnm-inventory-backup');
  assert.equal(backup.version, 1);
  assert.equal(backup.tables.reagents.length, before.reagents.length);
  assert.ok(backup.tables.structureEdits.length >= 1);
  assert.ok(backup.tables.searchLog.length >= 1);

  const refused = wipeDb(db, admin, 'удалить');
  assert.equal(refused.ok, false);
  assert.equal(db.reagents.length, before.reagents.length);

  const wiped = wipeDb(db, admin, WIPE_CONFIRMATION);
  assert.equal(wiped.ok, true, wiped.error);
  assert.equal(db.reagents.length, 0);
  assert.equal(db.containers.length, 0);
  assert.equal(db.movements.length, 0);
  assert.equal(db.searchLog.length, 0);
  assert.equal(db.structureEdits.length, 0);
  assert.equal(db.users.length, 1);
  assert.equal(db.users[0].email, admin.email);
  assert.equal(db.users[0].role, 'admin');
  assert.equal(db.users[0].active, true);
  assert.equal(Domain.getSetting(db, 'add_reagents', ''), 'admin');

  const restored = restoreBackup(db, backup, admin);
  assert.equal(restored.ok, true, restored.error);
  assert.deepEqual(signature(db), before);
  assert.equal(db.users.find((user) => user.email === admin.email).role, 'admin');
});

test('wipe keeps access even if the backup has no admin, and a stranger file is refused', async () => {
  await withChemistry();
  const { db, admin } = lab();
  const backup = exportBackup(db, { includeLogs: false });
  backup.tables.users = [{ email: 'other@lab.example', role: 'user', name: 'Другой', active: true }];
  wipeDb(db, admin, WIPE_CONFIRMATION);
  const restored = restoreBackup(db, backup, admin);
  assert.equal(restored.ok, true);
  const me = db.users.find((user) => user.email === admin.email);
  assert.equal(me.role, 'admin');
  assert.equal(me.active, true);
  assert.equal(db.searchLog.length, 0);
  const bad = restoreBackup(db, { format: 'something-else', tables: {} }, admin);
  assert.equal(bad.ok, false);
  assert.equal(db.reagents.length, backup.tables.reagents.length);
});

test('admin action refuses a regular user', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const backup = Domain.handleAction(db, { action: 'exportBackup' }, admin, c);
  assert.equal(backup.ok, true);
  const user = { email: 'student@lab.example', role: 'user', ok: true };
  Domain.saveUser(db, { email: user.email, role: 'user', active: true }, c, admin);
  const denied = Domain.handleAction(db, { action: 'wipe', confirmation: WIPE_CONFIRMATION }, user, c);
  assert.equal(denied.ok, false);
  assert.ok(db.reagents.length > 0);
});
