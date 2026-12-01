'use client';
import { Fragment, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { parseStatus } from '@/lib/parsers';
import { TYPE_LABEL } from '@/lib/types';
import { deleteCapture, saveCapture } from './actions';

type Dev = { id: string; plaza: string; type: string; host: string; vpn: string };
type Ex = { status: string; temperature_c: number | null; temperatures: Record<string, number> | null; uptime_days: number | null; note: string | null; raw_text: string | null };
type Row = { status: string; temp: string; A: string; B: string; D: string; uptime: string; note: string; raw: string; open: boolean; touched: boolean; saved: boolean; msg: string };

const SLOTS = ['A', 'B', 'D'] as const;
const s2 = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
const toNum = (v: string): number | null | 'bad' => { const t = v.trim().replace(',', '.'); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? n : 'bad'; };

export default function CapturaClient({ date, today, devices, existing, previous }: {
  date: string; today: string; devices: Dev[]; existing: Record<string, Ex>; previous: Record<string, { date: string; temp: number | null; uptime: number | null }>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [plaza, setPlaza] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const [msg, setMsg] = useState('');
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(devices.map((d) => {
    const e = existing[d.id];
    return [d.id, { status: e?.status ?? '', temp: s2(e?.temperature_c), A: s2(e?.temperatures?.SlotA), B: s2(e?.temperatures?.SlotB), D: s2(e?.temperatures?.SlotD),
      uptime: s2(e?.uptime_days), note: e?.note ?? '', raw: e?.raw_text ?? '', open: false, touched: false, saved: !!e, msg: '' } as Row];
  })));

  const set = (id: string, patch: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch, touched: true, msg: '' } }));
  const dirty = Object.values(rows).filter((r) => r.touched).length;
  const plazas = [...new Set(devices.map((d) => d.plaza))];
  const shown = useMemo(() => devices.filter((d) => (!plaza || d.plaza === plaza) && (!onlyPending || !rows[d.id].saved)), [devices, plaza, onlyPending, rows]);
  const done = Object.values(rows).filter((r) => r.saved).length;

  function readText(d: Dev) {
    const r = rows[d.id], p = parseStatus(r.raw);
    const patch: Partial<Row> = {}; const found: string[] = [];
    if (p.uptime_days !== null) { patch.uptime = String(p.uptime_days); found.push(`uptime ${p.uptime_days} d`); }
    const slotVals = SLOTS.filter((k) => p.temperatures[`Slot${k}`] !== undefined);
    if (d.type === 'SEP48' && slotVals.length) { slotVals.forEach((k) => { patch[k] = String(p.temperatures[`Slot${k}`]); }); found.push(slotVals.map((k) => `${k}=${p.temperatures[`Slot${k}`]}°`).join(' ')); }
    else if (p.temperature_c !== null) { patch.temp = String(p.temperature_c); found.push(`temp ${p.temperature_c}°`); }
    if (!found.length) { setRows((x) => ({ ...x, [d.id]: { ...x[d.id], msg: 'No se reconoció temperatura ni uptime: captúralos a mano.' } })); return; }
    if (!r.status) patch.status = 'ok';
    set(d.id, patch); setRows((x) => ({ ...x, [d.id]: { ...x[d.id], msg: 'Leído → ' + found.join(' · ') + ' (verifica)' } }));
  }

  function save() {
    const out: unknown[] = []; const bad: string[] = [];
    for (const d of devices) {
      const r = rows[d.id]; if (!r.touched) continue;
      const slots = SLOTS.map((k) => [k, toNum(r[k])] as const);
      const t = toNum(r.temp), u = toNum(r.uptime);
      if (t === 'bad' || u === 'bad' || slots.some(([, v]) => v === 'bad')) { bad.push(`${d.plaza} ${d.host}`); continue; }
      const temps = Object.fromEntries(slots.filter(([, v]) => v !== null).map(([k, v]) => [`Slot${k}`, v as number]));
      const sep = d.type === 'SEP48';
      const vals = sep ? Object.values(temps) : t !== null ? [t] : [];
      const status = r.status || (vals.length || u !== null ? 'ok' : '');
      if (!status) continue;
      out.push({ device_id: d.id, status, temperature_c: vals.length ? Math.max(...vals) : null, temperatures: sep && vals.length ? temps : null,
        uptime_days: u as number | null, note: r.note.trim() || null, raw_text: r.raw.trim() || null });
    }
    if (bad.length) { setMsg('Número inválido en: ' + bad.join(', ')); return; }
    if (!out.length) { setMsg('No hay cambios que guardar'); return; }
    start(async () => {
      const res = await saveCapture({ date, rows: out });
      if (res.error) { setMsg(res.error); return; }
      setMsg(`✔ Guardados ${res.saved} equipo(s) del ${date}`);
      setRows((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.touched ? { ...v, touched: false, saved: true } : v])));
      router.refresh();
    });
  }

  const numStyle = { width: 62 } as const;
  return (
    <div className="grid">
      <div className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end', position: 'sticky', top: 0, zIndex: 5 }}>
        <label>Día de la revisión<input type="date" value={date} max={today} onChange={(e) => { if (!dirty || confirm('Hay cambios sin guardar. ¿Cambiar de día?')) router.push(`/captura?date=${e.target.value}`); }} /></label>
        <label>Plaza<select value={plaza} onChange={(e) => setPlaza(e.target.value)}><option value="">Todas</option>{plazas.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label style={{ display: 'flex', flexDirection: 'row', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />Solo pendientes</label>
        <b>{done}/{devices.length} capturados</b>
        <button onClick={save} disabled={pending || !dirty} style={{ marginLeft: 'auto' }}>{pending ? 'Guardando…' : `Guardar ${dirty ? dirty + ' cambio(s)' : ''}`}</button>
        {msg && <span className={msg.startsWith('✔') ? '' : 'err'} style={{ flexBasis: '100%' }}>{msg}</span>}
      </div>

      <div className="card tbl"><table>
        <thead><tr><th>Equipo</th><th>VPN</th><th>Estado</th><th>Temperatura °C</th><th>Uptime (días)</th><th>Anterior</th><th>Nota</th><th></th></tr></thead>
        <tbody>{shown.map((d) => {
          const r = rows[d.id], pv = previous[d.id], sep = d.type === 'SEP48';
          const up = toNum(r.uptime), warn = typeof up === 'number' && pv?.uptime != null && up < pv.uptime;
          return (<Fragment key={d.id}>
            <tr style={r.touched ? { background: 'rgba(76,154,255,.08)' } : undefined}>
              <td><b>{d.plaza}</b><br /><small className="mut">{TYPE_LABEL[d.type]} · {d.host}</small></td>
              <td><small>{d.vpn || <span className="err">sin asignar</span>}</small></td>
              <td><select value={r.status} onChange={(e) => set(d.id, { status: e.target.value })}>
                <option value="">—</option><option value="ok">OK</option><option value="unreachable">Sin conexión</option><option value="error">Con falla</option></select></td>
              <td>{sep ? <span style={{ display: 'flex', gap: 4 }}>{SLOTS.map((k) => <input key={k} style={numStyle} inputMode="decimal" placeholder={`Slot ${k}`} value={r[k]} onChange={(e) => set(d.id, { [k]: e.target.value } as Partial<Row>)} />)}</span>
                : <input style={numStyle} inputMode="decimal" placeholder="°C" value={r.temp} onChange={(e) => set(d.id, { temp: e.target.value })} />}</td>
              <td><input style={numStyle} inputMode="decimal" placeholder="días" value={r.uptime} onChange={(e) => set(d.id, { uptime: e.target.value })} />
                {warn && <div className="err" style={{ fontSize: 11 }}>↓ menor al anterior: ¿reinició?</div>}</td>
              <td><small className="mut">{pv ? `${pv.temp ?? '—'}° · ${pv.uptime ?? '—'} d (${pv.date.slice(5)})` : '—'}</small></td>
              <td><input placeholder="opcional" maxLength={300} value={r.note} onChange={(e) => set(d.id, { note: e.target.value })} /></td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button className="sec" onClick={() => setRows((x) => ({ ...x, [d.id]: { ...x[d.id], open: !x[d.id].open } }))}>Pegar texto</button>{' '}
                {r.saved && <button className="sec" title="Borrar captura" onClick={() => confirm('¿Borrar la captura de este equipo y día?') && start(async () => { await deleteCapture(d.id, date); setRows((x) => ({ ...x, [d.id]: { ...x[d.id], status: '', temp: '', A: '', B: '', D: '', uptime: '', note: '', raw: '', saved: false, touched: false } })); router.refresh(); })}>🗑</button>}
              </td>
            </tr>
            {r.open && (<tr><td colSpan={8}>
              <textarea rows={5} style={{ width: '100%' }} maxLength={20000} placeholder="Pega aquí el texto que muestra el equipo (se guarda como evidencia)…" value={r.raw} onChange={(e) => set(d.id, { raw: e.target.value })} />
              <button onClick={() => readText(d)}>Leer temperatura y uptime</button> {r.msg && <span className={r.msg.startsWith('Leído') ? '' : 'err'}>{r.msg}</span>}
            </td></tr>)}
          </Fragment>);
        })}</tbody></table></div>
      <p className="mut">Las claves nunca se capturan aquí. Cada cambio queda registrado con tu nombre; las correcciones y borrados guardan el valor anterior en la bitácora.</p>
    </div>
  );
}
