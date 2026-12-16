'use client';

import Link from 'next/link';
import { Building, ClipboardList, Hammer, HardHat, Users } from 'lucide-react';
import { Card, FilterBar } from '@/components/ui';
import { DonutBreakdown } from '@/components/charts';
import WelcomeHero from './WelcomeHero';
import { fmtNum, labelOf } from '@/lib/labels';
import { categoriesFor, WORK_STATUSES } from '@/lib/domain/personnel';

const STATUS_COLORS = { ACTIVE: 'var(--brand-600)', CUTI: '#5b8fc7', SAKIT: '#d08a4a', MCU: '#7fb3a0', RESIGN: '#b3b9c2', PHK: '#c0504d', DIRUMAHKAN: '#d4b45a', MUTASI: '#8aa5c9' };
// Jenis manpower: ikon dan nada warna (globals.css .tone-*).
const MANPOWER = { HARIAN_KANTOR: [ClipboardList, 'blue'], MANPOWER: [HardHat, 'orange'], BORONGAN: [Hammer, 'yellow'] };
const percent = (n, total) => (total ? Math.round((n / total) * 100) : 0);

// compact: dashboard HSE Site menampilkan status kerja sebagai ganti daftar site.
export default function DashboardClient({ sites, data, siteId, userName, scope, compact }) {
  const categories = categoriesFor(sites.map((s) => s.code));
  const total = data.totals.personnel;
  const staff = data.totals.categories.STAFF ?? 0;
  const manpower = total - staff;
  const kinds = Object.entries(MANPOWER).filter(([c]) => categories.includes(c));
  const perSite = [...data.perSite].sort((a, b) => b.total - a.total);
  const statusData = WORK_STATUSES.map((s) => ({ name: labelOf(s), value: data.totals.statuses[s] ?? 0, key: s })).filter((x) => x.value);
  const link = (params) => `/personnel?${new URLSearchParams({ ...(siteId ? { siteId } : {}), ...params })}`;
  // Satu site dibuka dengan kategorinya saja; halaman Karyawan memilih tampilan yang cocok untuk site itu.
  const kindLink = (category) => link(siteId || sites.length === 1 ? { category } : { tab: 'manpower', category });

  return (
    <div className="stack">
      <WelcomeHero name={userName} scope={scope} />
      <FilterBar filters={[
        { name: 'siteId', label: 'Site', type: 'select', options: sites.map((s) => [s.id, s.name]), allLabel: sites.length > 1 ? 'Semua site' : 'Site saya' },
        { name: 'category', label: 'Kategori', type: 'select', options: categories },
        { name: 'workStatus', label: 'Status kerja', type: 'select', options: WORK_STATUSES },
      ]} />

      <div className={`dash-top ${compact || perSite.length > 1 ? '' : 'single'}`}>
        <Link href={link({})} className="dash-total">
          <span className="dash-total-label"><Users size={20} aria-hidden /> Total personel</span>
          <strong>{fmtNum(total)}</strong>
          <span className="dash-split" aria-hidden><i style={{ flexGrow: staff }} /><i style={{ flexGrow: manpower }} /></span>
          <span className="dash-total-parts"><span>Staff <b>{fmtNum(staff)}</b></span><span>Manpower <b>{fmtNum(manpower)}</b></span></span>
        </Link>
        {compact && (
          <Card title="Status kerja">
            <DonutBreakdown prefix="ws" data={statusData} colors={STATUS_COLORS} centerLabel="personel" format={fmtNum} hrefOf={(d) => link({ workStatus: d.key })} />
          </Card>
        )}
        {!compact && perSite.length > 1 && (
          <Card title="Personel per site" actions={<span className="dash-legend"><i className="tone-green" /> Staff <i className="tone-orange" /> Manpower</span>}>
            <div className="dash-sites">
              {perSite.map((s) => {
                const own = s.categories.STAFF ?? 0;
                return (
                  <Link key={s.site.id} href={`/personnel?siteId=${s.site.id}`} className={`dash-site ${s.total ? '' : 'empty'}`} aria-label={`${s.site.name}: ${s.total} orang, ${own} staff, ${s.total - own} manpower`}>
                    <span>{s.site.name}</span>
                    <strong>{fmtNum(s.total)}</strong>
                    <span className="dash-bar" aria-hidden>
                      <i className="tone-green" style={{ width: `${percent(own, perSite[0].total)}%` }} />
                      <i className="tone-orange" style={{ width: `${percent(s.total - own, perSite[0].total)}%` }} />
                    </span>
                  </Link>
                );
              })}
            </div>
          </Card>
        )}
      </div>

      <div className="dash-groups">
        <Link href={link({ tab: 'staff' })} className="dash-group tone-green">
          <span className="dash-group-label"><Building size={18} aria-hidden /> Staff</span>
          <strong>{fmtNum(staff)}</strong>
          <span>{percent(staff, total)}% dari total</span>
        </Link>
        <section className="dash-manpower" aria-label="Manpower">
          <Link href={link({ tab: 'manpower' })} className="dash-group tone-orange">
            <span className="dash-group-label"><HardHat size={18} aria-hidden /> Manpower</span>
            <strong>{fmtNum(manpower)}</strong>
            <span>{percent(manpower, total)}% dari total</span>
          </Link>
          <div className="dash-kinds">
            {kinds.map(([c, [Icon, tone]]) => {
              const n = data.totals.categories[c] ?? 0;
              return (
                <Link key={c} href={kindLink(c)} className={`dash-kind tone-${tone}`}>
                  <span className="dash-kind-icon"><Icon size={18} aria-hidden /></span>
                  <span>{labelOf(c)}</span>
                  <strong>{fmtNum(n)}</strong>
                  <span className="dash-bar" aria-hidden><i className={`tone-${tone}`} style={{ width: `${percent(n, manpower)}%` }} /></span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      {!compact && (
        <Card title="Notifikasi terbaru" actions={<Link href="/notifications" className="btn btn-ghost btn-sm">Semua</Link>} padding={0}>
          {data.notifications.length === 0 && <div style={{ padding: 20 }} className="muted">Tidak ada notifikasi baru.</div>}
          {data.notifications.map((n) => (
            <Link key={n.id} href={n.link ?? '/notifications'} className={`dash-note ${n.severity === 'DANGER' ? 'danger' : ''}`}>
              <strong>{n.title}</strong>
              <span className="muted">{n.body}</span>
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
