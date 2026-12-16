import { prisma } from '../prisma.js';
import { canDeleteRecord, canSeeSite, canWrite, siteFilter, siteScope } from '../access.js';
import { INACTIVE_STATUSES } from '../domain/personnel.js';
import { ensure, InputError } from '../validation.js';
import { storeFile, readUpload } from '../files.js';
import { deleteObject } from '../storage.js';

export function requireSite(user, siteId) {
  ensure(siteId, 'Site wajib dipilih.');
  if (!canSeeSite(user, siteId)) throw new InputError('Anda tidak memiliki akses ke site ini.', 403);
  return siteId;
}

export function requireWrite(user, moduleName) {
  if (!canWrite(user.role, moduleName)) throw new InputError('Anda tidak memiliki izin mengubah data ini.', 403);
}

/** Personel dalam cakupan site pengguna (berdasarkan site penempatan aktif/terakhir). */
export async function scopedPersonnel(user, id, db = prisma, select) {
  const p = await db.personnel.findUnique({ where: { id }, ...(select ? { select: { ...select, currentSiteId: true } } : {}) });
  if (!p) throw new InputError('Personel tidak ditemukan.', 404);
  const scope = siteScope(user);
  if (scope !== null && !scope.includes(p.currentSiteId)) throw new InputError('Personel di luar cakupan site Anda.', 403);
  return p;
}

/** Personel dalam cakupan pengguna yang belum punya data suatu modul; bukan personel nonaktif/mantan. */
export async function pendingPersonnel(user, f, none, { skip, take }) {
  const where = { ...siteFilter(user, f.siteId, 'currentSiteId'), isFormer: false, workStatus: { notIn: INACTIVE_STATUSES }, ...none };
  if (f.personnelId) where.id = f.personnelId;
  if (f.q) where.name = { contains: String(f.q).slice(0, 80), mode: 'insensitive' };
  const [people, total] = await Promise.all([
    take > 0 ? prisma.personnel.findMany({ where, skip, take, orderBy: { name: 'asc' }, select: { id: true, code: true, nrp: true, name: true, position: true, category: true, currentSite: { select: { code: true } } } }) : [],
    prisma.personnel.count({ where }),
  ]);
  return { total, rows: people.map(({ currentSite, ...personnel }) => ({ id: 'belum-' + personnel.id, missing: true, personnelId: personnel.id, personnel, site: currentSite })) };
}

export async function siteExists(db, siteId) {
  const site = await db.site.findUnique({ where: { id: siteId }, select: { id: true, isActive: true, name: true, code: true } });
  ensure(site, 'Site tidak ditemukan.', 404);
  return site;
}

/** Simpan beberapa file lampiran untuk satu entitas. */
export async function attachFiles(db, user, files, { entityType, entityId, siteId, sensitivity = 'GENERAL', label = null }) {
  const valid = (files ?? []).filter((f) => f && typeof f === 'object' && f.size > 0);
  ensure(valid.length <= 10, 'Maksimal 10 file per unggahan.');
  const rows = [];
  for (const file of valid) {
    const upload = await readUpload(file);
    const data = await storeFile(upload, { sensitivity, entityType, entityId, siteId, label, uploadedBy: user.id });
    rows.push(await db.fileObject.create({ data, select: { id: true, fileName: true, mimeType: true, label: true } }));
  }
  return rows;
}

export function requireDelete(user) {
  if (!canDeleteRecord(user)) throw new InputError('Penghapusan data hanya oleh HO HSE.', 403);
}

/** Hapus baris file satu entitas di dalam transaksi; kembalikan kunci storage untuk dibuang setelah commit. */
export async function detachFiles(tx, entityType, entityId) {
  const rows = await tx.fileObject.findMany({ where: { entityType, entityId }, select: { storageKey: true } });
  await tx.fileObject.deleteMany({ where: { entityType, entityId } });
  return rows.map((r) => r.storageKey);
}

/** Buang objek storage setelah commit. Gagal membuang tidak membatalkan penghapusan data. */
export async function purgeObjects(keys) {
  await Promise.allSettled(keys.map((k) => deleteObject(k)));
}

export function filesOf(entityType, ids) {
  return prisma.fileObject.findMany({
    where: { entityType, entityId: { in: ids } },
    select: { id: true, entityId: true, fileName: true, mimeType: true, label: true, sensitivity: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
}

export const groupBy = (rows, key) =>
  rows.reduce((m, r) => {
    (m[r[key]] ??= []).push(r);
    return m;
  }, {});

export function formValues(form) {
  const values = {};
  for (const [k, v] of form.entries()) if (typeof v === 'string') values[k] = v;
  return values;
}
