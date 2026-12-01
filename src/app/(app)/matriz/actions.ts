'use server';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';

type R = { error?: string; ok?: boolean } | null;

/** Re-verifica TOTP (step-up) solo si el usuario tiene un autenticador verificado. */
async function stepUp(code: string) {
  const sb = await serverClient();
  const { data } = await sb.auth.mfa.listFactors();
  const f = data?.totp?.find((x) => x.status === 'verified');
  if (!f) return true;
  if (!/^\d{6}$/.test(code)) return false;
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code });
  return !error;
}

export async function panicLock(_p: R, fd: FormData): Promise<R> {
  await requireRole(['master']);
  if (String(fd.get('confirm')) !== 'BLOQUEAR') return { error: 'Escribe BLOQUEAR para confirmar' };
  if (!(await stepUp(String(fd.get('code') ?? '')))) return { error: 'Código de autenticador inválido' };
  const sb = await serverClient();
  const { error } = await sb.rpc('panic_lock', { p_reason: String(fd.get('reason') ?? '').slice(0, 300) });
  if (error) return { error: 'No se pudo bloquear' };
  revalidatePath('/matriz');
  return { ok: true };
}

export async function panicUnlock(_p: R, fd: FormData): Promise<R> {
  await requireRole(['master']);
  if (!(await stepUp(String(fd.get('code') ?? '')))) return { error: 'Código de autenticador inválido' };
  const sb = await serverClient();
  const { error } = await sb.rpc('panic_unlock');
  if (error) return { error: 'No se pudo desbloquear' };
  revalidatePath('/matriz');
  return { ok: true };
}
