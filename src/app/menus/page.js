import AppLayout from '@/components/AppLayout';
import { requirePage } from '@/lib/page';
import MenusClient from './MenusClient';

export const metadata = { title: 'Atur Menu' };

export default async function MenusPage() {
  const user = await requirePage('/menus');
  return (
    <AppLayout title="Atur Menu" subtitle="Pilih menu yang tampil untuk pengguna lain" user={user}>
      <MenusClient initial={user.disabledMenus} />
    </AppLayout>
  );
}
