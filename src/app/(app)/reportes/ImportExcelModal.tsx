'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import * as XLSX from 'xlsx';
import { parseSheetRows, type ImportDeviceRef, type ParsedImportRow } from '@/lib/excel-import';
import { Icon } from '@/components/Icon';
import { importReports } from './actions';

export default function ImportExcelModal({ devices, today }: { devices: ImportDeviceRef[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [sheets, setSheets] = useState<{ name: string; matrix: unknown[][] }[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('__ALL__');
  const [fileName, setFileName] = useState('');
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({});
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const parsed = useMemo(() => {
    const isIgnoredSheet = (name: string) => /bitacora|cabecera/i.test(name);
    const target = selectedSheet === '__ALL__'
      ? sheets.filter((s) => !isIgnoredSheet(s.name))
      : sheets.filter((s) => s.name === selectedSheet);
    const allRows: ParsedImportRow[] = [];
    const unmatched = new Set<string>();
    const warnings: string[] = [];
    for (const sh of target) {
      const res = parseSheetRows(sh.matrix, devices, today);
      allRows.push(...res.rows);
      res.unmatchedHosts.forEach((h) => unmatched.add(h));
      res.warnings.forEach((w) => warnings.push(`${sh.name}: ${w}`));
    }
    const dedup = new Map<string, ParsedImportRow>();
    for (const r of allRows) dedup.set(`${r.device_id}:${r.report_date}`, r);
    const rows = [...dedup.values()].sort((a, b) => a.report_date.localeCompare(b.report_date));
    const dates = [...new Set(rows.map((r) => r.report_date))].sort();
    return { rows, unmatched: [...unmatched], warnings, from: dates[0], to: dates[dates.length - 1] };
  }, [sheets, selectedSheet, devices, today]);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    setMsg({});
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    try {
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const loaded = wb.SheetNames.map((name) => ({
        name,
        matrix: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '' }),
      }));
      setSheets(loaded);
      setSelectedSheet('__ALL__');
    } catch {
      setSheets([]);
      setMsg({ err: 'No se pudo leer el archivo. Verifica que sea .xlsx, .xls o .csv válido.' });
    }
  }

  function onImport() {
    if (!parsed.rows.length) return;
    setMsg({});
    startTransition(async () => {
      const payload = parsed.rows.map(({ host: _h, ...rest }) => rest);
      const res = await importReports(payload);
      if (res.error) setMsg({ err: res.error });
      else setMsg({ ok: `Se importaron ${res.saved} registros correctamente.` });
    });
  }

  return (
    <>
      <button type="button" className="sec" onClick={() => { setOpen(true); setMsg({}); }}><Icon name="upload" /> Importar Excel / CSV</button>
      {open && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="modal-card" style={{ width: 'min(760px, 100%)' }} role="dialog" aria-modal="true" aria-label="Importar Excel">
            <div className="modal-head">
              <h2>Importar reportes desde Excel / CSV</h2>
              <button type="button" className="sec" onClick={() => setOpen(false)}>Cerrar</button>
            </div>

            <div className="grid" style={{ gap: 10 }}>
              <p className="mut" style={{ margin: 0, fontSize: 12 }}>
                Acepta formato <b>Matriz</b> (IP + columnas <code>Temp YYYY-MM-DD</code> / <code>Uptime YYYY-MM-DD</code>) o formato <b>Tabla</b> (columnas <code>Fecha</code>, <code>IP</code>, <code>Temp</code>, <code>Uptime</code>, <code>Estado</code>, <code>Nota</code>). Se empareja por la IP/Host del equipo.
              </p>

              <div className="row" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
                <label>Archivo (.xlsx, .xls, .csv)
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={onFile} />
                </label>
                {sheets.length > 1 && (
                  <label>Hoja
                    <select value={selectedSheet} onChange={(e) => setSelectedSheet(e.target.value)}>
                      <option value="__ALL__">Todas las hojas ({sheets.length})</option>
                      {sheets.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                    </select>
                  </label>
                )}
              </div>

              {fileName && sheets.length > 0 && (
                <div className="card" style={{ display: 'grid', gap: 8 }}>
                  <div>
                    <b>{parsed.rows.length}</b> registros listos para importar
                    {parsed.from && parsed.to && <span className="mut"> · del {parsed.from} al {parsed.to}</span>}
                  </div>

                  {parsed.unmatched.length > 0 && (
                    <div className="err" style={{ fontSize: 12 }}>
                      Equipos no encontrados en el sistema (se omiten): {parsed.unmatched.slice(0, 10).join(', ')}
                      {parsed.unmatched.length > 10 && ` (+${parsed.unmatched.length - 10} más)`}
                    </div>
                  )}

                  {parsed.warnings.length > 0 && parsed.rows.length === 0 && (
                    <div className="mut" style={{ fontSize: 12 }}>{parsed.warnings.slice(0, 4).join(' | ')}</div>
                  )}

                  {parsed.rows.length > 0 && (
                    <div className="tbl" style={{ maxHeight: 220 }}>
                      <table>
                        <thead><tr><th>Fecha</th><th>IP / Host</th><th>Estado</th><th>Temp °C</th><th>Uptime (d)</th></tr></thead>
                        <tbody>
                          {parsed.rows.slice(0, 12).map((r) => (
                            <tr key={`${r.device_id}:${r.report_date}`}>
                              <td>{r.report_date}</td>
                              <td>{r.host}</td>
                              <td>{r.status}</td>
                              <td>{r.temperature_c ?? '—'}</td>
                              <td>{r.uptime_days ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {parsed.rows.length > 12 && <div className="mut" style={{ fontSize: 12, paddingTop: 6 }}>Mostrando 12 de {parsed.rows.length} registros…</div>}
                    </div>
                  )}
                </div>
              )}

              {msg.err && <div className="err">{msg.err}</div>}
              {msg.ok && <div style={{ color: 'var(--ok)', fontWeight: 600 }}>{msg.ok}</div>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="sec" onClick={() => setOpen(false)}>Cerrar</button>
                <button type="button" disabled={pending || parsed.rows.length === 0} onClick={onImport}>
                  {pending ? 'Importando…' : `Importar ${parsed.rows.length} registros`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
