'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { audit } from '@/lib/audit';
import { todayLocal } from '@/lib/dates';

const temp = z.number().min(-30).max(150);
const row = z.object({
  device_id: z.string().uuid(),
  status: z.enum(['ok', 'unreachable', 'error']),
  temperature_c: temp.nullable(),
  temperatures: z.record(z.string().regex(/^Slot[A-Z0-9]$/), temp).nullable(),
  uptime_days: z.number().min(0).max(20000).nullable(),
  note: z.string().trim().max(300).nullable(),
  raw_text: z.string().max(20000).nullable(),
});
const payload = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), rows: z.array(row).min(1).max(300) });

export async function saveCapture(input: unknown): Promise<{ ok?: boolean; saved?: number; error?: string }> {
  const s = await requireRole(['admin', 'master']);
  const p = payload.safeParse(input);
  if (!p.success) return { error: 'Datos inválidos: revisa que temperatura y uptime sean números' };
  const { date, rows } = p.data;
  if (date > todayLocal()) return { error: 'No se pueden capturar fechas futuras' };
  if (rows.some((r) => r.status === 'ok' && r.temperature_c === null && r.uptime_days === null))
    return { error: 'Hay equipos en "OK" sin temperatura ni uptime' };

  const sb = await serverClient();
  const { error } = await sb.from('reports').upsert(rows.map((r) => ({ ...r, report_date: date })), { onConflict: 'device_id,report_date' });
  if (error) return { error: 'No se pudo guardar. Revisa tu sesión y los datos.' };
  await audit(s, 'report_batch', 'report', undefined, { date, count: rows.length });
  revalidatePath('/reportes');
  return { ok: true, saved: rows.length };
}

export async function deleteCapture(deviceId: string, date: string) {
  await requireRole(['admin', 'master']);
  if (!/^[0-9a-f-]{36}$/.test(deviceId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const sb = await serverClient();
  await sb.from('reports').delete().eq('device_id', deviceId).eq('report_date', date); // el trigger deja el valor anterior en la bitácora
  revalidatePath('/reportes');
}
