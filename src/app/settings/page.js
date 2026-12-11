import AppLayout from '@/components/AppLayout';
import { requirePage } from '@/lib/page';
import { crewUsage } from '@/lib/services/crews';
import { listLinks } from '@/lib/services/monitor-links';
import { listSettings } from '@/lib/services/settings-admin';
import SettingsClient from './SettingsClient';

export const metadata = { title: 'Parameter' };

export default async function SettingsPage() {
  const user = await requirePage('/settings');
  const [settings, crews, links] = await Promise.all([listSettings(), crewUsage(), listLinks()]);
  return (
    <AppLayout title="Parameter Sistem" subtitle="Parameter Bab 7 — wajib disetujui PJM sebelum dijadikan aturan produksi" user={user}>
      <SettingsClient settings={settings} crews={crews} links={links} canEdit={user.role === 'HO_HSE'} />
    </AppLayout>
  );
}
