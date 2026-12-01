'use client';
import { useActionState, useState } from 'react';
import { startEnroll, verifyMfa } from './actions';

export default function MfaForm({ factorId: existing }: { factorId: string | null }) {
  const [enroll, setEnroll] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [msg, setMsg] = useState('');
  const [state, action, pending] = useActionState<{ error?: string } | null, FormData>(verifyMfa, null);
  const factorId = existing ?? enroll?.factorId;

  return (
    <div className="grid">
      {!existing && !enroll && (
        <>
          <p>Por seguridad necesitas una app autenticadora (Google Authenticator, Authy, Microsoft Authenticator).</p>
          <button onClick={async () => { const r = await startEnroll(); if ('error' in r && r.error) setMsg(r.error); else setEnroll(r as never); }}>Configurar</button>
          {msg && <div className="err">{msg}</div>}
        </>
      )}
      {enroll && (
        <>
          <img src={enroll.qr} alt="QR" width={180} height={180} style={{ background: '#fff', padding: 6 }} />
          <small className="mut">¿No puedes escanear? Clave manual: <code>{enroll.secret}</code></small>
        </>
      )}
      {factorId && (
        <form action={action} className="grid">
          <input type="hidden" name="factorId" value={factorId} />
          <label>Código de 6 dígitos<input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required /></label>
          {state?.error && <div className="err">{state.error}</div>}
          <button disabled={pending}>Verificar</button>
        </form>
      )}
    </div>
  );
}
