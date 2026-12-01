import test from 'node:test';
import assert from 'node:assert/strict';
import { evalTempRange } from '../src/lib/temp-range.ts';

test('evalTempRange evalúa +5 OKAY, +10 advertencia y +15 alarma', () => {
  assert.equal(evalTempRange(50, null).level, 'none');
  assert.equal(evalTempRange(54, 50).level, 'ok');
  assert.equal(evalTempRange(55, 50).level, 'ok');
  assert.equal(evalTempRange(55.1, 50).level, 'warn');
  assert.equal(evalTempRange(60, 50).level, 'warn');
  assert.equal(evalTempRange(64.9, 50).level, 'warn');
  assert.equal(evalTempRange(65, 50).level, 'alert');
  assert.equal(evalTempRange(70, 50).diff, 20);
  assert.equal(evalTempRange(70, 50).level, 'alert');
});
