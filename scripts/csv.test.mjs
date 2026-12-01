import test from 'node:test';
import assert from 'node:assert/strict';
// csv.ts usa solo sintaxis borrable por Node (strip-types)
import { csvCell } from '../src/lib/csv.ts';
test('neutraliza fórmulas y escapa comillas', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell(-5), '-5');          // números negativos reales no se alteran
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell(null), '');
});
