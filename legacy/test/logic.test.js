const assert = require('node:assert/strict');
const { loadGas } = require('./load-gas');

const { InventoryLogic: L } = loadGas();

const formulas = [
  ['C', 'CH4'],
  ['O', 'H2O'],
  ['N', 'H3N'],
  ['CCO', 'C2H6O'],
  ['OCC', 'C2H6O'],
  ['C(O)C', 'C2H6O'],
  ['CC(=O)O', 'C2H4O2'],
  ['c1ccccc1', 'C6H6'],
  ['C1=CC=CC=C1', 'C6H6'],
  ['Cc1ccccc1', 'C7H8'],
  ['O=C=O', 'CO2'],
  ['[Na+].[Cl-]', 'ClNa'],
  ['CC(=O)[O-].[Na+]', 'C2H3NaO2'],
  ['OS(=O)(=O)O', 'H2O4S'],
  ['Oc1ccccc1', 'C6H6O'],
  ['c1ccncc1', 'C5H5N'],
  ['[nH]1cccc1', 'C4H5N'],
  ['c1ccoc1', 'C4H4O'],
  ['C1CCCCC1', 'C6H12'],
  ['CC(C)O', 'C3H8O'],
  ['ClCCl', 'CH2Cl2'],
  ['C=C', 'C2H4'],
  ['C#C', 'C2H2'],
  ['C#N', 'CHN'],
  ['CCOCC', 'C4H10O'],
  ['COC', 'C2H6O'],
  ['O=C(O)c1ccccc1', 'C7H6O2'],
  ['c1ccc2ccccc2c1', 'C10H8'],
  ['CC(=O)C', 'C3H6O'],
  ['[OH-]', 'HO'],
  ['[Na+].[OH-]', 'HNaO'],
  ['OP(=O)(O)O', 'H3O4P'],
  ['C1=CC=C(O)C=C1', 'C6H6O'],
  ['CN(=O)=O', 'CH3NO2'],
  ['CCS', 'C2H6S'],
  ['c1ccc2ccccc2c1', 'C10H8'],
  ['C1=CC=C2C=CC=CC2=C1', 'C10H8']
];

for (const [smiles, formula] of formulas) {
  test('formula ' + smiles, () => {
    const got = L.formulaFromSmiles(smiles);
    assert.equal(got.ok, true, got.error || smiles);
    assert.equal(got.formula, formula, smiles);
  });
}

test('exact match ignores SMILES writing', () => {
  assert.equal(L.exactMatchSmiles('CCO', 'OCC'), true);
  assert.equal(L.exactMatchSmiles('CCO', 'C(O)C'), true);
  assert.equal(L.exactMatchSmiles('CCO', 'COC'), false);
  assert.equal(L.exactMatchSmiles('c1ccccc1', 'C1=CC=CC=C1'), true);
  assert.equal(L.exactMatchSmiles('Oc1ccccc1', 'C1=CC=C(O)C=C1'), true);
  assert.equal(L.exactMatchSmiles('c1ccccc1', 'C1CCCCC1'), false);
  assert.equal(L.exactMatchSmiles('[Na+].[Cl-]', '[Cl-].[Na+]'), true);
  assert.equal(L.exactMatchSmiles('c1ccc2ccccc2c1', 'C1=CC=C2C=CC=CC2=C1'), true);
});

test('substructure search', () => {
  assert.equal(L.substructureMatchSmiles('c1ccccc1', 'Cc1ccccc1'), true);
  assert.equal(L.substructureMatchSmiles('c1ccccc1', 'Oc1ccccc1'), true);
  assert.equal(L.substructureMatchSmiles('c1ccccc1', 'O=C(O)c1ccccc1'), true);
  assert.equal(L.substructureMatchSmiles('c1ccccc1', 'c1ccc2ccccc2c1'), true);
  assert.equal(L.substructureMatchSmiles('c1ccccc1', 'C1CCCCC1'), false);
  assert.equal(L.substructureMatchSmiles('CCO', 'CC(=O)O'), true);
  assert.equal(L.substructureMatchSmiles('CC(=O)O', 'CCO'), false);
  assert.equal(L.substructureMatchSmiles('c1ccccc1', 'CCO'), false);
});

test('formula strings', () => {
  assert.equal(L.formulasEqual('C2H5OH', 'C2H6O'), true);
  assert.equal(L.formulasEqual('C₂H₆O', 'C2H6O'), true);
  assert.equal(L.formulasEqual('Ca(OH)2', 'H2CaO2'), true);
  assert.equal(L.formulasEqual('(NH4)2SO4', 'H8N2O4S'), true);
  assert.equal(L.formulasEqual('CuSO4·5H2O', 'CuH10O9S'), true);
  assert.equal(L.formulasEqual('C2H6O', 'C2H4O2'), false);
  assert.equal(L.normalizeFormula('c2h6o').ok, false);
  assert.equal(L.prettyFormula('C2H6O'), 'C₂H₆O');
});

test('invalid smiles', () => {
  const bad = L.prepareMolecule('C1CC');
  assert.equal(bad.ok, false);
  assert.match(bad.error, /цикл/i);
});

test('unit conversion and density', () => {
  assert.equal(L.normalizeUnit('мл'), 'mL');
  assert.equal(L.normalizeUnit('Г'), 'g');
  const g = L.convertToUnit(1.5, 'kg', 'g');
  assert.equal(g.ok, true);
  assert.equal(g.value, 1500);
  const ethanol = L.convertToUnit(78.9, 'g', 'mL', 0.789);
  assert.equal(ethanol.ok, true);
  assert.equal(ethanol.value, 100);
  const denied = L.convertToUnit(10, 'g', 'mL', null);
  assert.equal(denied.ok, false);
});

test('take partial, all, and too much', () => {
  const partial = L.applyTake(
    { amount: 750, unit: 'mL', density: 0.789, status: 'active' },
    { mode: 'partial', amount: '10', unit: 'мл' }
  );
  assert.equal(partial.ok, true);
  assert.equal(partial.remaining, 740);
  assert.equal(partial.status, 'active');

  const byMass = L.applyTake(
    { amount: 1000, unit: 'mL', density: 0.789, status: 'active' },
    { mode: 'partial', amount: 78.9, unit: 'g' }
  );
  assert.equal(byMass.ok, true, byMass.error);
  assert.equal(Math.round(byMass.remaining), 900);

  const tooMuch = L.applyTake(
    { amount: 5, unit: 'g', status: 'active' },
    { mode: 'partial', amount: 6, unit: 'g' }
  );
  assert.equal(tooMuch.ok, false);

  const all = L.applyTake(
    { amount: 20, unit: 'g', status: 'active' },
    { mode: 'all' }
  );
  assert.equal(all.ok, true);
  assert.equal(all.remaining, 0);
  assert.equal(all.status, 'removed');

  const empty = L.applyTake(
    { amount: 1, unit: 'g', status: 'removed' },
    { mode: 'partial', amount: 0.1, unit: 'g' }
  );
  assert.equal(empty.ok, false);
});

test('sum of mixed containers', () => {
  const sum = L.sumContainers([
    { amount: 500, unit: 'g', status: 'active' },
    { amount: 250, unit: 'mg', status: 'active' },
    { amount: 1, unit: 'L', status: 'active' },
    { amount: 10, unit: 'g', status: 'removed' }
  ]);
  assert.match(sum.text, /500/);
  assert.match(sum.text, /мл|л/i);
  assert.equal(sum.parts.length, 2);
});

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
