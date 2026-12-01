import { loginAction } from './actions';

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string; locked?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="center">
      <form action={loginAction} className="card grid" style={{ width: 'min(340px, 100%)' }}>
        <h1>Monitor de equipos</h1>
        {sp.locked && <div className="err">Acceso suspendido por el administrador del sistema.</div>}
        {sp.e === '1' && <div className="err">Credenciales inválidas.</div>}
        {sp.e === '2' && <div className="err">Demasiados intentos. Espera 15 minutos.</div>}
        <label>Usuario o correo<input name="email" type="text" autoComplete="username" placeholder="usuario o correo@…" required maxLength={200} /></label>
        <label>Contraseña<input name="password" type="password" autoComplete="current-password" required maxLength={200} /></label>
        <button type="submit">Entrar</button>
      </form>
    </main>
  );
}
