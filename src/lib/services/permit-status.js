import { NRP_SITES, usesNrp } from '../domain/nrp.js';
import { inProgress, laterDate, monitorPermitEnd } from '../domain/workforce.js';

// Satu jawaban untuk "permit orang ini berlaku sampai kapan?". Permit karyawan Tabang dicatat di tahapan Master Data
// Karyawan, permit lain di menu Permit to Work. Bila ada di keduanya, tanggal yang paling akhir yang berlaku.
// Dashboard, pengingat, mobilisasi, menu Permit to Work, dan daftar karyawan membaca dari sini.

/** Karyawan Tabang yang masa berlaku permitnya tercatat di tahapan (sama dengan monitorPermitEnd). */
export const HAS_MONITOR_PERMIT = {
  currentSite: { is: { code: { in: NRP_SITES } } },
  permitMonitor: { is: { permitEnd: { not: null }, group: { not: 'CALON' }, OR: [{ released: true }, { permitState: null }, { permitState: { not: 'NEW HIRE' } }] } },
};
export const MONITOR_PERMIT = { select: { group: true, permitEnd: true, permitState: true, released: true, releasedDate: true, renewalAt: true, far92: true, sks: true, induction: true } };

/** Permit dari tahapan Tabang untuk karyawan yang cocok dengan `where`. */
export async function monitorPermits(db, where = {}) {
  const people = await db.personnel.findMany({
    where: { AND: [{ isFormer: false }, HAS_MONITOR_PERMIT, where] },
    select: { id: true, code: true, nrp: true, name: true, position: true, category: true, currentSiteId: true, currentSite: { select: { code: true } }, permitMonitor: MONITOR_PERMIT },
  });
  return people.map(({ permitMonitor: m, currentSite, currentSiteId, ...personnel }) => ({
    personnelId: personnel.id, personnel, siteId: currentSiteId, site: currentSite,
    startDate: m.releasedDate, endDate: monitorPermitEnd(m), renewing: inProgress(m),
  }));
}

/** Masa berlaku terakhir satu orang. `person` memuat currentSite, permitMonitor (MONITOR_PERMIT), dan permits terbaru. */
export const currentPermitEnd = (person) => laterDate(person.permits?.[0]?.endDate, usesNrp(person.currentSite?.code) ? monitorPermitEnd(person.permitMonitor) : null);
