import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStatus, parseUptimeDays, parseTemps } from '../src/lib/parsers.ts';

test('slots como en el Excel', () => {
  assert.deepEqual(parseTemps('SlotA=50° SlotB=°46 SlotD=50°'), { SlotA: 50, SlotB: 46, SlotD: 50 });
});
test('temperatura simple y decimales con coma', () => {
  assert.equal(parseStatus('Temperature: 54,37 C\nUptime: 9 days, 3:04:05').temperature_c, 54.4);
});
test('fahrenheit se convierte', () => { assert.equal(parseTemps('Temp = 122 F').Temp, 50); });
test('uptime en formatos comunes', () => {
  assert.equal(parseUptimeDays('Uptime: 12 days, 12:00:00'), 12.5);
  assert.equal(parseUptimeDays('System uptime 86400 seconds'), 1);
  assert.equal(parseUptimeDays('Uptime: 41'), 41);
  assert.equal(parseUptimeDays('nada util'), null);
});
test('valores absurdos se ignoran', () => { assert.deepEqual(parseTemps('Temp: 999'), {}); });
test('modulador sin temperatura: solo uptime', () => {
  const r = parseStatus('Uptime: 46 days');
  assert.equal(r.temperature_c, null); assert.equal(r.uptime_days, 46);
});
