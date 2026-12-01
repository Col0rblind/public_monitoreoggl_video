import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSheetRows, parseExcelDate } from '../src/lib/excel-import.ts';

const devices = [
  { id: '11111111-1111-4111-8111-111111111111', host: '10.0.0.10', plaza: 'Chihuahua' },
  { id: '22222222-2222-4222-8222-222222222222', host: '10.0.0.20', plaza: 'Durango' },
];

test('parseExcelDate convierte ISO, DD/MM/YYYY y serial de Excel', () => {
  assert.equal(parseExcelDate('2026-11-25'), '2026-11-25');
  assert.equal(parseExcelDate('25/11/2026'), '2026-11-25');
  assert.equal(parseExcelDate('Temp 2026-11-25'), '2026-11-25');
  assert.equal(parseExcelDate(46000), '2025-12-09');
});

test('parseSheetRows lee formato Matriz semanal/mensual', () => {
  const matrix = [
    ['Plaza', 'Dispositivo', 'IP', 'Temp 2026-11-20', 'Uptime 2026-11-20', 'Temp 21/11/2026', 'Uptime 21/11/2026'],
    ['Chihuahua', 'IP QAM', '10.0.0.10', 48.5, 12, 'SlotA=50° SlotB=46°', 13],
    ['Durango', 'Modulador', '10.0.0.20', 'unreachable', '', 42, 5.5],
    ['Otra', 'IP QAM', '10.9.9.9', 40, 1, 41, 2],
  ];
  const res = parseSheetRows(matrix, devices, '2026-12-01');
  assert.equal(res.rows.length, 4);
  assert.deepEqual(res.unmatchedHosts, ['10.9.9.9']);
  assert.equal(res.rows[0].temperature_c, 48.5);
  assert.equal(res.rows[1].report_date, '2026-11-21');
  assert.deepEqual(res.rows[1].temperatures, { SlotA: 50, SlotB: 46 });
  assert.equal(res.rows[2].status, 'unreachable');
});

test('parseSheetRows lee formato Tabla por filas', () => {
  const matrix = [
    ['Fecha', 'IP', 'Temperatura °C', 'Uptime (días)', 'Estado', 'Nota'],
    ['2026-11-18', '10.0.0.10', '49,2°', '20d', 'OK', 'Sin novedad'],
    ['2026-11-19', '10.0.0.20', '', '', 'No alcanza', 'Corte energía'],
  ];
  const res = parseSheetRows(matrix, devices, '2026-12-01');
  assert.equal(res.rows.length, 2);
  assert.equal(res.rows[0].temperature_c, 49.2);
  assert.equal(res.rows[0].uptime_days, 20);
  assert.equal(res.rows[0].note, 'Sin novedad');
  assert.equal(res.rows[1].status, 'unreachable');
  assert.equal(res.rows[1].note, 'Corte energía');
});

test('parseSheetRows lee formato real con tripletas Día de revisión, fechas en español y bloque Flussonic', () => {
  const realDevices = [
    { id: '11111111-1111-4111-8111-111111111111', host: '192.168.34.37', plaza: 'JIMENEZ' },
    { id: '22222222-2222-4222-8222-222222222222', host: '192.168.34.39', plaza: 'JIMENEZ' },
    { id: '33333333-3333-4333-8333-333333333333', host: '192.168.0.155', plaza: 'SAN TIBURCIO' },
    { id: '44444444-4444-4444-8444-444444444444', host: 'http://38.19.34.230', plaza: 'JIMENEZ' },
  ];
  const matrix = [
    ['Plaza', 'Dipositivo', 'Equipos IP', 'Temperatura ', 'Uptime (días)', 'Dia de revisión', 'Temperatura ', 'Uptime (dias)', 'Día de revisión '],
    ['JIMENEZ', 'MODULADOR', '192.168.34.37', '54.37°', 9, '2026-09-15', '54°', 15, '20 de sep 2026'],
    ['JIMENEZ', 'MODULADOR', '192.168.34.39', '', 46, '2026-09-15', '', 2, '20 de sep 2026'],
    ['SAN TIBURCIO', 'SEP48', '192.168.0.155', 'SlotA=° SlotB=° SlotD=°', '', '2026-09-15', 'SlotA=50° SlotB=°46 SlotD=50°', 72, '20 de sep 2026'],
    ['', '', '', 'Status', 'Comentarios', 'Día de revisión'],
    ['JIMENEZ', 'FLUSSONIC', 'http://38.19.34.230', 'ERROR', 'Canales sin conexión', '2026-11-25'],
  ];
  const res = parseSheetRows(matrix, realDevices, '2026-12-01');
  assert.equal(res.rows.length, 6);
  const sep20 = res.rows.find((r) => r.host === '192.168.0.155' && r.report_date === '2026-09-20');
  assert.ok(sep20);
  assert.deepEqual(sep20.temperatures, { SlotA: 50, SlotB: 46, SlotD: 50 });
  const modSinTemp = res.rows.find((r) => r.host === '192.168.34.39' && r.report_date === '2026-09-15');
  assert.equal(modSinTemp?.temperature_c, null);
  assert.equal(modSinTemp?.uptime_days, 46);
  const flussErr = res.rows.find((r) => r.host === 'http://38.19.34.230');
  assert.equal(flussErr?.status, 'error');
  assert.equal(flussErr?.note, 'Canales sin conexión');
});
