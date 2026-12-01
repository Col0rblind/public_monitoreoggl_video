import { requireRole } from '@/lib/session';
import CalendarClient from './CalendarClient';

export default async function Page() {
  const s = await requireRole(['usuario', 'admin', 'master']);
  return <><h1>Calendario</h1><CalendarClient canEdit={s.role !== 'usuario'} /></>;
}
