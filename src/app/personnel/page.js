import Link from 'next/link';
import { redirect } from 'next/navigation';
import AppLayout from '@/components/AppLayout';
import { canSetEmployment, canWrite } from '@/lib/access';
import { VIEWS } from '@/lib/domain/workforce';
import { query, requirePage, scopedSites } from '@/lib/page';
import { listCrews } from '@/lib/services/crews';
import { listLinks } from '@/lib/services/monitor-links';
import { listPersonnel } from '@/lib/services/personnel';
import { canEditMonitor, listWorkforce, monitorSite } from '@/lib/services/permit-monitor';
import PersonnelClient from './PersonnelClient';
import WorkforceClient from './WorkforceClient';

export const metadata = { title: 'Master Data Karyawan' };

// Tautan dari menu lain memakai filter ini; dilayani daftar lengkap lintas site.
const LIST_FILTERS = ['siteId', 'category', 'workStatus', 'employmentType', 'nip', 'nik', 'former'];

export default async function PersonnelPage({ searchParams }) {
  const user = await requirePage('/personnel');
  const q = await query(searchParams);
  const [site, sites] = await Promise.all([monitorSite(user), scopedSites(user)]);
  const tab = String(q.tab ?? '').toUpperCase();
  const used = LIST_FILTERS.filter((k) => q[k]);
  if (site && !tab && sites.length === 1 && used.length === 1 && q.category) redirect(q.category === 'STAFF' ? '/personnel?tab=staff' : `/personnel?tab=manpower&jenis=${encodeURIComponent(q.category)}`);
  const view = !site || tab === 'LENGKAP' || (!tab && used.length) ? null : Object.hasOwn(VIEWS, tab) ? tab : 'SEMUA';
  const canEdit = canWrite(user.role, 'personnel');

  if (view) {
    const [data, crews, links] = await Promise.all([listWorkforce(user, site, view, q), listCrews(), listLinks()]);
    return (
      <AppLayout title={view === 'SEMUA' ? 'Master Data Karyawan' : VIEWS[view]} subtitle={`Site ${site.name} · ${data.total} ${view === 'CALON' ? 'calon' : 'orang'}`} user={user}>
        {view === 'SEMUA' && <ListTabs full={false} />}
        <WorkforceClient key={view} view={view} crews={crews} links={links} data={{ ...data, jenis: q.jenis ?? '', status: q.status ?? '' }} sites={sites} siteId={site.id} canAdd={canEdit} canEdit={canEdit && canEditMonitor(user, site.id)} canImport={user.role === 'HO_HSE'} canEmployment={canSetEmployment(user)} identityLater={user.role === 'HO_HSE'} />
      </AppLayout>
    );
  }
  const data = await listPersonnel(user, { ...q, noCandidates: true }, q);
  return (
    <AppLayout title="Master Data Karyawan" subtitle="Data induk seluruh karyawan, dipakai juga oleh ERP Center" user={user}>
      {site && <ListTabs full />}
      <PersonnelClient sites={sites} rows={data.rows} total={data.total} page={q.page} canEdit={canEdit} canEmployment={canSetEmployment(user)} identityLater={user.role === 'HO_HSE'} canHrd={user.role === 'HO_HSE'} />
    </AppLayout>
  );
}

function ListTabs({ full }) {
  return (
    <nav className="tabs-bar" aria-label="Cakupan daftar">
      <Link href="/personnel" className={full ? '' : 'active'} aria-current={full ? undefined : 'page'}>Tabang</Link>
      <Link href="/personnel?tab=lengkap" className={full ? 'active' : ''} aria-current={full ? 'page' : undefined}>Daftar lengkap (NIK, NIP, kontrak)</Link>
    </nav>
  );
}
