'use client';
import { useActionState, useCallback, useEffect, useMemo, useState } from 'react';
import { STATUS_LABEL, TYPE_LABEL, type CalEvent, type Device, type Report } from '@/lib/types';
import { addDays, ymd } from '@/lib/dates';
import { createEvent, deleteEvent } from './actions';

type View = 'month' | 'week' | 'day';
const DOW = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const KIND_COLOR: Record<string, string> = { incidente: '#e5484d', mantenimiento: '#8e4ec6', nota: '#4c9aff' };

const mondayOf = (iso: string) => { const d = new Date(iso + 'T12:00:00'); return addDays(iso, -((d.getDay() + 6) % 7)); };

export default function CalendarClient({ canEdit }: { canEdit: boolean }) {
  const todayIso = ymd(new Date());
  const [view, setView] = useState<View>('month');
  const [cursor, setCursor] = useState(todayIso);
  const [sel, setSel] = useState(todayIso);
  const [f, setF] = useState({ plaza: '', type: '', status: '', kind: '', q: '' });
  const [data, setData] = useState<{ devices: Device[]; reports: Report[]; events: CalEvent[] }>({ devices: [], reports: [], events: [] });
  const [st, action, pending] = useActionState<{ error?: string } | null, FormData>(createEvent, null);

  // Rango visible
  const range = useMemo(() => {
    if (view === 'day') return { from: cursor, to: cursor, days: [cursor] };
    if (view === 'week') { const m = mondayOf(cursor); return { from: m, to: addDays(m, 6), days: Array.from({ length: 7 }, (_, i) => addDays(m, i)) }; }
    const first = cursor.slice(0, 8) + '01', start = mondayOf(first);
    return { from: start, to: addDays(start, 41), days: Array.from({ length: 42 }, (_, i) => addDays(start, i)) };
  }, [view, cursor]);

  const load = useCallback(async () => {
    const r = await fetch(`/api/calendar?from=${range.from}&to=${range.to}`, { cache: 'no-store' });
    if (r.status === 401) { window.location.href = '/login'; return; }
    if (r.ok) setData(await r.json());
  }, [range.from, range.to]);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  useEffect(() => { if (st && !st.error) load(); }, [st, load]);

  const devMap = useMemo(() => new Map(data.devices.map((d) => [d.id, d])), [data.devices]);
  const plazas = [...new Set(data.devices.map((d) => d.plaza))];

  // Filtros
  const reports = data.reports.filter((r) => {
    const d = devMap.get(r.device_id); if (!d) return false;
    if (f.plaza && d.plaza !== f.plaza) return false;
    if (f.type && d.device_type !== f.type) return false;
    if (f.status && (f.status === 'fail' ? r.status === 'ok' : r.status !== f.status)) return false;
    if (f.q && !`${d.plaza} ${d.host} ${d.label}`.toLowerCase().includes(f.q.toLowerCase())) return false;
    return !f.kind; // si filtras por tipo de evento, ocultamos revisiones
  });
  const events = data.events.filter((e) =>
    (!f.kind || e.kind === f.kind) && (!f.plaza || e.plaza === f.plaza) &&
    (!f.q || `${e.title} ${e.description ?? ''} ${e.plaza ?? ''}`.toLowerCase().includes(f.q.toLowerCase())) &&
    !f.status && !f.type);

  const repOn = (day: string) => reports.filter((r) => r.report_date === day);
  const evOn = (day: string) => events.filter((e) => e.starts_on <= day && e.ends_on >= day);

  const move = (n: number) => {
    const d = new Date(cursor + 'T12:00:00');
    if (view === 'month') d.setMonth(d.getMonth() + n); else d.setDate(d.getDate() + n * (view === 'week' ? 7 : 1));
    setCursor(ymd(d));
  };
  const title = new Date(cursor + 'T12:00:00').toLocaleDateString('es-MX', view === 'month' ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long', year: 'numeric' });
  const selRep = repOn(sel), selEv = evOn(sel);

  return (
    <div className="grid">
      <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="sec" onClick={() => move(-1)}>‹</button>
        <button className="sec" onClick={() => { setCursor(todayIso); setSel(todayIso); }}>Hoy</button>
        <button className="sec" onClick={() => move(1)}>›</button>
        <b style={{ textTransform: 'capitalize', margin: '0 8px' }}>{title}</b>
        <div className="tabs" style={{ margin: 0 }}>{(['month', 'week', 'day'] as View[]).map((v) =>
          <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{{ month: 'Mes', week: 'Semana', day: 'Día' }[v]}</button>)}</div>
      </div>

      <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select value={f.plaza} onChange={(e) => setF({ ...f, plaza: e.target.value })}><option value="">Todas las plazas</option>{plazas.map((p) => <option key={p}>{p}</option>)}</select>
        <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">Todos los equipos</option>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Todos los estados</option><option value="ok">Solo OK</option><option value="fail">Solo con falla</option></select>
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="">Revisiones + eventos</option><option value="incidente">Incidentes</option><option value="mantenimiento">Mantenimientos</option><option value="nota">Notas</option></select>
        <input placeholder="Buscar IP, plaza, texto…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <button className="sec" onClick={() => setF({ plaza: '', type: '', status: '', kind: '', q: '' })}>Limpiar</button>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(280px,1fr)', alignItems: 'start' }}>
        <div>
          {view === 'day' ? <DayList day={cursor} reps={repOn(cursor)} evs={evOn(cursor)} devMap={devMap} /> : (
            <div className="cal">
              {view === 'month' || view === 'week' ? DOW.map((d) => <div className="h" key={d}>{d}</div>) : null}
              {range.days.map((day) => {
                const rs = repOn(day), es = evOn(day), bad = rs.filter((r) => r.status !== 'ok').length;
                const hot = Math.max(0, ...rs.map((r) => r.temperature_c ?? 0));
                const inMonth = view !== 'month' || day.slice(0, 7) === cursor.slice(0, 7);
                return (
                  <div key={day} className={`d ${inMonth ? '' : 'out'} ${day === todayIso ? 'today' : ''} ${day === sel ? 'sel' : ''}`} style={view === 'week' ? { minHeight: 220 } : undefined} onClick={() => setSel(day)}>
                    <b>{+day.slice(8)}</b>
                    {rs.length > 0 && <span className="chip" style={{ background: 'var(--ok)' }}>✔ {rs.length - bad} OK</span>}
                    {bad > 0 && <span className="chip" style={{ background: 'var(--bad)' }}>✖ {bad} falla(s)</span>}
                    {hot > 0 && <span className="chip" style={{ background: '#6b7280' }}>🌡 máx {hot}°</span>}
                    {es.slice(0, view === 'week' ? 8 : 2).map((e) => <span key={e.id} className="chip" style={{ background: KIND_COLOR[e.kind] }}>{e.title}</span>)}
                    {es.length > 2 && view === 'month' && <span className="mut" style={{ fontSize: 11 }}>+{es.length - 2} más</span>}
                  </div>);
              })}
            </div>)}
        </div>

        <div className="card">
          <h2>{new Date(sel + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          {selEv.map((e) => (
            <div key={e.id} style={{ borderLeft: `4px solid ${KIND_COLOR[e.kind]}`, paddingLeft: 8, margin: '6px 0' }}>
              <b>{e.title}</b> <span className="mut">({e.kind}{e.plaza ? ` · ${e.plaza}` : ''})</span>
              {e.description && <div className="mut" style={{ whiteSpace: 'pre-wrap' }}>{e.description}</div>}
              {canEdit && <button className="sec" style={{ padding: '1px 6px' }} onClick={async () => { if (confirm('¿Eliminar evento?')) { await deleteEvent(e.id); load(); } }}>Eliminar</button>}
            </div>))}
          {selRep.length === 0 ? <p className="mut">Sin revisiones este día.</p> : (
            <table><thead><tr><th>Equipo</th><th>Estado</th><th>°C</th><th>Up</th></tr></thead><tbody>
              {selRep.map((r) => { const d = devMap.get(r.device_id)!; return (
                <tr key={r.device_id}><td>{d.plaza}<br /><small className="mut">{TYPE_LABEL[d.device_type]} {d.host}</small></td>
                  <td><span className={`badge ${r.status === 'ok' ? 'b-ok' : 'b-bad'}`}>{STATUS_LABEL[r.status]}</span></td><td>{r.temperature_c ?? ''}</td><td>{r.uptime_days ?? ''}</td></tr>); })}
            </tbody></table>)}
          {canEdit && (
            <form action={action} className="grid" style={{ marginTop: 12, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
              <h2>Nuevo evento</h2>
              <input name="title" placeholder="Título" required maxLength={120} />
              <select name="kind"><option value="incidente">Incidente</option><option value="mantenimiento">Mantenimiento</option><option value="nota">Nota</option></select>
              <div style={{ display: 'flex', gap: 6 }}><input type="date" name="starts_on" defaultValue={sel} key={'s' + sel} required /><input type="date" name="ends_on" defaultValue={sel} key={'e' + sel} required /></div>
              <select name="plaza"><option value="">Sin plaza</option>{plazas.map((p) => <option key={p}>{p}</option>)}</select>
              <textarea name="description" placeholder="Detalle / acciones realizadas" maxLength={2000} rows={3} />
              {st?.error && <div className="err">{st.error}</div>}
              <button disabled={pending}>Guardar evento</button>
            </form>)}
        </div>
      </div>
    </div>
  );
}

function DayList({ day, reps, evs, devMap }: { day: string; reps: Report[]; evs: CalEvent[]; devMap: Map<string, Device> }) {
  return (
    <div className="card"><h2>{day}</h2>
      {evs.map((e) => <div key={e.id} className="chip" style={{ background: KIND_COLOR[e.kind], padding: 6, fontSize: 13 }}>{e.title}</div>)}
      <table><thead><tr><th>Plaza</th><th>Tipo</th><th>IP</th><th>Estado</th><th>°C</th><th>Uptime</th></tr></thead><tbody>
        {reps.map((r) => { const d = devMap.get(r.device_id)!; return (<tr key={r.device_id}><td>{d.plaza}</td><td>{TYPE_LABEL[d.device_type]}</td><td>{d.host}</td>
          <td><span className={`badge ${r.status === 'ok' ? 'b-ok' : 'b-bad'}`}>{STATUS_LABEL[r.status]}</span></td><td>{r.temperature_c ?? ''}</td><td>{r.uptime_days ?? ''}</td></tr>); })}
      </tbody></table></div>
  );
}
