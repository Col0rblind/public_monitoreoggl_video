'use client';
import { useActionState } from 'react';
import { Icon } from '@/components/Icon';
import { panicLock, panicUnlock } from './actions';

export default function PanicPanel({ locked }: { locked: boolean }) {
  const [a, lockAction, p1] = useActionState<{ error?: string; ok?: boolean } | null, FormData>(panicLock, null);
  const [b, unlockAction, p2] = useActionState<{ error?: string; ok?: boolean } | null, FormData>(panicUnlock, null);
  return locked ? (
    <form action={unlockAction} className="row">
      <label>Código del autenticador (si aplica)<input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} /></label>
      <button disabled={p2}>Levantar bloqueo</button>{b?.error && <span className="err">{b.error}</span>}
    </form>
  ) : (
    <form action={lockAction} className="row" onSubmit={(e) => { if (!confirm('Esto cierra TODAS las sesiones y bloquea el sistema. ¿Continuar?')) e.preventDefault(); }}>
      <label>Motivo<input name="reason" maxLength={300} placeholder="Vulneración sospechada…" /></label>
      <label>Escribe BLOQUEAR<input name="confirm" autoComplete="off" required /></label>
      <label>Código del autenticador (si aplica)<input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} /></label>
      <button className="panic" disabled={p1}><Icon name="shield" size={18} /> BOTÓN DE PÁNICO</button>{a?.error && <span className="err">{a.error}</span>}
    </form>
  );
}
