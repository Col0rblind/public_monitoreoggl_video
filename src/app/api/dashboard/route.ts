import { apiSession } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { fetchAll } from '@/lib/db';
import { addDays, todayLocal } from '@/lib/dates';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await apiSession())) return new Response('unauthorized', { status: 401 });
  const sb = await serverClient();
  const today = todayLocal();
  const [devices, reports] = await Promise.all([
    sb.from('devices').select('id,plaza,device_type,label,host,active,temp_op_c').eq('active', true).order('plaza'),
    fetchAll((a, b) => sb.from('reports')
      .select('device_id,report_date,status,temperature_c,temperatures,uptime_days,note,entered_by_name')
      .gte('report_date', addDays(today, -35)).order('report_date').range(a, b)),
  ]);
  return Response.json({ devices: devices.data ?? [], reports, today, serverTime: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } });
}
