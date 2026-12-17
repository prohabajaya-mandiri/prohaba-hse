import AppLayout from '@/components/AppLayout';
import { currentTab } from '@/lib/module-tabs';
import { query, requirePage, scopedSites } from '@/lib/page';
import { listHseTeam } from '@/lib/services/hse-accounts';
import { listUsers } from '@/lib/services/users';
import HseAccountsClient from './HseAccountsClient';
import UsersClient from './UsersClient';

export const metadata = { title: 'Pengguna' };

const HEAD = {
  hse: ['Akun HSE', 'Akun login HSE tiap site'],
};

export default async function UsersPage({ searchParams }) {
  const user = await requirePage('/users');
  const tab = currentTab('/users', (await query(searchParams)).tab);
  const [title, subtitle] = HEAD[tab] ?? ['Pengguna & Hak Akses', 'Akun, peran, cakupan site dan operator akun bersama'];
  const team = tab ? await listHseTeam() : null;
  const [users, sites] = tab ? [] : await Promise.all([listUsers(), scopedSites(user)]);
  return (
    <AppLayout title={title} subtitle={subtitle} user={user}>
      {tab === 'hse' && <HseAccountsClient rows={team} />}
      {!tab && <UsersClient users={users} sites={sites} currentUserId={user.id} />}
    </AppLayout>
  );
}
