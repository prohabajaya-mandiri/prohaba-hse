import { prisma } from '../prisma.js';
import { siteFilter } from '../access.js';
import { CATEGORIES, WORK_STATUSES } from '../domain/personnel.js';

/** Semua angka diambil dari data karyawan; tidak ada input ulang untuk dashboard. */
export async function dashboard(user, f = {}) {
  // Calon belum dihitung sebagai karyawan.
  const where = { isFormer: false, NOT: { permitMonitor: { is: { group: 'CALON' } } }, ...siteFilter(user, f.siteId, 'currentSiteId') };
  if (f.category && CATEGORIES.includes(f.category)) where.category = f.category;
  if (f.workStatus && WORK_STATUSES.includes(f.workStatus)) where.workStatus = f.workStatus;

  const [people, sites, notifications] = await Promise.all([
    prisma.personnel.findMany({ where, select: { category: true, workStatus: true, currentSiteId: true } }),
    prisma.site.findMany({ where: { isActive: true, ...siteFilter(user, f.siteId, 'id') }, select: { id: true, code: true, name: true } }),
    prisma.notification.findMany({ where: { userId: user.id, readAt: null }, orderBy: { createdAt: 'desc' }, take: 6 }),
  ]);

  const count = (rows, key) => rows.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] ?? 0) + 1 }), {});
  return {
    totals: { personnel: people.length, categories: count(people, 'category'), statuses: count(people, 'workStatus') },
    perSite: sites.map((site) => {
      const own = people.filter((p) => p.currentSiteId === site.id);
      return { site, total: own.length, categories: count(own, 'category') };
    }),
    notifications,
  };
}
