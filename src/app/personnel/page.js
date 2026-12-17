import Link from 'next/link';
import { redirect } from 'next/navigation';
import AppLayout from '@/components/AppLayout';
import { canSeeSensitive, canSetEmployment, canSyncPersonnel, canWrite } from '@/lib/access';
import { VIEWS } from '@/lib/domain/workforce';
import { query, requirePage, scopedSites } from '@/lib/page';
import { listCrews } from '@/lib/services/crews';
import { listLinks } from '@/lib/services/monitor-links';
import { countBySite, listPersonnel } from '@/lib/services/personnel';
import { canEditMonitor, listWorkforce, monitorSite } from '@/lib/services/permit-monitor';
import PersonnelClient from './PersonnelClient';
import WorkforceClient from './WorkforceClient';

export const metadata = { title: 'Master Data Karyawan' };

// Filter yang hanya ada di daftar umum; di site Tabang, memakainya berarti membuka data lengkap.
const LIST_FILTERS = ['category', 'workStatus', 'employmentType', 'nip', 'nik', 'former'];

export default async function PersonnelPage({ searchParams }) {
  const user = await requirePage('/personnel');
  const q = await query(searchParams);
  const [flowSite, sites] = await Promise.all([monitorSite(user), scopedSites(user)]);
  const tab = String(q.tab ?? '').toUpperCase();
  const view = Object.hasOwn(VIEWS, tab) ? tab : 'SEMUA';
  if (view === 'CALON' && !flowSite) redirect('/personnel');
  const used = LIST_FILTERS.filter((k) => q[k]);
  // Tanpa pilihan = semua site. Calon adalah tab di dalam site yang memakai alur permit.
  const site = view === 'CALON' ? flowSite : sites.length === 1 ? sites[0] : sites.find((s) => s.id === q.siteId) ?? null;
  const inFlow = Boolean(flowSite) && site?.id === flowSite.id;
  if (inFlow && !tab && sites.length === 1 && used.length === 1 && q.category) redirect(q.category === 'STAFF' ? '/personnel?tab=staff' : `/personnel?tab=manpower&jenis=${encodeURIComponent(q.category)}`);
  const stages = inFlow && tab !== 'LENGKAP' && (tab || !used.length);
  const canEdit = canWrite(user.role, 'personnel');
  const title = ['SEMUA', 'CALON'].includes(view) ? 'Master Data Karyawan' : VIEWS[view];
  const place = site ? `Site ${site.name}` : 'Semua site';
  const menu = view === 'CALON' ? 'SEMUA' : view;
  const counts = sites.length > 1 ? await countBySite(user, menu) : null;
  const top = (
    <>
      {counts && <SiteTabs sites={sites} counts={counts} current={site?.id} view={menu} />}
      {inFlow && menu === 'SEMUA' && <FlowTabs siteId={sites.length > 1 ? site.id : null} current={!stages ? 'lengkap' : view === 'CALON' ? 'calon' : ''} />}
    </>
  );

  if (stages) {
    const [data, crews, links] = await Promise.all([listWorkforce(user, flowSite, view, q), listCrews(), listLinks()]);
    return (
      <AppLayout title={title} subtitle={`${place} · ${data.total} ${view === 'CALON' ? 'calon' : 'orang'}`} user={user}>
        {top}
        <WorkforceClient key={view} view={view} crews={crews} links={links} data={{ ...data, jenis: q.jenis ?? '', status: q.status ?? '' }} sites={sites} siteId={flowSite.id} canAdd={canEdit} canEdit={canEdit && canEditMonitor(user, flowSite.id)} canImport={user.role === 'HO_HSE'} canEmployment={canSetEmployment(user)} identityLater={user.role === 'HO_HSE'} />
      </AppLayout>
    );
  }
  const data = await listPersonnel(user, { ...q, siteId: site?.id, noCandidates: view !== 'ARSIP' }, q);
  const sync = canSyncPersonnel(user) && view !== 'ARSIP'
    ? { counts: Object.fromEntries(await Promise.all(['STAFF', 'MANPOWER'].map(async (kind) => [kind, await countBySite(user, kind)]))), canBank: canSeeSensitive(user, 'BANK') }
    : null;
  return (
    <AppLayout title={title} subtitle={`${place} · ${data.total} orang`} user={user}>
      {top}
      <PersonnelClient key={`${view}-${site?.id ?? ''}`} view={view} siteId={site?.id ?? ''} sites={sites} rows={data.rows} total={data.total} page={q.page} canEdit={canEdit} canEmployment={canSetEmployment(user)} identityLater={user.role === 'HO_HSE'} canHrd={user.role === 'HO_HSE'} sync={sync} />
    </AppLayout>
  );
}

function SiteTabs({ sites, counts, current, view }) {
  const href = (id) => `/personnel?${new URLSearchParams({ ...(id ? { siteId: id } : {}), ...(view === 'SEMUA' ? {} : { tab: view.toLowerCase() }) })}`;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const items = [[null, 'Semua site', total], ...sites.filter((s) => s.isActive || counts[s.id]).map((s) => [s.id, s.name, counts[s.id] ?? 0])];
  return (
    <nav className="choice-row site-tabs" aria-label="Pilih site">
      {items.map(([id, label, n]) => {
        const on = (current ?? null) === id;
        return <Link key={id ?? 'all'} href={href(id)} className={`choice ${on ? 'active' : ''}`} aria-current={on ? 'true' : undefined}>{label}<span>{n}</span></Link>;
      })}
    </nav>
  );
}

const FLOW_TABS = [['', 'Pantauan permit & MCU'], ['calon', 'Calon karyawan'], ['lengkap', 'Data lengkap (NIK, NIP, kontrak)']];

function FlowTabs({ siteId, current }) {
  const href = (tab) => `/personnel?${new URLSearchParams({ ...(siteId ? { siteId } : {}), ...(tab ? { tab } : {}) })}`;
  return (
    <nav className="tabs-bar" aria-label="Tampilan data site">
      {FLOW_TABS.map(([tab, label]) => <Link key={tab} href={href(tab)} className={current === tab ? 'active' : ''} aria-current={current === tab ? 'page' : undefined}>{label}</Link>)}
    </nav>
  );
}
