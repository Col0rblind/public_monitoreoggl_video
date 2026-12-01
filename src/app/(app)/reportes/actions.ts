'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { audit } from '@/lib/audit';
import { todayLocal } from '@/lib/dates';

const temp = z.number().min(-30).max(150);
const importRowSchema = z.object({
  device_id: z.string().uuid(),
  report_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['ok', 'unreachable', 'error']),
  temperature_c: temp.nullable(),
  temperatures: z.record(z.string().regex(/^Slot[A-Z0-9]$/), temp).nullable(),
  uptime_days: z.number().min(0).max(20000).nullable(),
  note: z.string().trim().max(300).nullable(),
});

const payloadSchema = z.array(importRowSchema).min(1).max(5000);

export async function importReports(input: unknown): Promise<{ ok?: boolean; saved?: number; error?: string }> {
  const s = await requireRole(['admin', 'master']);
  const p = payloadSchema.safeParse(input);
  if (!p.success) return { error: 'Formato de datos inválido en el archivo.' };

  const today = todayLocal();
  const dedup = new Map<string, z.infer<typeof importRowSchema>>();
  for (const r of p.data) {
    if (r.report_date > today) return { error: `Fecha futura no permitida: ${r.report_date}` };
    if (r.status === 'ok' && r.temperature_c === null && r.uptime_days === null) {
      return { error: `Hay registros en "OK" sin temperatura ni uptime (${r.report_date})` };
    }
    dedup.set(`${r.device_id}:${r.report_date}`, r);
  }

  const rows = [...dedup.values()];
  const sb = await serverClient();
  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    const { error } = await sb.from('reports').upsert(slice, { onConflict: 'device_id,report_date' });
    if (error) return { error: `Error al guardar en base de datos: ${error.message}` };
  }

  const dates = [...new Set(rows.map((r) => r.report_date))].sort();
  await audit(s, 'report_import', 'report', undefined, {
    count: rows.length,
    from: dates[0],
    to: dates[dates.length - 1],
  });
  revalidatePath('/reportes');
  revalidatePath('/dashboard');
  revalidatePath('/calendar');
  return { ok: true, saved: rows.length };
}
