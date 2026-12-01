import { apiSession } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { fetchAll } from '@/lib/db';
import { isDate } from '@/lib/dates';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!(await apiSession())) return new Response('unauthorized', { status: 401 });
  const q = new URL(req.url).searchParams;
  const from = q.get('from'), to = q.get('to');
  if (!isDate(from) || !isDate(to) || to < from || (+new Date(to) - +new Date(from)) / 864e5 > 70)
    return new Response('bad range', { status: 400 });
  const sb = await serverClient();
  const [devices, events, reports] = await Promise.all([
    sb.from('devices').select('id,plaza,device_type,label,host').order('plaza'),
    sb.from('calendar_events').select('*').lte('starts_on', to).gte('ends_on', from).order('starts_on'),
    fetchAll((a, b) => sb.from('reports')
      .select('device_id,report_date,status,temperature_c,temperatures,uptime_days,note,entered_by_name')
      .gte('report_date', from).lte('report_date', to).range(a, b)),
  ]);
  return Response.json({ devices: devices.data ?? [], events: events.data ?? [], reports }, { headers: { 'Cache-Control': 'no-store' } });
}
