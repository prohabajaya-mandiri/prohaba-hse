import { audit } from '../audit.js';
import { iso, today } from '../dates.js';
import { ARCHIVE_REASONS, archiveWorkStatus, healthField, healthValue } from '../domain/workforce.js';
import { ensure } from '../validation.js';

const load = (tx, id) => tx.personnel.findUnique({
  where: { id },
  select: { id: true, name: true, position: true, category: true, workStatus: true, isFormer: true, currentSiteId: true, permitMonitor: true, placements: { orderBy: { startDate: 'desc' } } },
});
const groupFor = (category) => (category === 'STAFF' ? 'STAFF' : 'MANPOWER');

/**
 * Pindahkan ke Arsip, atau lengkapi alasan/tanggal orang yang sudah diarsipkan. Profil dan riwayat tidak dihapus.
 * Tanpa tanggal, penempatan dibiarkan terbuka dan diakhiri saat tanggalnya dilengkapi.
 */
export async function archivePerson(tx, user, id, { reason, date = null, note = null }) {
  const p = await load(tx, id);
  ensure(p, 'Personel tidak ditemukan.', 404);
  ensure(Object.hasOwn(ARCHIVE_REASONS, reason), 'Alasan arsip tidak valid.');
  const before = p.permitMonitor;
  if (date) {
    const open = p.placements.find((x) => x.status === 'ACTIVE')
      ?? (p.isFormer && before?.archivedAt ? p.placements.find((x) => iso(x.endDate) === iso(before.archivedAt)) : null);
    if (open) {
      ensure(date >= open.startDate, `Tanggal keluar ${p.name} sebelum tanggal mulai penempatan (${iso(open.startDate)}).`);
      await tx.placement.update({ where: { id: open.id }, data: { status: 'ENDED', endDate: date, endReason: reason === 'RESIGN' ? 'RESIGN' : 'LAINNYA' } });
    }
  }
  const workStatus = archiveWorkStatus(reason);
  const data = { archiveReason: reason, archivedAt: date, archiveNote: note, updatedBy: user.id };
  await tx.personnel.update({ where: { id }, data: { workStatus, isFormer: true } });
  await tx.permitMonitor.upsert({ where: { personnelId: id }, create: { personnelId: id, group: groupFor(p.category), ...data }, update: data });
  await audit(tx, user, {
    action: 'UPDATE', module: 'personnel', recordId: id, siteId: p.currentSiteId,
    before: { workStatus: p.workStatus, archiveReason: before?.archiveReason ?? null, archivedAt: before?.archivedAt ?? null },
    after: { workStatus, archiveReason: reason, archivedAt: date }, note: `Arsip karyawan: ${ARCHIVE_REASONS[reason]}${note ? ` — ${note}` : ''}`,
  });
  return { id, name: p.name };
}

/** Kembalikan dari Arsip. Tanpa tanggal, penempatan lama dilanjutkan; dengan tanggal, dibuat penempatan baru. */
export async function restorePerson(tx, user, id, { date = null }) {
  const p = await load(tx, id);
  ensure(p?.isFormer, 'Karyawan ini tidak ada di Arsip.', 409);
  const last = p.placements[0];
  const start = date ?? today();
  if (last && !date) {
    if (last.status !== 'ACTIVE') await tx.placement.update({ where: { id: last.id }, data: { status: 'ACTIVE', endDate: null, endReason: null } });
  } else {
    ensure(!last || start > (last.endDate ?? last.startDate), 'Tanggal kembali harus setelah penempatan terakhir.');
    if (last?.status === 'ACTIVE') await tx.placement.update({ where: { id: last.id }, data: { status: 'ENDED', endDate: start, endReason: 'LAINNYA' } });
    await tx.placement.create({ data: { personnelId: id, siteId: p.currentSiteId, position: p.position, startDate: start, status: 'ACTIVE', notes: 'Dikembalikan dari Arsip', createdBy: user.id } });
  }
  const candidate = p.permitMonitor?.group === 'CALON';
  const workStatus = candidate ? 'MCU' : 'ACTIVE';
  await tx.personnel.update({ where: { id }, data: { workStatus, isFormer: false } });
  await tx.permitMonitor.updateMany({ where: { personnelId: id }, data: { archiveReason: null, archivedAt: null, archiveNote: null, updatedBy: user.id } });
  await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: id, siteId: p.currentSiteId, before: { workStatus: p.workStatus }, after: { workStatus }, note: 'Dikembalikan dari Arsip' });
  return { id, group: candidate ? 'CALON' : groupFor(p.category) };
}

/** Hasil MCU terbaru (null = dihapus) mengikuti ke Master Data. Calon UNFIT langsung masuk Arsip. */
export async function syncHealth(tx, user, personnelId, result) {
  const p = await tx.personnel.findUnique({ where: { id: personnelId }, select: { isFormer: true, permitMonitor: { select: { group: true } } } });
  if (!p?.permitMonitor) return;
  const { group } = p.permitMonitor;
  await tx.permitMonitor.update({
    where: { personnelId },
    data: { [healthField(group)]: healthValue[result] ?? null, ...(group === 'CALON' && healthValue[result] ? { mcuDone: true, mcuSubmitted: true, ...(result === 'FOLLOW_UP' ? { followUp: true } : {}) } : {}), updatedBy: user.id },
  });
  if (group === 'CALON' && result === 'UNFIT' && !p.isFormer) await archivePerson(tx, user, personnelId, { reason: 'UNFIT', note: 'Hasil MCU UNFIT' });
}
