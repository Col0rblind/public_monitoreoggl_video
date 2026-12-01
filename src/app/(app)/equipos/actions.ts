'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { audit } from '@/lib/audit';

const ipv4 = /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$/;
const schema = z.object({
  id: z.string().uuid().optional().or(z.literal('')),
  plaza: z.string().trim().min(1).max(60),
  device_type: z.enum(['MODULADOR', 'IP_QAM', 'SEP48', 'FLUSSONIC']),
  label: z.string().trim().max(80).default(''),
  host: z.string().trim().min(3).max(200),
  vpn_id: z.string().uuid().optional().or(z.literal('')),
  temp_op_c: z.string().trim().optional(),
  username: z.string().trim().regex(/^[A-Za-z0-9._@-]{0,64}$/, 'Usuario con caracteres inválidos'),
  active: z.string().optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function saveDevice(_p: { error?: string } | null, fd: FormData): Promise<{ error?: string } | null> {
  const s = await requireRole(['admin', 'master']);
  const r = schema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0].message };
  const v = r.data;
  if (!ipv4.test(v.host) && !/^https?:\/\/[A-Za-z0-9.:\/_-]+$/.test(v.host)) return { error: 'El host debe ser una IPv4 o una URL http(s)' };

  let tempOp: number | null = null;
  if (v.temp_op_c) {
    const n = Number(v.temp_op_c.replace(',', '.'));
    if (!Number.isFinite(n) || n < -30 || n > 150) return { error: 'La temperatura de operación debe estar entre -30 y 150 °C' };
    tempOp = Math.round(n * 10) / 10;
  }

  const sb = await serverClient();
  const row = { plaza: v.plaza.toUpperCase(), device_type: v.device_type, label: v.label, host: v.host, vpn_id: v.vpn_id || null, temp_op_c: tempOp, active: v.active === 'on', notes: v.notes || null };
  let id = v.id || '';
  if (id) {
    const { error } = await sb.from('devices').update(row).eq('id', id);
    if (error) return { error: 'No se pudo actualizar (¿IP duplicada?)' };
  } else {
    const { data, error } = await sb.from('devices').insert({ ...row, created_by: s.userId }).select('id').single();
    if (error) return { error: 'No se pudo crear (¿IP duplicada en esa VPN?)' };
    id = data.id;
  }
  const { error: ce } = await sb.from('device_credentials').upsert({ device_id: id, username: v.username, updated_by: s.userId }, { onConflict: 'device_id' });
  if (ce) return { error: 'Equipo guardado pero falló guardar el usuario' };
  await audit(s, v.id ? 'device_update' : 'device_create', 'device', id, { host: v.host });
  revalidatePath('/equipos');
  return { error: '' };
}

export async function deleteDevice(id: string) {
  const s = await requireRole(['admin', 'master']);
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const sb = await serverClient();
  await sb.from('devices').delete().eq('id', id);
  await audit(s, 'device_delete', 'device', id);
  revalidatePath('/equipos');
}
