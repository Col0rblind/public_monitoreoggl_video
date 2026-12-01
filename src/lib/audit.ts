import 'server-only';
import { headers } from 'next/headers';
import { adminClient } from './supabase';

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get('x-forwarded-for')?.split(',')[0] ?? h.get('x-real-ip') ?? 'unknown').trim().slice(0, 64);
}

export async function audit(
  actor: { userId?: string; email?: string } | null,
  action: string, entity?: string, entityId?: string, details?: Record<string, unknown>,
) {
  const { error } = await adminClient().from('audit_log').insert({
    actor_id: actor?.userId ?? null, actor_email: actor?.email ?? null,
    action, entity: entity ?? null, entity_id: entityId ?? null,
    ip: await clientIp(), details: details ?? null,
  });
  if (error) console.error('[audit_log insert error]', action, error.message);
}
