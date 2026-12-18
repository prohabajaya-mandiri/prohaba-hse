import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, ListChecks } from 'lucide-react';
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
import MonitorLinks from './MonitorLinks';

export const metadata = { title: 'Master Data Karyawan' };

// Halaman kerja permit Tabang (?pantau=), di luar daftar karyawan yang sama untuk semua site.
const BOARDS = [['semua', 'Semua'], ['staff', 'Staff'], ['manpower', 'Manpower'], ['calon', 'Calon karyawan'], ['arsip', 'Arsip']];

export default async function PersonnelPage({ searchParams }) {
  const user = await requirePage('/personnel');
  const q = await query(searchParams);
  const [flowSite, sites] = await Promise.all([monitorSite(user), scopedSites(user)]);
  const tab = String(q.tab ?? '').toUpperCase();
  if (tab === 'CALON') redirect('/personnel?pantau=calon'); // alamat lama
  const canEdit = canWrite(user.role, 'personnel');

  const board = String(q.pantau ?? '').toLowerCase();
  if (board) {
    if (!flowSite || !BOARDS.some(([k]) => k === board)) redirect('/personnel');
    const view = board.toUpperCase();
    const [data, crews, links] = await Promise.all([listWorkforce(user, flowSite, view, q), listCrews(), listLinks()]);
    return (
      <AppLayout title="Pantauan Permit & MCU" subtitle={`Site ${flowSite.name} · ${data.total} ${view === 'CALON' ? 'calon' : 'orang'}`} user={user}>
        <div style={{ marginBottom: 12 }}><Link className="btn btn-outline btn-sm" href={listHref(sites, flowSite, view)}><ArrowLeft size={15} /> Kembali ke daftar karyawan</Link></div>
        <nav className="tabs-bar" aria-label="Pantauan permit">
          {BOARDS.map(([k, label]) => <Link key={k} href={'/personnel?pantau=' + k} className={board === k ? 'active' : ''} aria-current={board === k ? 'page' : undefined}>{label}</Link>)}
        </nav>
        <WorkforceClient key={view} view={view} crews={crews} links={links} data={{ ...data, jenis: q.jenis ?? '', status: q.status ?? '' }} sites={sites} siteId={flowSite.id} canAdd={canEdit} canEdit={canEdit && canEditMonitor(user, flowSite.id)} canImport={user.role === 'HO_HSE'} canEmployment={canSetEmployment(user)} identityLater={user.role === 'HO_HSE'} />
      </AppLayout>
    );
  }

  const view = Object.hasOwn(VIEWS, tab) ? tab : 'SEMUA';
  // Tanpa pilihan = semua site.
  const site = sites.length === 1 ? sites[0] : sites.find((s) => s.id === q.siteId) ?? null;
  const title = view === 'SEMUA' ? 'Master Data Karyawan' : VIEWS[view];
  const place = site ? `Site ${site.name}` : 'Semua site';
  const [counts, links] = await Promise.all([sites.length > 1 ? countBySite(user, view) : null, flowSite && site?.id === flowSite.id ? listLinks() : null]);
  const data = await listPersonnel(user, { ...q, siteId: site?.id, noCandidates: view !== 'ARSIP' }, q);
  const sync = canSyncPersonnel(user) && view !== 'ARSIP'
    ? { counts: Object.fromEntries(await Promise.all(['STAFF', 'MANPOWER'].map(async (kind) => [kind, await countBySite(user, kind)]))), canBank: canSeeSensitive(user, 'BANK') }
    : null;
  return (
    <AppLayout title={title} subtitle={`${place} · ${data.total} orang`} user={user}>
      {counts && <SiteTabs sites={sites} counts={counts} current={site?.id} view={view} />}
      <PersonnelClient key={`${view}-${site?.id ?? ''}`} view={view} siteId={site?.id ?? ''} sites={sites} monitor={links && <MonitorLinks links={view === 'ARSIP' ? {} : links}><Link className="btn btn-outline btn-sm" href={'/personnel?pantau=' + view.toLowerCase()}><ListChecks size={14} /> {view === 'ARSIP' ? 'Kelola arsip Tabang' : 'Pantauan Permit & MCU'}</Link></MonitorLinks>} rows={data.rows} total={data.total} page={q.page} canEdit={canEdit} canEmployment={canSetEmployment(user)} identityLater={user.role === 'HO_HSE'} sync={sync} />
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

/** Kembali ke daftar dengan kelompok yang sama. */
const listHref = (sites, site, view) => `/personnel?${new URLSearchParams({ ...(sites.length > 1 ? { siteId: site.id } : {}), ...(['STAFF', 'MANPOWER', 'ARSIP'].includes(view) ? { tab: view.toLowerCase() } : {}) })}`;
