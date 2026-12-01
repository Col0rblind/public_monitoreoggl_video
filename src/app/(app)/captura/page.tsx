import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { addDays, isDate, todayLocal } from '@/lib/dates';
import CapturaClient from './CapturaClient';

export default async function Captura({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireRole(['admin', 'master']);
  const sp = await searchParams;
  const today = todayLocal();
  const date = isDate(sp.date) && sp.date <= today ? sp.date : today;
  const sb = await serverClient();
  const [{ data: devices }, { data: vpns }, { data: cur }, { data: prev }] = await Promise.all([
    sb.from('devices').select('id,plaza,device_type,host,vpn_id').eq('active', true).order('plaza').order('host').limit(500),
    sb.from('vpns').select('id,name'),
    sb.from('reports').select('device_id,status,temperature_c,temperatures,uptime_days,note,raw_text').eq('report_date', date).limit(1000),
    sb.from('reports').select('device_id,report_date,temperature_c,uptime_days').gte('report_date', addDays(date, -10)).lt('report_date', date).order('report_date').limit(2000),
  ]);
  const vpn = new Map((vpns ?? []).map((v) => [v.id, v.name]));
  const last: Record<string, { date: string; temp: number | null; uptime: number | null }> = {};
  for (const r of prev ?? []) last[r.device_id] = { date: r.report_date, temp: r.temperature_c, uptime: r.uptime_days };
  return (
    <>
      <h1>Captura diaria</h1>
      <CapturaClient
        date={date} today={today}
        devices={(devices ?? []).map((d) => ({ id: d.id, plaza: d.plaza, type: d.device_type, host: d.host, vpn: d.vpn_id ? vpn.get(d.vpn_id) ?? '' : '' }))}
        existing={Object.fromEntries((cur ?? []).map((r) => [r.device_id, r]))}
        previous={last}
      />
    </>
  );
}
