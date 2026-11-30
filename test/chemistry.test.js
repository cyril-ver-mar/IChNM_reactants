import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSmiles, fingerprintCovers, matchAll } from '../lib/chemistry.js';
import { formulaHasCarbon } from '../lib/inventory.js';
import { withChemistry } from './helpers.js';

const formulas = [
  ['C', 'CH4'],
  ['O', 'H2O'],
  ['CCO', 'C2H6O'],
  ['OCC', 'C2H6O'],
  ['C(O)C', 'C2H6O'],
  ['CC(=O)O', 'C2H4O2'],
  ['c1ccccc1', 'C6H6'],
  ['C1=CC=CC=C1', 'C6H6'],
  ['Cc1ccccc1', 'C7H8'],
  ['[Na+].[Cl-]', 'ClNa'],
  ['CC(=O)[O-].[Na+]', 'C2H3NaO2'],
  ['OS(=O)(=O)O', 'H2O4S'],
  ['Oc1ccccc1', 'C6H6O'],
  ['[Na+].[OH-]', 'HNaO'],
  ['O=C(O)c1ccccc1', 'C7H6O2'],
  ['c1ccc2ccccc2c1', 'C10H8']
];

test('RDKit Hill formula', async () => {
  await withChemistry();
  for (const [smiles, formula] of formulas) {
    const got = analyzeSmiles(smiles);
    assert.equal(got.ok, true, got.error || smiles);
    assert.equal(got.formula, formula, smiles);
    assert.ok(got.exactKey && got.exactKey.length >= 14, smiles);
    assert.ok(got.inchikey, smiles);
    assert.ok(got.svg.includes('<svg'), smiles);
    assert.ok(got.molblock.includes('V2000') || got.molblock.includes('M  END'), smiles);
    assert.ok(got.fingerprint, smiles);
    assert.equal(typeof got.molarMass, 'number', smiles);
  }
});

test('exact key ignores writing and stereo, not a different isomer', async () => {
  await withChemistry();
  const ethanol = analyzeSmiles('CCO');
  assert.equal(analyzeSmiles('OCC').exactKey, ethanol.exactKey);
  assert.equal(analyzeSmiles('C(O)C').exactKey, ethanol.exactKey);
  assert.notEqual(analyzeSmiles('COC').exactKey, ethanol.exactKey);
  assert.equal(analyzeSmiles('c1ccccc1').exactKey, analyzeSmiles('C1=CC=CC=C1').exactKey);
  const chiral = analyzeSmiles('C[C@H](O)CC');
  const other = analyzeSmiles('C[C@@H](O)CC');
  const plain = analyzeSmiles('CCC(O)C');
  assert.equal(chiral.exactKey, other.exactKey);
  assert.equal(chiral.exactKey, plain.exactKey);
  assert.notEqual(chiral.inchikey, other.inchikey);
  assert.notEqual(analyzeSmiles('C=CO').exactKey, analyzeSmiles('CC=O').exactKey);
});

test('substructure: benzene in toluene, not in cyclohexane', async () => {
  await withChemistry();
  const targets = [
    { name: 'Толуол', smiles: 'Cc1ccccc1' },
    { name: 'Фенол', smiles: 'Oc1ccccc1' },
    { name: 'Бензойная кислота', smiles: 'O=C(O)c1ccccc1' },
    { name: 'Нафталин', smiles: 'c1ccc2ccccc2c1' },
    { name: 'Циклогексан', smiles: 'C1CCCCC1' },
    { name: 'Этанол', smiles: 'CCO' }
  ].map((item) => ({ ...item, ...pick(analyzeSmiles(item.smiles)) }));
  const sub = matchAll('c1ccccc1', 'substructure', targets);
  assert.equal(sub.ok, true, sub.error);
  assert.deepEqual(sub.hits.map((item) => item.name).sort(), ['Бензойная кислота', 'Нафталин', 'Толуол', 'Фенол']);
  const exact = matchAll('OCC', 'exact', targets);
  assert.deepEqual(exact.hits.map((item) => item.name), ['Этанол']);
  assert.equal(formulaHasCarbon(analyzeSmiles('[Na+].[Cl-]').formula), false);
  assert.equal(formulaHasCarbon(analyzeSmiles('CCO').formula), true);
});

test('pattern fingerprint does not hide a real substructure hit', async () => {
  await withChemistry();
  const query = analyzeSmiles('c1ccccc1');
  const toluene = analyzeSmiles('Cc1ccccc1');
  const cyclo = analyzeSmiles('C1CCCCC1');
  assert.equal(fingerprintCovers(query.fingerprint, toluene.fingerprint), true);
  assert.equal(fingerprintCovers(query.fingerprint, cyclo.fingerprint), false);
});

test('invalid SMILES is rejected and does not throw', async () => {
  await withChemistry();
  const bad = analyzeSmiles('C1CC');
  assert.equal(bad.ok, false);
  assert.match(bad.error, /RDKit|структур/i);
});

function pick(analysis) {
  return {
    exactKey: analysis.exactKey,
    fingerprint: analysis.fingerprint,
    canonicalSmiles: analysis.canonicalSmiles
  };
}
