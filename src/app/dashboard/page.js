import AppLayout from '@/components/AppLayout';
import { ROLE_LABELS, siteScope } from '@/lib/access';
import { query, requirePage, scopedSites } from '@/lib/page';
import { dashboard } from '@/lib/services/dashboard';
import { maybeRunReminders } from '@/lib/services/reminders';
import DashboardClient from './DashboardClient';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage({ searchParams }) {
  const user = await requirePage('/dashboard');
  const q = await query(searchParams);
  await maybeRunReminders();
  const [sites, data] = await Promise.all([scopedSites(user), dashboard(user, q)]);
  const allSites = siteScope(user) === null;
  const subtitle = `${ROLE_LABELS[user.role]} · ${allSites ? 'seluruh site' : sites.map((s) => s.code).join(', ') || 'tanpa site'}`;
  return (
    <AppLayout title={allSites ? 'Dashboard Head Office' : 'Dashboard Site'} subtitle={subtitle} user={user}>
      {q.menu === 'nonaktif' && <div className="notice" role="status" style={{ marginBottom: 16 }}>Menu yang Anda buka sedang dinonaktifkan oleh HO HSE.</div>}
      <DashboardClient sites={sites} data={data} siteId={sites.some((s) => s.id === q.siteId) ? q.siteId : null} userName={user.operatorName || user.name} scope={subtitle} compact={user.role === 'HSE_SITE'} />
    </AppLayout>
  );
}
