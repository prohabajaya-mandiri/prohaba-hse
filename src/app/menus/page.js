import AppLayout from '@/components/AppLayout';
import { requirePage } from '@/lib/page';
import MenusClient from './MenusClient';

export const metadata = { title: 'Atur Menu' };

export default async function MenusPage() {
  const user = await requirePage('/menus');
  return (
    <AppLayout title="Atur Menu" subtitle="Aktifkan menu satu per satu sesuai fokus penerapan" user={user}>
      <MenusClient initial={user.disabledMenus} />
    </AppLayout>
  );
}
