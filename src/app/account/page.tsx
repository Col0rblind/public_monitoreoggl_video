'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { changePassword } from './actions';

export default function Account() {
  const [st, action, pending] = useActionState<{ error?: string } | null, FormData>(changePassword, null);
  return (
    <main className="center">
      <form action={action} className="card grid" style={{ width: 'min(340px, 100%)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ margin: 0 }}>Cambiar contraseña</h1>
          <Link href="/dashboard" style={{ fontSize: 13 }}>← Volver</Link>
        </div>
        <label>Nueva contraseña<input name="password" type="password" autoComplete="new-password" required /></label>
        <label>Confirmar<input name="confirm" type="password" autoComplete="new-password" required /></label>
        {st?.error && <div className="err">{st.error}</div>}
        <button disabled={pending}>Guardar</button>
      </form>
    </main>
  );
}
