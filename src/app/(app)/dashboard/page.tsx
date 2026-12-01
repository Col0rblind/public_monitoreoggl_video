import { requireRole } from '@/lib/session';
import DashboardClient from './DashboardClient';

export default async function Page() {
  await requireRole(['usuario', 'admin', 'master']);
  return <><h1>Dashboard</h1><DashboardClient /></>;
}
