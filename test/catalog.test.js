const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadGas } = require('./load-gas');

const { Domain: D } = loadGas();

function ctx() {
  let n = 0;
  return {
    now() { return '2026-01-15T10:00:00.000Z'; },
    id(prefix) { n += 1; return (prefix || 'id') + '-' + n; }
  };
}

const csv = fs.readFileSync(path.join(__dirname, '..', 'data', 'reagents_seed.csv'), 'utf8');
const db = D.createDb();
const c = ctx();
const admin = { email: 'cyril@lab.example', role: 'admin' };
D.ensureAdmin(db, admin.email, c);
const result = D.importCsv(db, csv, c, admin);

assert.equal(result.errors && result.errors.length, 0, JSON.stringify(result.errors));
assert.equal(db.reagents.length, 474);
assert.ok(db.containers.length > 600);

const dichloro = db.reagents.find((item) => item.catalogNo === '1');
assert.equal(dichloro.name, '1,2-дихлорэтан');
assert.equal(dichloro.smiles, 'ClCCCl');
const places = db.containers.filter((item) => item.reagentId === dichloro.id);
assert.equal(places.length, 3);
assert.equal(places[0].status, 'unknown');

const phloroglucinol = db.reagents.find((item) => item.name === 'Флороглюцинол');
assert.ok(phloroglucinol);
assert.match(phloroglucinol.synonyms, /Фтороглюцинол/);
const byTypo = D.searchText(db, 'фтороглюцинол', c, { email: admin.email, role: 'admin' });
assert.equal(byTypo.reagents.length, 1);
assert.equal(byTypo.reagents[0].name, 'Флороглюцинол');

const glass = db.reagents.find((item) => item.name.indexOf('Водоструйные') === 0);
assert.equal(glass.category, 'Оборудование и посуда');
assert.equal(glass.smiles, '');
const missing = D.searchText(db, 'насос', c, { email: admin.email, role: 'admin' }, { missingStructure: true });
assert.ok(missing.reagents.some((item) => item.name.indexOf('Водоструйные') === 0));

console.log('ok - lab catalog imports with structures, typos and locations');
