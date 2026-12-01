export type ImportDeviceRef = {
  id: string;
  host: string;
  plaza?: string;
};

export type ParsedImportRow = {
  device_id: string;
  host: string;
  report_date: string;
  status: 'ok' | 'unreachable' | 'error';
  temperature_c: number | null;
  temperatures: Record<string, number> | null;
  uptime_days: number | null;
  note: string | null;
};

export type SheetParseResult = {
  rows: ParsedImportRow[];
  unmatchedHosts: string[];
  warnings: string[];
};

const norm = (v: unknown) => String(v ?? '').trim();
const normLow = (v: unknown) => norm(v).toLowerCase();

const MONTHS_ES: Record<string, string> = {
  ene: '01', enero: '01', feb: '02', febrero: '02', mar: '03', marzo: '03',
  abr: '04', abril: '04', may: '05', mayo: '05', jun: '06', junio: '06',
  jul: '07', julio: '07', ago: '08', agosto: '08', sep: '09', sept: '09', septiembre: '09',
  oct: '10', octubre: '10', nov: '11', noviembre: '11', dic: '12', diciembre: '12',
};

/** Convierte números seriales de Excel, YYYY-MM-DD, DD/MM/YYYY o "20 de sep 2026" a YYYY-MM-DD. */
export function parseExcelDate(raw: unknown): string | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 30000 && raw < 80000) {
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    return new Date(ms).toISOString().slice(0, 10);
  }
  const s = norm(raw);
  if (!s) return null;
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) {
    const d = +m[1], mo = +m[2], y = +m[3];
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  // Ej: "20 de sep 2026" o "20 sep 2026"
  m = s.toLowerCase().match(/(\d{1,2})\s+(?:de\s+)?([a-záéíóú]+)\s+(?:de\s+)?(\d{4})/);
  if (m && MONTHS_ES[m[2]]) {
    return `${m[3]}-${MONTHS_ES[m[2]]}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

function parseNumberCell(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw * 100) / 100;
  const s = norm(raw).replace(',', '.');
  if (!s) return null;
  const m = s.match(/^-?\d+(?:\.\d+)?$/);
  if (m) return Math.round(parseFloat(s) * 100) / 100;
  return null;
}

function parseTempCell(raw: unknown): { temperature_c: number | null; temperatures: Record<string, number> | null } {
  const direct = parseNumberCell(raw);
  if (direct !== null && direct >= -30 && direct <= 150) {
    return { temperature_c: Math.round(direct * 10) / 10, temperatures: null };
  }
  const s = norm(raw);
  if (!s) return { temperature_c: null, temperatures: null };
  const slots: Record<string, number> = {};
  for (const m of s.matchAll(/Slot\s*([A-Z0-9])\s*[=:]?\s*°?\s*(-?\d{1,3}(?:[.,]\d+)?)/gi)) {
    const c = parseFloat(m[2].replace(',', '.'));
    if (Number.isFinite(c) && c >= -30 && c <= 150) slots[`Slot${m[1].toUpperCase()}`] = c;
  }
  const slotVals = Object.values(slots);
  if (slotVals.length > 0) {
    return {
      temperature_c: Math.round(Math.max(...slotVals) * 10) / 10,
      temperatures: slots,
    };
  }
  if (/Slot\s*[A-Z0-9]/i.test(s)) return { temperature_c: null, temperatures: null };
  const loose = s.replace(',', '.').match(/(-?\d{1,3}(?:\.\d+)?)\s*(?:°|º|c\b)?/i);
  if (loose) {
    const n = parseFloat(loose[1]);
    if (Number.isFinite(n) && n >= -30 && n <= 150) {
      return { temperature_c: Math.round(n * 10) / 10, temperatures: null };
    }
  }
  return { temperature_c: null, temperatures: null };
}

function parseUptimeCell(raw: unknown): number | null {
  const direct = parseNumberCell(raw);
  if (direct !== null && direct >= 0 && direct <= 20000) return direct;
  const s = norm(raw);
  if (!s) return null;
  const dMatch = s.replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*d(?:ias?|ías?)?$/i);
  if (dMatch) {
    const n = parseFloat(dMatch[1]);
    if (n >= 0 && n <= 20000) return Math.round(n * 100) / 100;
  }
  const dh = s.match(/(\d+)\s*d\s*(\d+)\s*h(?:\s*(\d+)\s*m)?/i);
  if (dh) {
    const n = Math.round((+dh[1] + +dh[2] / 24 + +(dh[3] || 0) / 1440) * 100) / 100;
    if (n >= 0 && n <= 20000) return n;
  }
  return null;
}

function parseStatusCell(raw: unknown): 'ok' | 'unreachable' | 'error' | null {
  const s = normLow(raw);
  if (!s) return null;
  if (s === 'ok' || s.includes('activo') || s.includes('bien') || s.includes('normal')) return 'ok';
  if (s.includes('unreachable') || s.includes('no alcanza') || s.includes('sin conex') || s.includes('caid') || s.includes('down') || s.includes('offline')) return 'unreachable';
  if (s.includes('error') || s.includes('falla')) return 'error';
  return null;
}

const isHostHeader = (h: string) => /^(ip|host|ip\s*\/\s*url|equipos\s*ip|direccion|dirección)$/i.test(h);
const isRevDateHeader = (h: string) => /^d[ií]a\s*de\s*revisi[oó]n$/i.test(h);

/**
 * Parsea una hoja (matriz de celdas) soportando:
 * 1) Tripletas repetidas con "Día de revisión" (Temp/Uptime/Día o Status/Comentarios/Día, incluso múltiples bloques por hoja)
 * 2) Formato Matriz (Temp YYYY-MM-DD / Uptime YYYY-MM-DD)
 * 3) Formato Tabla plana (columna Fecha/Día + IP + Temp + Uptime)
 */
export function parseSheetRows(matrix: unknown[][], devices: ImportDeviceRef[], maxDate: string): SheetParseResult {
  const byHost = new Map<string, ImportDeviceRef>();
  for (const d of devices) byHost.set(d.host.trim().toLowerCase(), d);

  const warnings: string[] = [];
  const unmatchedSet = new Set<string>();
  const rows: ParsedImportRow[] = [];

  if (!matrix.length) return { rows, unmatchedHosts: [], warnings: ['Hoja vacía'] };

  // Detectar si la hoja usa el formato de tripletas con columnas "Día de revisión" (pueden haber varios bloques verticales)
  const blockHeaders: number[] = [];
  for (let r = 0; r < matrix.length; r++) {
    const row = (matrix[r] ?? []).map((c) => norm(c));
    if (row.some(isRevDateHeader)) blockHeaders.push(r);
  }

  if (blockHeaders.length > 0) {
    for (let b = 0; b < blockHeaders.length; b++) {
      const hRow = blockHeaders[b];
      const nextHRow = blockHeaders[b + 1] ?? matrix.length;
      const headers = (matrix[hRow] ?? []).map((c) => norm(c));
      let hostCol = headers.findIndex(isHostHeader);
      // En sub-bloques (ej. Flussonic) a veces la cabecera omite "Equipos IP" y empieza en la col 24 con Status/Comentarios/Día
      if (hostCol === -1) hostCol = 2;

      type Triplet = { mode: 'metrics' | 'status'; colA: number; colB: number; dateCol: number };
      const triplets: Triplet[] = [];
      for (let c = 0; c < headers.length; c++) {
        if (!isRevDateHeader(headers[c]) || c < 2) continue;
        const prev2 = headers[c - 2].toLowerCase();
        const prev1 = headers[c - 1].toLowerCase();
        if (prev2 === 'status' || prev1.includes('comentario')) {
          triplets.push({ mode: 'status', colA: c - 2, colB: c - 1, dateCol: c });
        } else {
          triplets.push({ mode: 'metrics', colA: c - 2, colB: c - 1, dateCol: c });
        }
      }

      for (let r = hRow + 1; r < nextHRow; r++) {
        const line = matrix[r] ?? [];
        const hostRaw = norm(line[hostCol]);
        if (!hostRaw) continue;
        const dev = byHost.get(hostRaw.toLowerCase());
        if (!dev) {
          unmatchedSet.add(hostRaw);
          continue;
        }

        for (const t of triplets) {
          const date = parseExcelDate(line[t.dateCol]);
          if (!date) continue;
          if (date > maxDate) {
            warnings.push(`Fecha futura omitida (${date} para ${dev.host})`);
            continue;
          }

          if (t.mode === 'status') {
            const st = parseStatusCell(line[t.colA]);
            const note = norm(line[t.colB]).slice(0, 300) || null;
            if (!st) continue;
            // La BD exige temperatura o uptime cuando status = 'ok'
            if (st === 'ok') continue;
            rows.push({
              device_id: dev.id,
              host: dev.host,
              report_date: date,
              status: st,
              temperature_c: null,
              temperatures: null,
              uptime_days: null,
              note,
            });
          } else {
            const statusFromTemp = parseStatusCell(line[t.colA]);
            const statusFromUptime = parseStatusCell(line[t.colB]);
            const { temperature_c, temperatures } = parseTempCell(line[t.colA]);
            const uptime_days = parseUptimeCell(line[t.colB]);
            const status = statusFromTemp ?? statusFromUptime ?? (temperature_c !== null || uptime_days !== null ? 'ok' : null);
            if (!status) continue;
            if (status === 'ok' && temperature_c === null && uptime_days === null) continue;
            rows.push({
              device_id: dev.id,
              host: dev.host,
              report_date: date,
              status,
              temperature_c,
              temperatures,
              uptime_days,
              note: null,
            });
          }
        }
      }
    }
    return { rows, unmatchedHosts: [...unmatchedSet], warnings };
  }

  // Buscar fila de encabezados en las primeras 10 filas
  let headerIdx = -1;
  let hostCol = -1;
  for (let r = 0; r < Math.min(10, matrix.length); r++) {
    const row = matrix[r] ?? [];
    const idx = row.findIndex((c) => isHostHeader(norm(c)));
    if (idx !== -1) {
      headerIdx = r;
      hostCol = idx;
      break;
    }
  }

  if (headerIdx === -1 || hostCol === -1) {
    return {
      rows,
      unmatchedHosts: [],
      warnings: ['No se encontró columna "IP" o "Host" en las primeras filas.'],
    };
  }

  const headers = (matrix[headerIdx] ?? []).map((h) => norm(h));

  // Detectar si hay columnas matriz (con fecha en el encabezado, ej: "Temp 2026-11-20", "Uptime 20/11/2026")
  type MatrixCol = { date: string; kind: 'temp' | 'uptime' };
  const matrixCols = new Map<number, MatrixCol>();
  for (let c = 0; c < headers.length; c++) {
    if (c === hostCol) continue;
    const h = headers[c];
    const date = parseExcelDate(h);
    if (!date) continue;
    const low = h.toLowerCase();
    if (/uptime|tiempo|up\b/.test(low)) matrixCols.set(c, { date, kind: 'uptime' });
    else if (/temp|°|º/.test(low) || !/uptime/.test(low)) matrixCols.set(c, { date, kind: 'temp' });
  }

  // Modo 1: Formato Matriz (equipos × días)
  if (matrixCols.size > 0) {
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const line = matrix[r] ?? [];
      const hostRaw = norm(line[hostCol]);
      if (!hostRaw) continue;
      const dev = byHost.get(hostRaw.toLowerCase());
      if (!dev) {
        unmatchedSet.add(hostRaw);
        continue;
      }

      const byDate = new Map<string, { tempRaw?: unknown; uptimeRaw?: unknown }>();
      for (const [colIdx, meta] of matrixCols.entries()) {
        const val = line[colIdx];
        if (val === undefined || val === null || norm(val) === '') continue;
        const entry = byDate.get(meta.date) ?? {};
        if (meta.kind === 'temp') entry.tempRaw = val;
        else entry.uptimeRaw = val;
        byDate.set(meta.date, entry);
      }

      for (const [date, vals] of byDate.entries()) {
        if (date > maxDate) {
          warnings.push(`Fecha futura omitida (${date} para ${dev.host})`);
          continue;
        }
        const statusFromTemp = parseStatusCell(vals.tempRaw);
        const statusFromUptime = parseStatusCell(vals.uptimeRaw);
        const { temperature_c, temperatures } = parseTempCell(vals.tempRaw);
        const uptime_days = parseUptimeCell(vals.uptimeRaw);
        const status = statusFromTemp ?? statusFromUptime ?? (temperature_c !== null || uptime_days !== null ? 'ok' : null);
        if (!status) continue;
        if (status === 'ok' && temperature_c === null && uptime_days === null) continue;

        rows.push({
          device_id: dev.id,
          host: dev.host,
          report_date: date,
          status,
          temperature_c,
          temperatures,
          uptime_days,
          note: null,
        });
      }
    }
    return { rows, unmatchedHosts: [...unmatchedSet], warnings };
  }

  // Modo 2: Formato Tabla plana (columna Fecha/Día + IP + Temp + Uptime + Estado + Nota)
  const findCol = (re: RegExp) => headers.findIndex((h) => re.test(h));
  const dateCol = findCol(/^(d[ií]a|fecha|date|report_date)$/i);
  const tempCol = findCol(/temp/i);
  const detailCol = findCol(/detalle.*temp|slots?/i);
  const uptimeCol = findCol(/uptime|d[ií]as\s*activo/i);
  const statusCol = findCol(/estado|status/i);
  const noteCol = findCol(/nota|observaci[oó]n|comment/i);

  if (dateCol === -1) {
    return {
      rows,
      unmatchedHosts: [],
      warnings: ['No se encontraron columnas de fecha (ni "Fecha"/"Día", ni encabezados tipo "Temp YYYY-MM-DD").'],
    };
  }

  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const line = matrix[r] ?? [];
    const hostRaw = norm(line[hostCol]);
    if (!hostRaw) continue;
    const dev = byHost.get(hostRaw.toLowerCase());
    if (!dev) {
      unmatchedSet.add(hostRaw);
      continue;
    }

    const date = parseExcelDate(line[dateCol]);
    if (!date) continue;
    if (date > maxDate) {
      warnings.push(`Fecha futura omitida (${date} para ${dev.host})`);
      continue;
    }

    const detailParsed = detailCol !== -1 ? parseTempCell(line[detailCol]) : { temperature_c: null, temperatures: null };
    const mainTempParsed = tempCol !== -1 ? parseTempCell(line[tempCol]) : { temperature_c: null, temperatures: null };
    const temperature_c = mainTempParsed.temperature_c ?? detailParsed.temperature_c;
    const temperatures = detailParsed.temperatures ?? mainTempParsed.temperatures;
    const uptime_days = uptimeCol !== -1 ? parseUptimeCell(line[uptimeCol]) : null;
    const explicitStatus = statusCol !== -1 ? parseStatusCell(line[statusCol]) : null;
    const status = explicitStatus ?? (temperature_c !== null || uptime_days !== null ? 'ok' : null);
    if (!status) continue;
    if (status === 'ok' && temperature_c === null && uptime_days === null) continue;

    const note = noteCol !== -1 ? norm(line[noteCol]).slice(0, 300) || null : null;

    rows.push({
      device_id: dev.id,
      host: dev.host,
      report_date: date,
      status,
      temperature_c,
      temperatures,
      uptime_days,
      note,
    });
  }

  return { rows, unmatchedHosts: [...unmatchedSet], warnings };
}
