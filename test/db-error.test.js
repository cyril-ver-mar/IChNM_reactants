import test from 'node:test';
import assert from 'node:assert/strict';
import { explainDbError, GRANTS_HINT } from '../lib/db-error.js';

test('permission denied becomes the grants hint', () => {
  assert.equal(explainDbError({ message: 'permission denied for table profiles' }), GRANTS_HINT);
  assert.equal(explainDbError('permission denied for function is_admin'), GRANTS_HINT);
  assert.equal(explainDbError({ message: '42501' }), GRANTS_HINT);
  assert.equal(explainDbError({ message: 'Реактив не найден' }), 'Реактив не найден');
});
