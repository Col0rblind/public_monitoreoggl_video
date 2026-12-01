import { redirect } from 'next/navigation';
import { serverClient } from '@/lib/supabase';
import MfaForm from './MfaForm';
import { logoutAction } from './actions';

export default async function MfaPage() {
  const sb = await serverClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/login');
  const { data } = await sb.auth.mfa.listFactors();
  const verified = data?.totp?.[0]?.id ?? null;
  return (
    <main className="center">
      <div className="card" style={{ width: 'min(360px, 100%)' }}>
        <h1>Verificación en dos pasos</h1>
        <MfaForm factorId={verified} />
        <form action={logoutAction} style={{ marginTop: 12 }}><button className="sec">Cancelar</button></form>
      </div>
    </main>
  );
}
