import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { addDays, isDate, todayLocal } from '@/lib/dates';
import { STATUS_LABEL, TYPE_LABEL } from '@/lib/types';
import { Icon } from '@/components/Icon';
import ImportExcelModal from './ImportExcelModal';

export default async function Reportes({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const s = await requireRole(['usuario', 'admin', 'master']);
  const admin = s.role !== 'usuario';
  const sp = await searchParams;
  const today = todayLocal();
  const date = isDate(sp.date) ? sp.date : today;
  const weekAgo = addDays(today, -7);
  const sb = await serverClient();
  const [{ data: devices }, { data: reports }] = await Promise.all([
    sb.from('devices').select('id,plaza,device_type,host').order('plaza').order('host'),
    sb.from('reports').select('*').eq('report_date', date).limit(1000),
  ]);
  const by = new Map((reports ?? []).map((r) => [r.device_id, r]));
  return (
    <>
      <h1>Reportes</h1>
      <div className="card" style={{ marginBottom: 12 }}>
        <form className="row" method="get">
          <label>Día<input type="date" name="date" defaultValue={date} /></label><button>Ver</button>
          <a href={`/api/export?mode=day&date=${date}`}><button type="button" className="sec"><Icon name="download" /> Descargar día (CSV)</button></a>
          {admin && <ImportExcelModal devices={(devices ?? []).map((d) => ({ id: d.id, host: d.host, plaza: d.plaza }))} today={today} />}
        </form>
        <form className="row" action="/api/export" method="get" style={{ marginTop: 10 }}>
          <input type="hidden" name="mode" value="month" />
          <label>Mes<input type="month" name="month" defaultValue={date.slice(0, 7)} /></label>
          <button className="sec"><Icon name="download" /> Descargar mes (CSV, matriz)</button>
        </form>
        <form className="row" action="/api/export" method="get" style={{ marginTop: 10 }}>
          <input type="hidden" name="mode" value="range" />
          <label>Desde<input type="date" name="from" defaultValue={weekAgo} required /></label>
          <label>Hasta<input type="date" name="to" defaultValue={today} required /></label>
          <button className="sec"><Icon name="calendar" /> Descargar rango (CSV, matriz)</button>
        </form>
      </div>
      <div className="card tbl"><table>
        <thead><tr><th>Plaza</th><th>Tipo</th><th>IP</th><th>Estado</th><th>Temp °C</th><th>Uptime (d)</th><th>Capturó</th><th>Nota / texto</th></tr></thead>
        <tbody>{(devices ?? []).map((d) => {
          const r = by.get(d.id);
          return (<tr key={d.id}><td>{d.plaza}</td><td>{TYPE_LABEL[d.device_type]}</td><td>{d.host}</td>
            <td>{r ? <span className={`badge ${r.status === 'ok' ? 'b-ok' : 'b-bad'}`}>{STATUS_LABEL[r.status]}</span> : <span className="badge">Sin revisar</span>}</td>
            <td>{r?.temperatures && Object.keys(r.temperatures).length > 1 ? Object.entries(r.temperatures as Record<string, number>).map(([k, v]) => `${k}=${v}°`).join(' ') : r?.temperature_c ?? ''}</td>
            <td>{r?.uptime_days ?? ''}</td><td>{r?.entered_by_name ?? ''}</td>
            <td>{r?.note}{r?.raw_text ? <details><summary>texto pegado</summary><pre className="raw">{r.raw_text}</pre></details> : null}</td></tr>);
        })}</tbody></table></div>
    </>
  );
}
