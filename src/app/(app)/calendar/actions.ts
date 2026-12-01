'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { audit } from '@/lib/audit';

const ev = z.object({
  kind: z.enum(['incidente', 'mantenimiento', 'nota']),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).optional(),
  starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ends_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  plaza: z.string().trim().max(60).optional(),
});

export async function createEvent(_p: { error?: string } | null, fd: FormData): Promise<{ error?: string } | null> {
  const s = await requireRole(['admin', 'master']);
  const r = ev.safeParse(Object.fromEntries(fd));
  if (!r.success || r.data.ends_on < r.data.starts_on) return { error: 'Datos inválidos' };
  const sb = await serverClient();
  const { data, error } = await sb.from('calendar_events')
    .insert({ ...r.data, plaza: r.data.plaza || null, description: r.data.description || null, created_by: s.userId }).select('id').single();
  if (error) return { error: 'No se pudo guardar' };
  await audit(s, 'event_create', 'calendar_event', data.id, { title: r.data.title });
  revalidatePath('/calendar');
  return { error: '' };
}

export async function deleteEvent(id: string) {
  const s = await requireRole(['admin', 'master']);
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const sb = await serverClient();
  await sb.from('calendar_events').delete().eq('id', id);
  await audit(s, 'event_delete', 'calendar_event', id);
}
