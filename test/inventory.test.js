import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTake,
  convertToUnit,
  formulasEqual,
  normalizeFormula,
  normalizeUnit,
  prettyFormula,
  sumContainers
} from '../lib/inventory.js';

test('formula strings, including hydrates and subscripts', () => {
  assert.equal(formulasEqual('C2H5OH', 'C2H6O'), true);
  assert.equal(formulasEqual('C₂H₆O', 'C2H6O'), true);
  assert.equal(formulasEqual('Ca(OH)2', 'H2CaO2'), true);
  assert.equal(formulasEqual('(NH4)2SO4', 'H8N2O4S'), true);
  assert.equal(formulasEqual('CuSO4·5H2O', 'CuH10O9S'), true);
  assert.equal(formulasEqual('C2H6O', 'C2H4O2'), false);
  assert.equal(normalizeFormula('c2h6o').ok, false);
  assert.equal(prettyFormula('C2H6O'), 'C₂H₆O');
});

test('unit conversion and density', () => {
  assert.equal(normalizeUnit('мл'), 'mL');
  assert.equal(normalizeUnit('Г'), 'g');
  const g = convertToUnit(1.5, 'kg', 'g');
  assert.equal(g.ok, true);
  assert.equal(g.value, 1500);
  const ethanol = convertToUnit(78.9, 'g', 'mL', 0.789);
  assert.equal(ethanol.ok, true);
  assert.equal(ethanol.value, 100);
  const denied = convertToUnit(10, 'g', 'mL', null);
  assert.equal(denied.ok, false);
});

test('take partial, all, and too much', () => {
  const partial = applyTake(
    { amount: 750, unit: 'mL', density: 0.789, status: 'active' },
    { mode: 'partial', amount: '10', unit: 'мл' }
  );
  assert.equal(partial.ok, true);
  assert.equal(partial.remaining, 740);
  assert.equal(partial.status, 'active');

  const byMass = applyTake(
    { amount: 1000, unit: 'mL', density: 0.789, status: 'active' },
    { mode: 'partial', amount: 78.9, unit: 'g' }
  );
  assert.equal(byMass.ok, true, byMass.error);
  assert.equal(Math.round(byMass.remaining), 900);

  const tooMuch = applyTake(
    { amount: 5, unit: 'g', status: 'active' },
    { mode: 'partial', amount: 6, unit: 'g' }
  );
  assert.equal(tooMuch.ok, false);

  const all = applyTake(
    { amount: 20, unit: 'g', status: 'active' },
    { mode: 'all' }
  );
  assert.equal(all.ok, true);
  assert.equal(all.remaining, 0);
  assert.equal(all.status, 'removed');
});

test('sum of mixed containers skips removed and unknown', () => {
  const sum = sumContainers([
    { amount: 500, unit: 'g', status: 'active' },
    { amount: 250, unit: 'mg', status: 'active' },
    { amount: 1, unit: 'L', status: 'active' },
    { amount: 10, unit: 'g', status: 'removed' },
    { amount: '', unit: '', status: 'unknown' }
  ]);
  assert.match(sum.text, /500/);
  assert.match(sum.text, /мл|л/i);
  assert.equal(sum.parts.length, 2);
});
