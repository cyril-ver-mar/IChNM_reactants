const assert = require('node:assert/strict');
const { loadGas } = require('./load-gas');

const { Domain: D } = loadGas();

function ctx() {
  let n = 0;
  return {
    now() { return '2026-01-15T10:00:00.000Z'; },
    id(prefix) { n += 1; return (prefix || 'id') + '-' + n; }
  };
}

function lab() {
  const db = D.createDb();
  const c = ctx();
  D.ensureAdmin(db, 'Cyril@Lab.Example', c);
  D.loadSample(db, 'cyril@lab.example', c);
  return { db, c, admin: { email: 'cyril@lab.example', role: 'admin' } };
}

function namesOf(result) {
  return Array.from(result.reagents, (reagent) => reagent.name).sort();
}

function test(name, fn) {
  try {
    fn();
    console.log('ok - ' + name);
  } catch (err) {
    console.error('FAIL - ' + name);
    console.error(err);
    process.exitCode = 1;
  }
}

test('allowlist is case-insensitive and blocks strangers', () => {
  const { db } = lab();
  const ok = D.decideAccess('CYRIL@lab.example', db.users);
  assert.equal(ok.ok, true);
  assert.equal(ok.role, 'admin');
  assert.equal(ok.email, 'cyril@lab.example');
  assert.deepEqual(D.decideAccess('', db.users).reason, 'no_email');
  assert.deepEqual(D.decideAccess('guest@gmail.com', db.users).reason, 'not_allowed');
  D.saveUser(db, { email: 'student@lab.example', role: 'user', name: 'Студент', active: false }, ctx(), { email: 'cyril@lab.example' });
  assert.equal(D.decideAccess('student@lab.example', db.users).reason, 'inactive');
});

test('text search finds synonym, room, CAS and alternate formula', () => {
  const { db, c, admin } = lab();
  const bySyn = D.searchText(db, 'этиловый спирт', c, admin);
  assert.equal(bySyn.reagents.length, 1);
  assert.equal(bySyn.reagents[0].name, 'Этанол');
  assert.match(bySyn.reagents[0].totalsText, /л/);
  assert.ok(bySyn.reagents[0].containers.length >= 2);

  const byRoom = D.searchText(db, 'этанол 204', c, admin);
  assert.equal(byRoom.reagents[0].name, 'Этанол');

  const byCas = D.searchText(db, '108-88-3', c, admin);
  assert.equal(byCas.reagents[0].name, 'Толуол');

  const byFormula = D.searchText(db, 'C2H5OH', c, admin);
  assert.equal(byFormula.reagents.length, 1);
  assert.equal(byFormula.reagents[0].name, 'Этанол');
  assert.equal(db.searchLog.length, 4);
  assert.equal(db.searchLog[0].queryType, 'text');
});

test('structure search: exact ethanol and benzene substructure', () => {
  const { db, c, admin } = lab();
  const exact = D.searchStructure(db, { smiles: 'OCC', mode: 'exact' }, c, admin);
  assert.equal(exact.ok, true, exact.error);
  assert.deepEqual(namesOf(exact), ['Этанол']);

  const sub = D.searchStructure(db, { smiles: 'c1ccccc1', mode: 'substructure' }, c, admin);
  assert.deepEqual(namesOf(sub), ['Бензойная кислота', 'Нафталин', 'Толуол', 'Фенол']);

  const none = D.searchStructure(db, { smiles: 'c1ccccc1', mode: 'exact', text: 'ацетон' }, c, admin);
  assert.equal(none.reagents.length, 0);
  assert.ok(db.searchLog.some((row) => row.queryType === 'structure' && row.smiles === 'c1ccccc1'));
});

test('take is atomic across containers', () => {
  const { db, c, admin } = lab();
  const ethanol = db.reagents.find((r) => r.cas === '64-17-5');
  const bottles = db.containers.filter((item) => item.reagentId === ethanol.id);
  const small = bottles.find((item) => item.unit === 'mL');
  const big = bottles.find((item) => item.unit === 'L');
  const beforeSmall = small.amount;
  const beforeBig = big.amount;
  const failed = D.take(db, {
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
  assert.equal(db.movements.some((row) => row.action === 'take_partial'), false);

  const ok = D.take(db, {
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
  const detail = D.reagentDetail(db, ethanol.id);
  assert.equal(detail.reagent.containers.some((item) => item.id === big.id), false);
  assert.equal(detail.reagent.removedContainers.some((item) => item.id === big.id), true);
  const moves = detail.reagent.movements.filter((item) => item.action === 'take_partial' || item.action === 'take_all');
  assert.equal(moves.length, 2);
  assert.equal(moves[0].userEmail, admin.email);
  assert.match(moves.find((item) => item.action === 'take_partial').remainingLabel, /700/);
});

test('mass take uses density', () => {
  const { db, c, admin } = lab();
  const ethanol = db.reagents.find((r) => r.name === 'Этанол');
  const bottle = db.containers.find((item) => item.reagentId === ethanol.id && item.unit === 'mL');
  const taken = D.take(db, {
    reagentId: ethanol.id,
    items: [{ containerId: bottle.id, mode: 'partial', amount: '78,9', unit: 'г' }]
  }, c, admin);
  assert.equal(taken.ok, true, taken.error);
  assert.equal(Math.round(bottle.amount), 650);
});

test('import merges by CAS and updates the same label', () => {
  const { db, c, admin } = lab();
  const csv = [
    'название;cas;smiles;этикетка;комната;шкаф;полка;количество;единица;форма',
    'Этанол;64-17-5;CCO;Э-12;204;А;2;700;мл;жидкость',
    'Глицерин;56-81-5;OCC(O)CO;Г-1;204;Б;2;100;г;твёрдое',
    'Этанол;64-17-5;CCO;Э-новая;205;А;1;10;мл;жидкость'
  ].join('\n');
  const result = D.importCsv(db, csv, c, admin);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.createdReagents, 1);
  assert.ok(result.updatedContainers >= 1);
  assert.ok(result.createdContainers >= 1);
  const ethanol = db.reagents.filter((item) => item.cas === '64-17-5');
  assert.equal(ethanol.length, 1);
  const updated = db.containers.find((item) => item.label === 'Э-12');
  assert.equal(updated.amount, 700);
  const glycerol = db.reagents.find((item) => item.name === 'Глицерин');
  assert.equal(glycerol.formula, 'C3H8O3');
  const exported = D.exportCsv(db);
  assert.match(exported.csv, /Глицерин/);
  assert.match(exported.csv, /^\uFEFF/);
});

test('quoted comma csv and formula-looking notes stay text', () => {
  const db = D.createDb();
  const c = ctx();
  const admin = { email: 'a@lab.example', role: 'admin' };
  D.ensureAdmin(db, admin.email, c);
  const csv = 'name,synonyms,cas,container_label,amount,unit,reagent_notes\n' +
    '"Иод","настойка, спиртовая",7553-56-2,И-1,10,g,"=опасно"\n';
  const result = D.importCsv(db, csv, c, admin);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(db.reagents[0].synonyms, 'настойка, спиртовая');
  const exported = D.exportCsv(db);
  assert.match(exported.csv, /'=опасно|"'=опасно"/);
});

test('cannot remove the last administrator', () => {
  const { db, c, admin } = lab();
  const denied = D.saveUser(db, { email: admin.email, role: 'user', name: '', active: true }, c, admin);
  assert.equal(denied.ok, false);
  const other = D.saveUser(db, { email: 'second@lab.example', role: 'admin', name: 'Второй', active: true }, c, admin);
  assert.equal(other.ok, true);
  const still = D.saveUser(db, { email: admin.email, role: 'user', active: true }, c, admin);
  assert.equal(still.ok, false);
  const demoteOther = D.saveUser(db, { email: 'second@lab.example', role: 'user', active: true }, c, admin);
  assert.equal(demoteOther.ok, true);
});

test('archived reagent disappears from search but detail remains', () => {
  const { db, c, admin } = lab();
  const phenol = db.reagents.find((item) => item.name === 'Фенол');
  assert.equal(D.archiveReagent(db, phenol.id, c).ok, true);
  const found = D.searchText(db, 'фенол', c, admin);
  assert.equal(found.reagents.length, 0);
  assert.equal(D.reagentDetail(db, phenol.id).reagent.name, 'Фенол');
});

test('shelf list becomes separate containers without amounts', () => {
  const db = D.createDb();
  const c = ctx();
  const admin = { email: 'a@lab.example', role: 'admin' };
  D.ensureAdmin(db, admin.email, c);
  const csv = [
    '№,Категория,Название,Синонимы,Местонахождение,Файл-источник,Примечание',
    '1,Растворители,1,2-дихлорэтан,тертрагидро,"Полка 1, №24; Полка 1, №27; Полка 2, №23",склад_П.xlsx,проверка'
  ].join('\n');
  // The name above is quoted wrong because of the comma in 1,2-. Build the row properly.
  const proper = '№,Категория,Название,Синонимы,Местонахождение,Файл-источник,Примечание\n' +
    '8,Растворители,ТГФ,THF,"Полка 1, №34; Полка 2, №27; Полка 3, коробка 7",оба файла,\n';
  const result = D.importCsv(db, proper, c, admin);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.createdContainers, 3);
  const reagent = db.reagents[0];
  assert.equal(reagent.catalogNo, '8');
  assert.equal(reagent.category, 'Растворители');
  const bottles = db.containers.filter((item) => item.reagentId === reagent.id);
  assert.equal(bottles.length, 3);
  assert.equal(bottles[0].shelf, 'Полка 1');
  assert.equal(bottles[0].position, '№34');
  assert.equal(bottles[0].status, 'unknown');
  assert.equal(bottles[2].position, 'коробка 7');
  const view = D.reagentDetail(db, reagent.id);
  assert.match(view.reagent.totalsText, /не указано/);
  const denied = D.take(db, {
    reagentId: reagent.id,
    items: [{ containerId: bottles[0].id, mode: 'partial', amount: 1, unit: 'mL' }]
  }, c, admin);
  assert.equal(denied.ok, false);
  const places = D.parseLocationList('Полка 1, у подоконника; Полка 4');
  assert.equal(places[0].position, 'у подоконника');
  assert.equal(places[1].shelf, 'Полка 4');
  assert.equal(places[1].label, 'Полка 4');
});

test('only an administrator adds reagents until the setting is opened', () => {
  const { db, c, admin } = lab();
  const user = { email: 'student@lab.example', role: 'user' };
  D.saveUser(db, { email: user.email, role: 'user', name: 'Студент', active: true }, c, admin);
  const userAccess = D.decideAccess(user.email, db.users);
  const adminAccess = D.decideAccess(admin.email, db.users);
  const denied = D.handleAction(db, { action: 'saveReagent', reagent: { name: 'Новое' } }, userAccess, c);
  assert.equal(denied.ok, false);
  const setting = D.handleAction(db, { action: 'setSetting', key: 'add_reagents', value: 'all' }, adminAccess, c);
  assert.equal(setting.ok, true, setting.error);
  assert.equal(D.canEditCatalog(userAccess, db), true);
  const allowed = D.handleAction(db, { action: 'saveReagent', reagent: { name: 'Новое', smiles: 'CCO' } }, userAccess, c);
  assert.equal(allowed.ok, true, allowed.error);
  assert.equal(allowed.reagent.formula, 'C2H6O');
});

test('missing-structure filter hides reagents that already have SMILES', () => {
  const { db, c, admin } = lab();
  const found = D.searchText(db, '', c, admin, { missingStructure: true });
  assert.equal(found.reagents.length, 0);
});

test('solid without density cannot be taken by volume', () => {
  const { db, c, admin } = lab();
  const salt = db.reagents.find((item) => item.name === 'Хлорид натрия');
  const jar = db.containers.find((item) => item.reagentId === salt.id);
  const denied = D.take(db, {
    reagentId: salt.id,
    items: [{ containerId: jar.id, mode: 'partial', amount: 10, unit: 'mL' }]
  }, c, admin);
  assert.equal(denied.ok, false);
  assert.match(denied.error, /плотност/i);
});
