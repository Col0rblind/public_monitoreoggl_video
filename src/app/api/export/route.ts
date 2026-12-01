import { apiSession } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { fetchAll } from '@/lib/db';
import { csvRow } from '@/lib/csv';
import { isDate, addDays } from '@/lib/dates';
import { audit } from '@/lib/audit';
import { TYPE_LABEL, STATUS_LABEL, type Device } from '@/lib/types';

export const dynamic = 'force-dynamic';

const temps = (t: Record<string, number> | null) =>
  t ? Object.entries(t).map(([k, v]) => `${k}=${v}°`).join(' ') : '';

export async function GET(req: Request) {
  const s = await apiSession();
  if (!s) return new Response('unauthorized', { status: 401 });
  const q = new URL(req.url).searchParams;
  const mode = q.get('mode'), date = q.get('date'), month = q.get('month'), fromQ = q.get('from'), toQ = q.get('to');

  let from: string, to: string, name: string;
  if (mode === 'day' && isDate(date)) { from = to = date; name = `reporte_${date}`; }
  else if (mode === 'month' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) {
    from = `${month}-01`;
    const last = new Date(Date.UTC(+month!.slice(0, 4), +month!.slice(5, 7), 0)).getUTCDate();
    to = `${month}-${String(last).padStart(2, '0')}`; name = `reporte_${month}`;
  } else if (mode === 'range' && isDate(fromQ) && isDate(toQ) && fromQ <= toQ) {
    from = fromQ; to = toQ; name = `reporte_${from}_a_${to}`;
  } else return new Response('bad request', { status: 400 });

  const sb = await serverClient();
  const { data: dv } = await sb.from('devices').select('id,plaza,device_type,label,host,vpn_id,active').order('plaza').order('host');
  const devices = (dv ?? []) as Device[];
  const rows = await fetchAll((a, b) => sb.from('reports')
    .select('device_id,report_date,status,temperature_c,temperatures,uptime_days,updated_at,entered_by_name,note')
    .gte('report_date', from).lte('report_date', to).order('report_date').range(a, b));

  const lines: string[] = [];
  if (mode === 'day') {
    lines.push(csvRow(['Plaza', 'Dispositivo', 'IP', 'Estado', 'Temperatura °C', 'Detalle temperaturas', 'Uptime (días)', 'Día', 'Capturó', 'Nota']));
    const byDev = new Map(rows.map((r) => [r.device_id, r]));
    for (const d of devices) {
      const r = byDev.get(d.id);
      lines.push(csvRow([d.plaza, TYPE_LABEL[d.device_type], d.host, r ? STATUS_LABEL[r.status] : 'Sin revisar',
        r?.temperature_c, temps(r?.temperatures ?? null), r?.uptime_days, date, r?.entered_by_name ?? '', r?.note ?? '']));
    }
  } else { // mes: matriz equipos × días, como el Excel actual
    const days: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    lines.push(csvRow(['Plaza', 'Dispositivo', 'IP', ...days.flatMap((d) => [`Temp ${d}`, `Uptime ${d}`])]));
    const idx = new Map(rows.map((r) => [r.device_id + r.report_date, r]));
    for (const d of devices) {
      lines.push(csvRow([d.plaza, TYPE_LABEL[d.device_type], d.host, ...days.flatMap((day) => {
        const r = idx.get(d.id + day);
        const t = r?.temperatures && Object.keys(r.temperatures).length > 1 ? temps(r.temperatures) : r?.temperature_c;
        return [t, r?.uptime_days];
      })]));
    }
  }
  await audit(s, 'export', 'report', undefined, { mode, from, to });
  return new Response('\uFEFF' + lines.join('\r\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"`, 'Cache-Control': 'no-store' },
  });
}
