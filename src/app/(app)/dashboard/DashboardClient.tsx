'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STATUS_LABEL, TYPE_LABEL, type Device, type Report } from '@/lib/types';
import { evalTempRange } from '@/lib/temp-range';
import { Icon } from '@/components/Icon';

type Data = { devices: Device[]; reports: Report[]; today: string; serverTime: string };

export default function DashboardClient() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [plaza, setPlaza] = useState('');
  const [limit, setLimit] = useState(60);
  const [sel, setSel] = useState('');
  const [modal, setModal] = useState<
    | null
    | { kind: 'group'; title: string; items: { id: string; label: string; host: string; temp: number | null; tempOp: number | null; badge: string; level: 'alert' | 'warn' | 'bad' }[] }
    | { kind: 'device'; deviceId: string }
  >(null);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setModal(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal]);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/dashboard', { cache: 'no-store' });
      if (r.status === 401) { window.location.href = '/login'; return; }
      setData(await r.json()); setErr('');
    } catch { setErr('Sin conexión con el servidor'); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  const m = useMemo(() => {
    if (!data) return null;
    const devs = data.devices.filter((d) => !plaza || d.plaza === plaza);
    const ids = new Set(devs.map((d) => d.id));
    const byDev = new Map<string, Report[]>();
    for (const r of data.reports) if (ids.has(r.device_id)) (byDev.get(r.device_id) ?? byDev.set(r.device_id, []).get(r.device_id)!).push(r);
    const rows = devs.map((d) => {
      const h = (byDev.get(d.id) ?? []).sort((a, b) => a.report_date.localeCompare(b.report_date));
      const last = h[h.length - 1];
      // Reinicio = el uptime de hoy es menor al del día anterior revisado
      let reboots = 0;
      for (let i = 1; i < h.length; i++) {
        const a = h[i - 1].uptime_days, b = h[i].uptime_days;
        if (a != null && b != null && b < a) reboots++;
      }
      return { d, h, last, reboots };
    });
    const latestDate = rows.map((r) => r.last?.report_date ?? '').sort().pop() ?? '';
    const current = rows.filter((r) => r.last?.report_date === latestDate);
    return { rows, current, latestDate };
  }, [data, plaza]);

  if (err && !data) return <div className="err">{err}</div>;
  if (!data || !m) return <div className="mut">Cargando…</div>;

  const plazas = [...new Set(data.devices.map((d) => d.plaza))];
  const name = (d: Device) => `${d.plaza} · ${TYPE_LABEL[d.device_type] ?? d.device_type} ${d.host.split('.').slice(-1)}`;
  const fails = m.current.filter((r) => r.last!.status !== 'ok');
  const young = m.current.filter((r) => r.last!.status === 'ok' && (r.last!.uptime_days ?? 99) < 1);
  const hot = m.current.filter((r) => r.last!.temperature_c != null).sort((a, b) => b.last!.temperature_c! - a.last!.temperature_c!);
  const tempEvaluated = hot.map((r) => ({ ...r, tr: evalTempRange(r.last!.temperature_c, r.d.temp_op_c) }));
  const tempAlerts = tempEvaluated.filter((r) => r.tr.level === 'alert');
  const tempWarns = tempEvaluated.filter((r) => r.tr.level === 'warn');
  const hotTop = hot.slice(0, 10).map((r) => ({ n: name(r.d), t: r.last!.temperature_c }));
  const rebootTop = [...m.rows].filter((r) => r.reboots > 0).sort((a, b) => b.reboots - a.reboots).slice(0, 10).map((r) => ({ n: name(r.d), reinicios: r.reboots }));
  const overTemp = hot.filter((r) => r.last!.temperature_c! >= limit);
  const selRow = m.rows.find((r) => r.d.id === sel) ?? m.rows[0];
  const hist = (selRow?.h ?? []).map((r) => ({ f: r.report_date.slice(5), temp: r.temperature_c, uptime: r.uptime_days }));
  const unchecked = m.rows.filter((r) => !r.last || r.last.report_date !== m.latestDate);

  return (
    <div className="grid">
      <div className="card row" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <label>Plaza<select value={plaza} onChange={(e) => setPlaza(e.target.value)}><option value="">Todas</option>{plazas.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label>Alerta temp. ≥ °C<input type="number" value={limit} min={20} max={120} onChange={(e) => setLimit(+e.target.value || 60)} style={{ width: 80 }} /></label>
        <span className="mut" style={{ marginLeft: 'auto' }}>Última captura: <b>{m.latestDate || '—'}</b> · actualizado {new Date(data.serverTime).toLocaleTimeString()} {err && <span className="err">· {err}</span>}</span>
        <button className="sec" onClick={load}>Actualizar</button>
      </div>

      <div className="grid g4">
        <div className="card kpi"><b>{m.rows.length}</b><span>Equipos activos</span></div>
        <div className="card kpi"><b style={{ color: 'var(--ok)' }}>{m.current.length - fails.length}</b><span>Capturados OK</span></div>
        <div className="card kpi"><b style={{ color: fails.length ? 'var(--bad)' : undefined }}>{fails.length}</b><span>Con falla o sin conexión</span></div>
        <div className="card kpi"><b style={{ color: young.length ? 'var(--warn)' : undefined }}>{young.length}</b><span>Uptime &lt; 1 día</span></div>
        <div
          className="card kpi"
          style={{ cursor: 'pointer' }}
          title="Clic para ver detalle e histórico"
          onClick={() => hot[0] && (setSel(hot[0].d.id), setModal({ kind: 'device', deviceId: hot[0].d.id }))}
        >
          <b>{hot[0]?.last!.temperature_c ?? '—'}°</b><span>Temp. más alta {hot[0] ? `(${name(hot[0].d)})` : ''}</span>
        </div>
        <div
          className="card kpi"
          style={{ cursor: 'pointer' }}
          title="Clic para ver equipos en alarma"
          onClick={() => setModal({
            kind: 'group',
            title: 'Equipos en ALARMA (+15°C o más sobre rango)',
            items: tempAlerts.map((r) => ({ id: r.d.id, label: name(r.d), host: r.d.host, temp: r.last!.temperature_c, tempOp: r.d.temp_op_c ?? null, badge: r.tr.label, level: 'alert' })),
          })}
        >
          <b style={{ color: tempAlerts.length ? 'var(--bad)' : undefined }}>{tempAlerts.length}</b><span>Alarma (+15° sobre rango)</span>
        </div>
        <div
          className="card kpi"
          style={{ cursor: 'pointer' }}
          title="Clic para ver equipos en advertencia"
          onClick={() => setModal({
            kind: 'group',
            title: 'Equipos en ADVERTENCIA (+5°C a +14.9°C)',
            items: tempWarns.map((r) => ({ id: r.d.id, label: name(r.d), host: r.d.host, temp: r.last!.temperature_c, tempOp: r.d.temp_op_c ?? null, badge: r.tr.label, level: 'warn' })),
          })}
        >
          <b style={{ color: tempWarns.length ? 'var(--warn)' : undefined }}>{tempWarns.length}</b><span>Advertencia (+5° a +14°)</span>
        </div>
        <div
          className="card kpi"
          style={{ cursor: 'pointer' }}
          title="Clic para ver equipos sobre límite general"
          onClick={() => setModal({
            kind: 'group',
            title: `Equipos sobre ${limit}°C (límite general)`,
            items: overTemp.map((r) => ({ id: r.d.id, label: name(r.d), host: r.d.host, temp: r.last!.temperature_c, tempOp: r.d.temp_op_c ?? null, badge: `${r.last!.temperature_c}°C`, level: 'bad' })),
          })}
        >
          <b style={{ color: overTemp.length ? 'var(--bad)' : undefined }}>{overTemp.length}</b><span>Sobre {limit}°C (general)</span>
        </div>
      </div>

      {tempAlerts.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--bad)', borderWidth: 2 }}>
          <h2 className="err" style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="alert" /> Alarma de temperatura (+15°C o más sobre rango de operación)</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {tempAlerts.map((r) => (
              <li
                key={r.d.id}
                style={{ cursor: 'pointer', padding: '2px 0' }}
                onClick={() => { setSel(r.d.id); setModal({ kind: 'device', deviceId: r.d.id }); }}
              >
                <b>{name(r.d)}</b> ({r.d.host}) — <span className="badge b-bad">{r.last!.temperature_c}°C</span> · {r.tr.label} <span className="mut">(ver histórico →)</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(tempWarns.length > 0 || fails.length > 0 || unchecked.length > 0) && (
        <div className="card"><h2>Alertas y advertencias</h2><ul style={{ margin: 0, paddingLeft: 18 }}>
          {tempWarns.map((r) => (
            <li
              key={`w-${r.d.id}`}
              style={{ cursor: 'pointer', padding: '2px 0' }}
              onClick={() => { setSel(r.d.id); setModal({ kind: 'device', deviceId: r.d.id }); }}
            >
              <b>{name(r.d)}</b> — <span className="badge b-warn">{r.last!.temperature_c}°C</span> · {r.tr.label} <span className="mut">(ver histórico →)</span>
            </li>
          ))}
          {fails.map((r) => <li key={r.d.id}><b>{name(r.d)}</b> — <span className="err">{STATUS_LABEL[r.last!.status]}</span> {r.last!.note}</li>)}
          {unchecked.map((r) => <li key={r.d.id}><b>{name(r.d)}</b> — sin captura en la última fecha</li>)}
        </ul></div>
      )}

      <div className="grid g2">
        <div className="card"><h2>Reiniciados (uptime &lt; 1 día)</h2>
          {young.length === 0 ? <span className="mut" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Icon name="check" /> Ninguno</span> : <table><thead><tr><th>Equipo</th><th>IP</th><th>Uptime</th></tr></thead><tbody>
            {young.map((r) => <tr key={r.d.id}><td>{name(r.d)}</td><td>{r.d.host}</td><td>{r.last!.uptime_days} d</td></tr>)}</tbody></table>}
        </div>
        <div className="card"><h2>Frecuencia de reinicios (últimos ~35 días)</h2>
          {rebootTop.length === 0 ? <span className="mut">Sin reinicios detectados</span> :
            <ResponsiveContainer width="100%" height={Math.max(160, rebootTop.length * 28)}><BarChart data={rebootTop} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis type="number" allowDecimals={false} /><YAxis type="category" dataKey="n" width={170} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="reinicios" fill="#f5a623" /></BarChart></ResponsiveContainer>}
        </div>
        <div className="card"><h2>Temperaturas más altas (última revisión)</h2>
          <ResponsiveContainer width="100%" height={Math.max(160, hotTop.length * 28)}><BarChart data={hotTop} layout="vertical" margin={{ left: 20 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis type="number" domain={[0, 'dataMax + 5']} /><YAxis type="category" dataKey="n" width={170} tick={{ fontSize: 11 }} /><Tooltip />
            <ReferenceLine x={limit} stroke="#e5484d" strokeDasharray="4 4" /><Bar dataKey="t" name="°C" fill="#4c9aff" /></BarChart></ResponsiveContainer>
        </div>
        <div className="card"><h2>Histórico por equipo</h2>
          <select value={selRow?.d.id ?? ''} onChange={(e) => setSel(e.target.value)} style={{ marginBottom: 8 }}>{m.rows.map((r) => <option key={r.d.id} value={r.d.id}>{name(r.d)} ({r.d.host})</option>)}</select>
          <ResponsiveContainer width="100%" height={220}><LineChart data={hist}><CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="f" tick={{ fontSize: 11 }} />
            <YAxis yAxisId="t" domain={['auto', 'auto']} /><YAxis yAxisId="u" orientation="right" /><Tooltip />
            <Line yAxisId="t" dataKey="temp" name="Temp °C" stroke="#e5484d" dot={false} connectNulls /><Line yAxisId="u" dataKey="uptime" name="Uptime (d)" stroke="#2ea44f" dot={false} connectNulls /></LineChart></ResponsiveContainer>
        </div>
      </div>

      {modal && (() => {
        const modalDev = modal.kind === 'device' ? m.rows.find((r) => r.d.id === modal.deviceId) : null;
        return (
          <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
            <div className="modal-card" style={{ width: 'min(760px, 100%)' }} role="dialog" aria-modal="true">
              <div className="modal-head">
                <h2>{modal.kind === 'group' ? modal.title : modalDev ? `${name(modalDev.d)} · ${modalDev.d.host}` : 'Histórico de equipo'}</h2>
                <button type="button" className="sec" onClick={() => setModal(null)}>Cerrar</button>
              </div>

              {modal.kind === 'group' && (
                modal.items.length === 0 ? (
                  <p className="mut" style={{ margin: 0 }}>No hay equipos en esta categoría en la última revisión.</p>
                ) : (
                  <div className="tbl">
                    <table>
                      <thead><tr><th>Equipo</th><th>IP / Host</th><th>Temp. actual</th><th>Rango op.</th><th>Detalle</th><th></th></tr></thead>
                      <tbody>
                        {modal.items.map((it) => (
                          <tr key={it.id}>
                            <td>{it.label}</td>
                            <td>{it.host}</td>
                            <td><b>{it.temp ?? '—'}°C</b></td>
                            <td>{it.tempOp != null ? `${it.tempOp}°C` : 'Sin rango'}</td>
                            <td><span className={`badge ${it.level === 'warn' ? 'b-warn' : 'b-bad'}`}>{it.badge}</span></td>
                            <td><button type="button" className="sec" onClick={() => { setSel(it.id); setModal({ kind: 'device', deviceId: it.id }); }}>Ver histórico</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {modal.kind === 'device' && modalDev && (
                <div className="grid" style={{ gap: 10 }}>
                  <div className="mut" style={{ fontSize: 13 }}>
                    Plaza: <b>{modalDev.d.plaza}</b> · Tipo: <b>{TYPE_LABEL[modalDev.d.device_type] ?? modalDev.d.device_type}</b> · Temp. operación:{' '}
                    <b>{modalDev.d.temp_op_c != null ? `${modalDev.d.temp_op_c}°C (+5° OK / +10° Adv / +15° Alarma)` : 'Sin rango asignado'}</b> · Reinicios (35d): <b>{modalDev.reboots}</b>
                  </div>
                  <div className="tbl" style={{ maxHeight: 320 }}>
                    <table>
                      <thead><tr><th>Fecha</th><th>Estado</th><th>Temp °C</th><th>Evaluación</th><th>Uptime (d)</th><th>Nota</th></tr></thead>
                      <tbody>
                        {[...modalDev.h].reverse().map((r) => {
                          const ev = evalTempRange(r.temperature_c, modalDev.d.temp_op_c);
                          const badgeCls = ev.level === 'alert' ? 'b-bad' : ev.level === 'warn' ? 'b-warn' : ev.level === 'ok' ? 'b-ok' : '';
                          return (
                            <tr key={r.report_date}>
                              <td>{r.report_date}</td>
                              <td><span className={`badge ${r.status === 'ok' ? 'b-ok' : 'b-bad'}`}>{STATUS_LABEL[r.status] ?? r.status}</span></td>
                              <td><b>{r.temperature_c ?? '—'}°</b></td>
                              <td>{ev.level !== 'none' ? <span className={`badge ${badgeCls}`}>{ev.label}</span> : <span className="mut">—</span>}</td>
                              <td>{r.uptime_days ?? '—'}</td>
                              <td><small className="mut">{r.note ?? ''}</small></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
