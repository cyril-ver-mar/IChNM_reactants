import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Domain from '../lib/domain.js';
import { ctx, withChemistry } from './helpers.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('lab catalog imports with structures, typos and locations', async () => {
  await withChemistry();
  const csv = fs.readFileSync(path.join(root, 'data', 'reagents_seed.csv'), 'utf8');
  const db = Domain.createDb();
  const c = ctx();
  const admin = { email: 'cyril@lab.example', role: 'admin', ok: true };
  Domain.ensureAdmin(db, admin.email, c);
  const result = Domain.importCsv(db, csv, c, admin);
  assert.equal(result.errors && result.errors.length, 0, JSON.stringify(result.errors && result.errors.slice(0, 5)));
  assert.equal(db.reagents.length, 474);
  assert.ok(db.containers.length > 600);

  const dichloro = db.reagents.find((item) => item.catalogNo === '1');
  assert.equal(dichloro.name, '1,2-дихлорэтан');
  assert.equal(dichloro.formula, 'C2H4Cl2');
  assert.ok(dichloro.exactKey);
  assert.ok(dichloro.svg.includes('<svg'));
  assert.equal(Domain.presentReagent(db, dichloro).organic, true);
  const places = db.containers.filter((item) => item.reagentId === dichloro.id);
  assert.equal(places.length, 3);
  assert.equal(places[0].status, 'unknown');

  const phloroglucinol = db.reagents.find((item) => item.name === 'Флороглюцинол');
  assert.match(phloroglucinol.synonyms, /Фтороглюцинол/);
  const byTypo = Domain.searchText(db, 'фтороглюцинол', c, admin);
  assert.equal(byTypo.reagents.length, 1);
  assert.equal(byTypo.reagents[0].name, 'Флороглюцинол');

  const glass = db.reagents.find((item) => item.name.indexOf('Водоструйные') === 0);
  assert.equal(glass.category, 'Оборудование и посуда');
  assert.equal(glass.smiles, '');
  assert.equal(glass.svg, '');
  const missing = Domain.searchText(db, 'насос', c, admin, { missingStructure: true });
  assert.ok(missing.reagents.some((item) => item.name.indexOf('Водоструйные') === 0));

  const withStructure = db.reagents.filter((item) => item.smiles);
  assert.equal(withStructure.length, 378);
  assert.ok(withStructure.every((item) => item.fingerprint && item.exactKey && item.molblock));
});
