import test from 'node:test';
import assert from 'node:assert/strict';
import * as Domain from '../lib/domain.js';
import { ctx, withChemistry } from './helpers.js';

function lab() {
  const db = Domain.createDb();
  const c = ctx();
  Domain.ensureAdmin(db, 'Cyril@Lab.Example', c);
  Domain.loadSample(db, 'cyril@lab.example', c);
  return { db, c, admin: { email: 'cyril@lab.example', role: 'admin', ok: true } };
}

function namesOf(result) {
  return result.reagents.map((reagent) => reagent.name).sort();
}

test('allowlist is case-insensitive and blocks strangers', async () => {
  await withChemistry();
  const { db, c } = lab();
  const ok = Domain.decideAccess('CYRIL@lab.example', db.users);
  assert.equal(ok.ok, true);
  assert.equal(ok.role, 'admin');
  assert.equal(ok.email, 'cyril@lab.example');
  assert.equal(Domain.decideAccess('', db.users).reason, 'no_email');
  assert.equal(Domain.decideAccess('guest@gmail.com', db.users).reason, 'not_allowed');
  Domain.saveUser(db, { email: 'student@lab.example', role: 'user', name: 'Студент', active: false }, c, { email: 'cyril@lab.example' });
  assert.equal(Domain.decideAccess('student@lab.example', db.users).reason, 'inactive');
});

test('text search finds synonym, room, CAS and alternate formula', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const bySyn = Domain.searchText(db, 'этиловый спирт', c, admin);
  assert.equal(bySyn.reagents.length, 1);
  assert.equal(bySyn.reagents[0].name, 'Этанол');
  assert.match(bySyn.reagents[0].totalsText, /л/);
  assert.ok(bySyn.reagents[0].containers.length >= 2);

  const byRoom = Domain.searchText(db, 'этанол 204', c, admin);
  assert.equal(byRoom.reagents[0].name, 'Этанол');

  const byCas = Domain.searchText(db, '108-88-3', c, admin);
  assert.equal(byCas.reagents[0].name, 'Толуол');

  const byFormula = Domain.searchText(db, 'C2H5OH', c, admin);
  assert.equal(byFormula.reagents.length, 1);
  assert.equal(byFormula.reagents[0].name, 'Этанол');
  assert.equal(db.searchLog.length, 4);
});

test('structure search: exact ethanol and benzene substructure', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const exact = Domain.searchStructure(db, { smiles: 'OCC', mode: 'exact' }, c, admin);
  assert.equal(exact.ok, true, exact.error);
  assert.deepEqual(namesOf(exact), ['Этанол']);

  const sub = Domain.searchStructure(db, { smiles: 'c1ccccc1', mode: 'substructure' }, c, admin);
  assert.deepEqual(namesOf(sub), ['Бензойная кислота', 'Нафталин', 'Толуол', 'Фенол']);

  const none = Domain.searchStructure(db, { smiles: 'c1ccccc1', mode: 'exact', text: 'ацетон' }, c, admin);
  assert.equal(none.reagents.length, 0);
  assert.equal(db.reagents.find((item) => item.name === 'Хлорид натрия').organic, undefined);
  const salt = exact.reagents[0];
  assert.equal(salt.organic, true);
  const nacl = Domain.searchText(db, 'хлорид натрия', c, admin).reagents[0];
  assert.equal(nacl.organic, false);
  assert.ok(nacl.svg.includes('<svg'));
});

test('take is atomic across containers and mass uses density', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const ethanol = db.reagents.find((r) => r.cas === '64-17-5');
  const bottles = db.containers.filter((item) => item.reagentId === ethanol.id);
  const small = bottles.find((item) => item.unit === 'mL');
  const big = bottles.find((item) => item.unit === 'L');
  const beforeSmall = small.amount;
  const beforeBig = big.amount;
  const failed = Domain.take(db, {
    reagentId: ethanol.id,
    note: 'практикум',
    items: [
      { containerId: small.id, mode: 'partial', amount: 50, unit: 'mL' },
      { containerId: big.id, mode: 'partial', amount: 9, unit: 'L' }
    ]
  }, c, admin);
  assert.equal(failed.ok, false);
  assert.equal(small.amount, beforeSmall);
  assert.equal(big.amount, beforeBig);

  const ok = Domain.take(db, {
    reagentId: ethanol.id,
    note: 'группа 3',
    items: [
      { containerId: small.id, mode: 'partial', amount: 50, unit: 'мл' },
      { containerId: big.id, mode: 'all' }
    ]
  }, c, admin);
  assert.equal(ok.ok, true, ok.error);
  assert.equal(small.amount, 700);
  assert.equal(big.amount, 0);
  assert.equal(big.status, 'removed');

  const bottle = db.containers.find((item) => item.reagentId === ethanol.id && item.unit === 'mL');
  const taken = Domain.take(db, {
    reagentId: ethanol.id,
    items: [{ containerId: bottle.id, mode: 'partial', amount: '78,9', unit: 'г' }]
  }, c, admin);
  assert.equal(taken.ok, true, taken.error);
  assert.equal(Math.round(bottle.amount), 600);
});

test('import merges by CAS and keeps formula-looking notes as text', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const csv = [
    'название;cas;smiles;этикетка;комната;шкаф;полка;количество;единица;форма',
    'Этанол;64-17-5;CCO;Э-12;204;А;2;700;мл;жидкость',
    'Глицерин;56-81-5;OCC(O)CO;Г-1;204;Б;2;100;г;твёрдое',
    'Этанол;64-17-5;CCO;Э-новая;205;А;1;10;мл;жидкость'
  ].join('\n');
  const result = Domain.importCsv(db, csv, c, admin);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.createdReagents, 1);
  assert.equal(db.reagents.filter((item) => item.cas === '64-17-5').length, 1);
  assert.equal(db.containers.find((item) => item.label === 'Э-12').amount, 700);
  assert.equal(db.reagents.find((item) => item.name === 'Глицерин').formula, 'C3H8O3');
  const exported = Domain.exportCsv(db);
  assert.match(exported.csv, /Глицерин/);
  assert.match(exported.csv, /^\uFEFF/);

  const quoted = Domain.importCsv(
    Domain.createDb(),
    'name,synonyms,cas,container_label,amount,unit,reagent_notes\n' +
      '"Иод","настойка, спиртовая",7553-56-2,И-1,10,g,"=опасно"\n',
    c,
    admin
  );
  assert.equal(quoted.ok, true, JSON.stringify(quoted.errors));
});

test('cannot remove the last administrator', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const denied = Domain.saveUser(db, { email: admin.email, role: 'user', name: '', active: true }, c, admin);
  assert.equal(denied.ok, false);
  Domain.saveUser(db, { email: 'second@lab.example', role: 'admin', name: 'Второй', active: true }, c, admin);
  const still = Domain.saveUser(db, { email: admin.email, role: 'user', active: true }, c, admin);
  assert.equal(still.ok, false);
});

test('shelf list becomes separate containers without amounts', async () => {
  await withChemistry();
  const db = Domain.createDb();
  const c = ctx();
  const admin = { email: 'a@lab.example', role: 'admin', ok: true };
  Domain.ensureAdmin(db, admin.email, c);
  const proper = '№,Категория,Название,Синонимы,Местонахождение,Файл-источник,Примечание\n' +
    '8,Растворители,ТГФ,THF,"Полка 1, №34; Полка 2, №27; Полка 3, коробка 7",оба файла,\n';
  const result = Domain.importCsv(db, proper, c, admin);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.createdContainers, 3);
  const bottles = db.containers.filter((item) => item.reagentId === db.reagents[0].id);
  assert.equal(bottles[0].shelf, 'Полка 1');
  assert.equal(bottles[0].position, '№34');
  assert.equal(bottles[0].status, 'unknown');
  assert.equal(bottles[2].position, 'коробка 7');
  const denied = Domain.take(db, {
    reagentId: db.reagents[0].id,
    items: [{ containerId: bottles[0].id, mode: 'partial', amount: 1, unit: 'mL' }]
  }, c, admin);
  assert.equal(denied.ok, false);
});

test('catalog editors follow add_reagents, including structure edits', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const user = { email: 'student@lab.example', role: 'user', ok: true };
  Domain.saveUser(db, { email: user.email, role: 'user', name: 'Студент', active: true }, c, admin);
  const denied = Domain.handleAction(db, { action: 'saveReagent', reagent: { name: 'Новое' } }, user, c);
  assert.equal(denied.ok, false);
  const deniedStructure = Domain.handleAction(db, {
    action: 'editStructure',
    reagentId: db.reagents[0].id,
    smiles: 'CCO'
  }, user, c);
  assert.equal(deniedStructure.ok, false);
  const setting = Domain.handleAction(db, { action: 'setSetting', key: 'add_reagents', value: 'all' }, admin, c);
  assert.equal(setting.ok, true, setting.error);
  const allowed = Domain.handleAction(db, { action: 'saveReagent', reagent: { name: 'Новое', smiles: 'CCO' } }, user, c);
  assert.equal(allowed.ok, true, allowed.error);
  assert.equal(allowed.reagent.formula, 'C2H6O');
  assert.ok(allowed.reagent.exactKey);
});

test('structure edit recalculates derived fields, logs the change, and can clear them', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const phenol = db.reagents.find((item) => item.name === 'Фенол');
  const old = phenol.smiles;
  const edited = Domain.editStructure(db, { reagentId: phenol.id, smiles: 'Oc1ccccc1' }, c, admin);
  assert.equal(edited.ok, true, edited.error);
  assert.equal(phenol.formula, 'C6H6O');
  assert.ok(phenol.exactKey);
  assert.ok(phenol.fingerprint);
  assert.ok(phenol.svg.includes('<svg'));
  assert.ok(phenol.inchikey);
  assert.equal(typeof phenol.molarMass, 'number');
  const log = db.structureEdits.at(-1);
  assert.equal(log.userEmail, admin.email);
  assert.equal(log.oldSmiles, old);
  assert.equal(log.newSmiles, phenol.smiles);
  const cleared = Domain.editStructure(db, { reagentId: phenol.id, smiles: '' }, c, admin);
  assert.equal(cleared.ok, true, cleared.error);
  assert.equal(phenol.smiles, '');
  assert.equal(phenol.formula, '');
  assert.equal(phenol.exactKey, '');
  assert.equal(phenol.fingerprint, '');
  assert.equal(phenol.svg, '');
  assert.equal(phenol.inchi, '');
  assert.equal(phenol.inchikey, '');
  assert.equal(phenol.molarMass, '');
  assert.equal(phenol.molblock, '');
  assert.equal(db.structureEdits.at(-1).newSmiles, '');
  const hidden = Domain.searchText(db, 'фенол', c, admin);
  assert.equal(hidden.reagents[0].organic, false);
  const adminOnly = Domain.handleAction(db, { action: 'listStructureEdits' }, { email: 'student@lab.example', role: 'user', ok: true }, c);
  assert.equal(adminOnly.ok, false);
  const rows = Domain.handleAction(db, { action: 'listStructureEdits' }, admin, c);
  assert.equal(rows.ok, true);
  assert.ok(rows.rows.length >= 2);
});

test('solid without density cannot be taken by volume', async () => {
  await withChemistry();
  const { db, c, admin } = lab();
  const salt = db.reagents.find((item) => item.name === 'Хлорид натрия');
  const jar = db.containers.find((item) => item.reagentId === salt.id);
  const denied = Domain.take(db, {
    reagentId: salt.id,
    items: [{ containerId: jar.id, mode: 'partial', amount: 10, unit: 'mL' }]
  }, c, admin);
  assert.equal(denied.ok, false);
  assert.match(denied.error, /плотност/i);
});
