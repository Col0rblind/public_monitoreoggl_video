import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Monitor de equipos', robots: { index: false, follow: false } };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="es"><body>{children}</body></html>;
}
