import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';
import { logoutAction } from '../mfa/actions';
import { NavLinks } from './NavLinks';
import { ThemeToggle } from './ThemeToggle';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireRole(['usuario', 'admin', 'master']);
  if (s.mustChange) redirect('/account');
  const admin = s.role === 'admin' || s.role === 'master';
  const items = [
    { href: '/dashboard', label: 'Dashboard' },
    ...(admin ? [{ href: '/captura', label: 'Captura' }] : []),
    { href: '/calendar', label: 'Calendario' },
    { href: '/equipos', label: 'Equipos' },
    { href: '/reportes', label: 'Reportes' },
    ...(admin ? [{ href: '/usuarios', label: 'Usuarios' }] : []),
    ...(s.role === 'master' ? [{ href: '/matriz', label: 'MATRIZ' }] : []),
  ];
  return (
    <>
      {s.locked && <div className="banner">SISTEMA BLOQUEADO (modo pánico) — solo el master tiene acceso</div>}
      <nav className="top">
        <NavLinks items={items} />
        <span className="sp" />
        <span className="mut">{s.fullName || s.email} · {s.role}</span>
        <ThemeToggle />
        <Link href="/account">Contraseña</Link>
        <form action={logoutAction}><button className="sec">Salir</button></form>
      </nav>
      <main className="wrap">{children}</main>
    </>
  );
}
