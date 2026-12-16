import * as XLSX from 'xlsx';
import { prisma } from '../prisma.js';
import { canSeeSensitive, canSetEmployment, siteFilter, siteScope } from '../access.js';
import { audit, diff } from '../audit.js';
import { decrypt, encrypt, lookupHash, maskAccount, maskNik } from '../crypto.js';
import { daysBetween, iso, today } from '../dates.js';
import { nextNumber } from '../sequence.js';
import { usesNrp } from '../domain/nrp.js';
import { BLOOD_TYPES, BORONGAN_TYPES, CATEGORIES, categoryAllowed, CATEGORY_LABELS, identityMayFollow, nameKey, normalizeCategory, personName, EMPLOYMENT_TYPES, IMPORT_COLUMNS, INACTIVE_STATUSES, MARITAL, WORK_STATUSES, mapImportRow, normalizeImportRow, tenure } from '../domain/personnel.js';
import { fitness } from '../domain/mcu.js';
import { getSetting } from '../settings.js';
import { bankAccount as parseBankAccount, bool, choice, ensure, InputError, nik as parseNik, nip as parseNip, nrp as parseNrp, npwp as parseNpwp, object, optionalChoice, optionalDate, optionalId, text } from '../validation.js';
import { attachFiles, requireSite, scopedPersonnel, siteExists } from './common.js';
import { currentPermitEnd, MONITOR_PERMIT } from './permit-status.js';
import { assignNrp } from './nrp.js';

const EDITABLE = [
  'nik', 'nip', 'nrp', 'name', 'birthPlace', 'birthDate', 'gender', 'maritalStatus', 'education', 'major', 'phoneWa',
  'emergencyName', 'emergencyPhone', 'emergencyRelation', 'ktpAddress', 'domicileAddress', 'originRegion',
  'category', 'boronganType', 'position', 'siteId', 'startDate', 'employmentType', 'contractEndDate', 'npwp', 'bpjsKesehatan', 'bpjsKetenagakerjaan', 'bloodType',
  'medicalHistory', 'shirtSize', 'shoeSize', 'bankName', 'bankAccount', 'bankAccountName', 'foremanId', 'ocrVerified',
];

/**
 * Validasi & normalisasi input personel. `existing` diisi saat edit.
 * `errors` (array) diisi bila ingin mengumpulkan seluruh kesalahan sekaligus (import Excel);
 * tanpa `errors`, kesalahan pertama langsung dilempar.
 * `lateIdentity`: NIK & alamat KTP yang kosong dilewati (lihat identityMayFollow); bila diisi tetap divalidasi.
 * Rekening (nama bank, no rekening, pemilik) selalu opsional untuk semua kategori; bila diisi, formatnya divalidasi.
 */
export function parsePersonnel(body, existing = null, { user = null, errors = null, lateIdentity = false } = {}) {
  object(body, EDITABLE);
  const f = (fn) => {
    try {
      return fn();
    } catch (e) {
      if (!errors || !(e instanceof InputError)) throw e;
      errors.push(e.message);
      return null;
    }
  };
  const v = {
    name: f(() => personName(text(body.name, 'Nama', 150))),
    birthPlace: f(() => text(body.birthPlace, 'Tempat lahir', 80, true)),
    birthDate: f(() => optionalDate(body.birthDate, 'Tanggal lahir')),
    gender: f(() => optionalChoice(body.gender, ['L', 'P'], 'Jenis kelamin')),
    maritalStatus: f(() => optionalChoice(body.maritalStatus, MARITAL, 'Status nikah')),
    education: f(() => text(body.education, 'Pendidikan', 60, true)),
    major: f(() => text(body.major, 'Jurusan', 100, true)),
    phoneWa: f(() => text(body.phoneWa, 'No WA', 30, true)),
    emergencyName: f(() => text(body.emergencyName, 'Kontak darurat', 120, true)),
    emergencyPhone: f(() => text(body.emergencyPhone, 'No kontak darurat', 30, true)),
    emergencyRelation: f(() => text(body.emergencyRelation, 'Hubungan kontak darurat', 60, true)),
    domicileAddress: f(() => text(body.domicileAddress, 'Alamat domisili', 500, true)),
    originRegion: f(() => text(body.originRegion, 'Asal daerah', 100, true)),
    category: f(() => {
      const c = normalizeCategory(body.category);
      ensure(c, 'Kategori wajib diisi.');
      ensure(CATEGORIES.includes(c), 'Kategori tidak valid (pilihan: ' + CATEGORIES.map((k) => CATEGORY_LABELS[k]).join(', ') + ').');
      return c;
    }),
    boronganType: f(() => optionalChoice(body.boronganType, BORONGAN_TYPES, 'Jenis borongan')),
    position: f(() => text(body.position, 'Jabatan', 100)),
    startDate: f(() => optionalDate(body.startDate, 'Tanggal mulai')),
    bpjsKesehatan: f(() => text(body.bpjsKesehatan, 'BPJS Kesehatan', 30, true)),
    bpjsKetenagakerjaan: f(() => text(body.bpjsKetenagakerjaan, 'BPJS Ketenagakerjaan', 30, true)),
    bloodType: f(() => optionalChoice(body.bloodType ? String(body.bloodType).toUpperCase() : body.bloodType, BLOOD_TYPES, 'Golongan darah')),
    shirtSize: f(() => text(body.shirtSize, 'Ukuran baju', 10, true)),
    shoeSize: f(() => text(body.shoeSize, 'Ukuran sepatu', 10, true)),
    bankName: f(() => text(body.bankName, 'Nama bank', 60, true)),
    bankAccountName: f(() => text(body.bankAccountName, 'Nama pemilik rekening', 120, true)),
    foremanId: f(() => optionalId(body.foremanId, 'Mandor')),
    ocrVerified: body.ocrVerified === undefined ? existing?.ocrVerified ?? false : bool(body.ocrVerified),
  };
  // Status kepegawaian: undefined = tidak diubah. Hanya HRD/HO HSE yang boleh menetapkan atau mengubah.
  if (!existing || body.employmentType !== undefined || body.contractEndDate !== undefined) {
    const type = body.employmentType !== undefined ? f(() => optionalChoice(body.employmentType, EMPLOYMENT_TYPES, 'Status kepegawaian')) : existing?.employmentType ?? null;
    let end = body.contractEndDate !== undefined ? f(() => optionalDate(body.contractEndDate, 'Akhir kontrak')) : existing?.contractEndDate ?? null;
    if (type !== 'PKWT') end = null; // PKWTT tidak memiliki akhir kontrak
    const start = v.startDate ?? existing?.startDate;
    f(() => ensure(!end || !start || end >= start, 'Akhir kontrak tidak boleh sebelum tanggal mulai.'));
    const changed = type !== (existing?.employmentType ?? null) || (end?.getTime() ?? null) !== (existing?.contractEndDate ? new Date(existing.contractEndDate).getTime() : null);
    if (changed) f(() => ensure(canSetEmployment(user), 'Status kepegawaian (PKWT/PKWTT) hanya dapat diisi atau diubah oleh HRD / HO HSE.', 403));
    v.employmentType = type;
    v.contractEndDate = end;
  }
  // NIP: undefined = tidak diubah. Opsional agar data lama tetap dapat disimpan sebelum NIP-nya dilengkapi.
  if (!existing || body.nip !== undefined) v.nip = f(() => parseNip(body.nip));
  if (!existing || body.nrp !== undefined) v.nrp = f(() => parseNrp(body.nrp));
  // Field sensitif: undefined = tidak diubah (form edit tidak menampilkan nilai terbuka).
  const sensitive = {};
  if ((!existing && !lateIdentity) || body.nik !== undefined) sensitive.nik = f(() => parseNik(body.nik));
  if ((!existing && !lateIdentity) || body.ktpAddress !== undefined) sensitive.ktpAddress = f(() => text(body.ktpAddress, 'Alamat KTP', 500));
  if (body.npwp !== undefined) sensitive.npwp = f(() => parseNpwp(body.npwp));
  if (body.bankAccount !== undefined) sensitive.bankAccount = f(() => parseBankAccount(body.bankAccount));
  if (body.medicalHistory !== undefined) sensitive.medicalHistory = f(() => text(body.medicalHistory, 'Riwayat penyakit', 1000, true));
  if (v.category !== 'MANPOWER') v.foremanId = null;
  if (v.category !== 'BORONGAN') v.boronganType = null;
  return { v, sensitive };
}

export function encryptSensitive(sensitive) {
  const out = {};
  if (sensitive.nik !== undefined) Object.assign(out, { nikHash: lookupHash(sensitive.nik), nikEnc: encrypt(sensitive.nik), nikLast4: sensitive.nik.slice(-4) });
  if (sensitive.ktpAddress !== undefined) out.ktpAddressEnc = encrypt(sensitive.ktpAddress);
  if (sensitive.bankAccount !== undefined) out.bankAccountEnc = encrypt(sensitive.bankAccount);
  if (sensitive.npwp !== undefined) out.npwpEnc = encrypt(sensitive.npwp);
  if (sensitive.medicalHistory !== undefined) out.medicalHistoryEnc = encrypt(sensitive.medicalHistory);
  return out;
}

// Nama + NIP untuk pesan kepada pengguna (kode internal tidak ditampilkan).
const personLabel = (p) => (p.nip ? `${p.name} (NIP ${p.nip})` : p.name);

export async function checkDuplicate(db, nik, exceptId = null) {
  const dup = await db.personnel.findUnique({ where: { nikHash: lookupHash(nik) }, select: { id: true, name: true, nip: true } });
  if (dup && dup.id !== exceptId) throw new InputError(`NIK sudah terdaftar atas nama ${personLabel(dup)}. Gunakan profil yang ada (satu NIK satu profil).`, 409);
}

async function checkNip(db, nip, exceptId = null) {
  if (!nip) return;
  const dup = await db.personnel.findUnique({ where: { nip }, select: { id: true, name: true } });
  if (dup && dup.id !== exceptId) throw new InputError(`NIP ${nip} sudah dipakai oleh ${dup.name}.`, 409);
}

async function checkNrp(db, nrp, exceptId = null) {
  if (!nrp) return;
  const dup = await db.personnel.findUnique({ where: { nrp }, select: { id: true, name: true } });
  if (dup && dup.id !== exceptId) throw new InputError(`NRP ${nrp} sudah dipakai oleh ${dup.name}.`, 409);
}

/** Borongan & NRP hanya berlaku di site Tabang. Nilai lama personel yang sudah pindah site tetap boleh disimpan. */
export function checkSiteRules(v, siteCode, existing = null) {
  ensure(v.category === existing?.category || categoryAllowed(v.category, siteCode), 'Kategori Borongan hanya untuk site Tabang.');
  ensure(!v.nrp || v.nrp === existing?.nrp || usesNrp(siteCode), 'NRP hanya untuk site Tabang.');
}

async function checkForeman(db, foremanId, selfId) {
  if (!foremanId) return;
  ensure(foremanId !== selfId, 'Personel tidak dapat menjadi mandor dirinya sendiri.');
  const f = await db.personnel.findUnique({ where: { id: foremanId }, select: { id: true } });
  ensure(f, 'Mandor tidak ditemukan.');
}

/** HO HSE boleh menambah karyawan dengan NIK & alamat KTP menyusul; profilnya ditandai "NIK belum diisi". */
export const identityLaterOnCreate = (user) => user?.role === 'HO_HSE';

export async function createPersonnel(user, body, ktpFile, db = null) {
  const siteId = requireSite(user, body.siteId);
  const lateIdentity = identityLaterOnCreate(user);
  if (lateIdentity) for (const k of ['nik', 'ktpAddress']) if (!String(body[k] ?? '').trim()) delete body[k];
  const { v, sensitive } = parsePersonnel(body, null, { user, lateIdentity });
  const run = async (tx) => {
    const site = await siteExists(tx, siteId);
    checkSiteRules(v, site.code);
    if (sensitive.nik) await checkDuplicate(tx, sensitive.nik);
    else {
      // Tanpa NIK, duplikasi dicegah lewat nama di site yang sama.
      const people = await tx.personnel.findMany({ where: { currentSiteId: siteId, isFormer: false }, select: { name: true } });
      const same = people.find((p) => nameKey(p.name) === nameKey(v.name));
      ensure(!same, `${same?.name} sudah ada di site ${site.code}. Isi NIK bila memang orang yang berbeda.`, 409);
    }
    await checkNip(tx, v.nip);
    await checkNrp(tx, v.nrp);
    await checkForeman(tx, v.foremanId);
    const code = await nextNumber(tx, 'personnel', 'PJM-', 6);
    const person = await tx.personnel.create({
      data: { ...v, ...encryptSensitive(sensitive), code, initialSiteId: siteId, currentSiteId: siteId },
    });
    await tx.placement.create({
      data: { personnelId: person.id, siteId, position: v.position, startDate: v.startDate ?? today(), status: 'ACTIVE', notes: 'Penempatan awal', createdBy: user.id },
    });
    const nrp = await assignNrp(tx, person.id, site, v.startDate ?? today());
    if (ktpFile) await saveKtp(tx, user, person, ktpFile);
    await audit(tx, user, { action: 'CREATE', module: 'personnel', recordId: person.id, siteId, after: { ...v, nrp, code, nik: sensitive.nik ? maskNik(sensitive.nik.slice(-4)) : 'menyusul' } });
    return { id: person.id, code };
  };
  return db ? run(db) : prisma.$transaction(run, { timeout: 20000 });
}

async function saveKtp(tx, user, person, file) {
  const [row] = await attachFiles(tx, user, [file], { entityType: 'PERSONNEL', entityId: person.id, siteId: person.currentSiteId, sensitivity: 'KTP', label: 'KTP' });
  await tx.personnel.update({ where: { id: person.id }, data: { ktpFileId: row.id } });
}

export async function updatePersonnel(user, id, body, ktpFile) {
  const existing = await scopedPersonnel(user, id);
  // Field sensitif kosong pada form edit berarti tidak diubah.
  for (const k of ['nik', 'ktpAddress', 'npwp', 'bankAccount', 'medicalHistory']) if (body[k] === '') delete body[k];
  delete body.siteId; // site berubah hanya melalui mutasi

  const { v, sensitive } = parsePersonnel(body, existing, { user });
  return prisma.$transaction(async (tx) => {
    if (sensitive.nik) await checkDuplicate(tx, sensitive.nik, id);
    await checkNip(tx, v.nip, id);
    await checkNrp(tx, v.nrp, id);
    const site = existing.currentSiteId ? await siteExists(tx, existing.currentSiteId) : null;
    checkSiteRules(v, site?.code, existing);
    await checkForeman(tx, v.foremanId, id);
    const enc = encryptSensitive(sensitive);
    await tx.personnel.update({ where: { id }, data: { ...v, ...enc } });
    if (ktpFile) await saveKtp(tx, user, existing, ktpFile);
    const d = diff(existing, { ...v, ...enc });
    if (d.changed || ktpFile) await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: id, siteId: existing.currentSiteId, ...d, note: ktpFile ? 'File KTP diperbarui' : null });
    return { id };
  }, { timeout: 20000 });
}

export async function setWorkStatus(user, id, body, db = null) {
  object(body, ['workStatus', 'note']);
  const status = choice(body.workStatus, WORK_STATUSES, 'Status kerja');
  const existing = await scopedPersonnel(user, id, db ?? undefined);
  const run = async (tx) => {
    await tx.personnel.update({ where: { id }, data: { workStatus: status, isFormer: INACTIVE_STATUSES.includes(status) } });
    if (!INACTIVE_STATUSES.includes(status)) await tx.permitMonitor.updateMany({ where: { personnelId: id, archiveReason: { not: null } }, data: { archiveReason: null, archivedAt: null, archiveNote: null } });
    await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: id, siteId: existing.currentSiteId, before: { workStatus: existing.workStatus }, after: { workStatus: status }, note: text(body.note, 'Catatan', 500, true) });
    return { id, workStatus: status };
  };
  return db ? run(db) : prisma.$transaction(run);
}

// ─── Daftar & pencarian ─────────────────────────────────────────────────────
export function personnelWhere(user, f = {}) {
  const where = { ...siteFilter(user, f.siteId, 'currentSiteId') };
  // Sub-menu Staff / Manpower / Arsip Karyawan; berlaku juga untuk export dengan alamat halaman yang sama.
  const tab = String(f.tab ?? '').toUpperCase();
  if (tab === 'MANPOWER') where.category = { not: 'STAFF' };
  if (f.category && CATEGORIES.includes(f.category)) where.category = f.category;
  if (tab === 'STAFF') where.category = 'STAFF';
  if (f.workStatus && WORK_STATUSES.includes(f.workStatus)) where.workStatus = f.workStatus;
  if (f.employmentType === 'NONE') where.employmentType = null;
  else if (f.employmentType && EMPLOYMENT_TYPES.includes(f.employmentType)) where.employmentType = f.employmentType;
  if (f.nip === 'NONE') where.nip = null;
  else if (f.nip === 'SET') where.nip = { not: null };
  if (f.nik === 'NONE') where.nikHash = null;
  if (f.noCandidates) where.NOT = { permitMonitor: { is: { group: 'CALON' } } };
  if (f.former === '1' || tab === 'ARSIP') where.isFormer = true;
  else if (f.former !== 'all') where.isFormer = false;
  if (f.q) {
    const q = String(f.q).slice(0, 80).trim();
    const nikLike = /^\d{16}$/.test(q);
    where.OR = nikLike
      ? [{ nikHash: lookupHash(q) }]
      : [{ name: { contains: q, mode: 'insensitive' } }, { nip: { contains: q, mode: 'insensitive' } }, { nrp: { contains: q } }, { code: { contains: q, mode: 'insensitive' } }, { position: { contains: q, mode: 'insensitive' } }, ...(/^\d{4}$/.test(q) ? [{ nikLast4: q }] : [])];
  }
  return where;
}

/** Jumlah orang per site untuk satu tampilan (VIEWS), dalam cakupan pengguna: { siteId: jumlah }. */
export async function countBySite(user, view) {
  const rows = await prisma.personnel.groupBy({ by: ['currentSiteId'], where: personnelWhere(user, { tab: view, noCandidates: view !== 'ARSIP' }), _count: true });
  return Object.fromEntries(rows.filter((r) => r.currentSiteId).map((r) => [r.currentSiteId, r._count]));
}

export async function listPersonnel(user, f, { skip = 0, take = 50 } = {}) {
  const where = personnelWhere(user, f);
  const [rows, total] = await Promise.all([
    prisma.personnel.findMany({
      where, skip, take,
      orderBy: [{ name: 'asc' }],
      select: {
        id: true, code: true, nip: true, nrp: true, name: true, nikLast4: true, category: true, boronganType: true, position: true, workStatus: true, isFormer: true, phoneWa: true,
        startDate: true, employmentType: true, contractEndDate: true,
        placements: { where: { endDate: { not: null } }, orderBy: { endDate: 'desc' }, take: 1, select: { endDate: true } },
        currentSite: { select: { code: true, name: true } },
        foreman: { select: { name: true } },
        mcus: { where: { isLatest: true }, take: 1, select: { result: true, validUntil: true, fuDueDate: true } },
        permits: { where: { revokedAt: null }, orderBy: { endDate: 'desc' }, take: 1, select: { endDate: true, number: true } },
        permitMonitor: MONITOR_PERMIT,
      },
    }),
    prisma.personnel.count({ where }),
  ]);
  const now = today();
  return {
    total,
    rows: rows.map((p) => ({
      ...p, permitMonitor: undefined,
      nik: maskNik(p.nikLast4),
      siteName: p.currentSite ? `${p.currentSite.code}` : '-',
      fitness: fitness(p.mcus[0], now),
      permitEnd: currentPermitEnd(p),
      tenure: tenure(p.startDate, tenureEnd(p, now))?.label ?? null,
    })),
  };
}

// Masa kerja mantan personel dihitung sampai penempatan terakhir berakhir.
const tenureEnd = (p, now) => (p.isFormer && p.placements?.[0]?.endDate ? p.placements[0].endDate : now);

export async function pickPersonnel(user, f) {
  const where = personnelWhere(user, { q: f.q, siteId: f.siteId, category: f.category, workStatus: f.workStatus, former: f.former });
  const rows = await prisma.personnel.findMany({
    where, take: 20, orderBy: { name: 'asc' },
    select: { id: true, code: true, nip: true, name: true, position: true, category: true, currentSiteId: true, currentSite: { select: { code: true } } },
  });
  return { rows: rows.map((r) => ({ ...r, siteName: r.currentSite?.code })) };
}

// ─── Detail dengan perlindungan data sensitif ───────────────────────────────
export async function getPersonnel(user, id) {
  await scopedPersonnel(user, id);
  const p = await prisma.personnel.findUnique({
    where: { id },
    include: {
      currentSite: { select: { id: true, code: true, name: true } },
      initialSite: { select: { code: true, name: true } },
      foreman: { select: { id: true, name: true, code: true, nip: true } },
      crew: { select: { id: true, name: true, code: true, nip: true, position: true } },
      placements: { orderBy: { startDate: 'desc' }, include: { site: { select: { code: true, name: true } } } },
      mutations: { orderBy: { createdAt: 'desc' }, include: { toSite: { select: { code: true } } } },
      mcus: { orderBy: [{ mcuDate: 'desc' }, { createdAt: 'desc' }] },
      permits: { orderBy: { endDate: 'desc' }, include: { site: { select: { code: true } } } },
      leaves: { orderBy: { startDate: 'desc' }, take: 20 },
      certificates: { include: { competency: { select: { name: true } } }, orderBy: { expiryDate: 'asc' } },
      mobilizations: { include: { mobilization: { select: { code: true, type: true, departDate: true, status: true, destination: true } } }, orderBy: { id: 'desc' }, take: 20 },
    },
  });
  const siteId = p.currentSiteId;
  const ktp = canSeeSensitive(user, 'KTP', siteId);
  const medical = canSeeSensitive(user, 'MEDICAL', siteId);
  const bank = canSeeSensitive(user, 'BANK', siteId);
  const { nikEnc, nikHash, ktpAddressEnc, bankAccountEnc, medicalHistoryEnc, npwpEnc, ...rest } = p;
  void nikEnc; void nikHash; void ktpAddressEnc;
  const now = today();
  return {
    ...rest,
    nik: maskNik(p.nikLast4),
    npwp: ktp ? maskAccount(decrypt(npwpEnc)) : npwpEnc ? '[dibatasi]' : null,
    tenure: tenure(p.startDate, p.isFormer ? p.placements.find((x) => x.endDate)?.endDate ?? now : now),
    contractDaysLeft: p.employmentType === 'PKWT' && p.contractEndDate ? daysBetween(now, p.contractEndDate) : null,
    bankAccount: bank ? maskAccount(decrypt(bankAccountEnc)) : bankAccountEnc ? '[dibatasi]' : null,
    medicalHistory: medical ? decrypt(medicalHistoryEnc) : medicalHistoryEnc ? '[dibatasi]' : null,
    mcus: p.mcus.map(({ notesEnc, ...m }) => ({ ...m, notes: medical ? decrypt(notesEnc) : notesEnc ? '[dibatasi]' : null })),
    ktpFileId: ktp ? p.ktpFileId : null,
    access: { ktp, medical, bank },
    fitness: fitness(p.mcus.find((m) => m.isLatest), now),
  };
}

/** Tampilkan data sensitif utuh (dicatat di audit log). */
export async function revealSensitive(user, id, kind) {
  const p = await scopedPersonnel(user, id);
  const map = { KTP: ['KTP', () => ({ nik: decrypt(p.nikEnc), ktpAddress: decrypt(p.ktpAddressEnc), npwp: decrypt(p.npwpEnc) })], BANK: ['BANK', () => ({ bankAccount: decrypt(p.bankAccountEnc) })] };
  ensure(Object.hasOwn(map, kind), 'Jenis data tidak valid.');
  if (!canSeeSensitive(user, map[kind][0], p.currentSiteId)) throw new InputError('Anda tidak memiliki akses ke data ini.', 403);
  await audit(null, user, { action: 'VIEW_SENSITIVE', module: 'personnel', recordId: id, siteId: p.currentSiteId, note: kind });
  return map[kind][1]();
}

// ─── Import Excel: preview → tinjau → simpan ────────────────────────────────
const requiredMark = (req) => (req === true ? ' *' : '');

export function importTemplate() {
  const ws = XLSX.utils.aoa_to_sheet([IMPORT_COLUMNS.map(([, h, req]) => h + requiredMark(req))]);
  ws['!cols'] = IMPORT_COLUMNS.map(([, h]) => ({ wch: Math.max(16, h.length + 3) }));
  // Kolom identitas berupa teks agar Excel tidak mengubah 16 digit / menghapus angka 0 di depan.
  const textCols = new Set(['nik', 'nip', 'nrp', 'npwp', 'bankAccount', 'phoneWa', 'emergencyPhone', 'bpjsKesehatan', 'bpjsKetenagakerjaan']);
  IMPORT_COLUMNS.forEach(([field], c) => {
    if (!textCols.has(field)) return;
    for (let r = 1; r <= 1000; r++) ws[XLSX.utils.encode_cell({ r, c })] = { t: 's', v: '', z: '@' };
  });
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 1000, c: IMPORT_COLUMNS.length - 1 } });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Personel');
  const info = XLSX.utils.aoa_to_sheet([
    ['Petunjuk'],
    ['Kolom bertanda * wajib diisi: ' + IMPORT_COLUMNS.filter(([, , r]) => r === true).map(([, h]) => h.replace(/\s*\(.*\)/, '')).join(', ') + '.'],
    ['Kolom lain boleh dikosongkan (atau diisi "-"), termasuk Nama Bank & No Rekening untuk semua kategori.'],
    ['Isian rekening yang tidak valid tidak menggagalkan baris: rekening dilewati dan diberi peringatan, lengkapi kemudian lewat Edit personel.'],
    ['Tanggal boleh YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, atau format tanggal Excel.'],
    ['Format kolom NIK, NIP, NPWP dan No Rekening sebagai Text agar digit tidak berubah (template ini sudah diatur).'],
    ['Kategori: Staff / Harian Kantor / Harian Mandor / Borongan (khusus site Tabang, isi juga Jenis Borongan: Baja / Alumunium).'],
    ['NRP khusus site Tabang. Kosongkan agar dibuat otomatis dari Tanggal Mulai.'],
    ['Jenis kelamin: L/P (Laki-laki/Perempuan). Status nikah: Menikah / Belum menikah / Cerai.'],
    ['Status Kepegawaian: PKWT (kontrak) / PKWTT (tetap) — hanya diproses bila import dilakukan oleh HRD / HO HSE. Akhir Kontrak hanya untuk PKWT.'],
    ['NPWP 15 digit (format lama) atau 16 digit (NIK/NPWP baru); titik dan strip boleh disertakan.'],
    ['NIP opsional dan bebas format (disimpan apa adanya), tetapi tidak boleh sama dengan NIP personel lain.'],
    ['Kode Site mengacu Master Site. NIP Mandor = NIP personel mandor (opsional, khusus Harian Mandor).'],
    ['NIK yang sudah terdaftar tidak akan membuat profil baru.'],
    ['Khusus site Tabang, HO HSE boleh mengosongkan NIK & Alamat KTP bila NRP diisi; lengkapi kemudian lewat Edit personel.'],
    ['Status Kerja: kosong = Active. Non Aktif = tersimpan tanpa penempatan aktif.'],
  ]);
  info['!cols'] = [{ wch: 120 }];
  XLSX.utils.book_append_sheet(wb, info, 'Petunjuk');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

async function validateImport(user, rawRows) {
  ensure(Array.isArray(rawRows) && rawRows.length > 0 && rawRows.length <= 1000, 'Import 1–1000 baris per file.');
  const sites = await prisma.site.findMany({ select: { id: true, code: true } });
  const siteByCode = Object.fromEntries(sites.map((s) => [s.code.toUpperCase(), s.id]));
  const seen = new Map();
  const results = [];
  const mapped = rawRows.map((r) => mapImportRow(r && typeof r === 'object' ? r : {}));
  // Mandor dirujuk dengan NIP; kode internal lama (PJM-xxxxxx) tetap diterima untuk file yang sudah ada.
  const ref = (c) => String(c).trim();
  const foremanRefs = [...new Set(mapped.map((r) => r.foremanRef).filter(Boolean).map(ref))];
  const foremen = await prisma.personnel.findMany({ where: { OR: [{ nip: { in: foremanRefs } }, { code: { in: foremanRefs.map((r) => r.toUpperCase()) } }] }, select: { id: true, code: true, nip: true } });
  const foremanByRef = Object.fromEntries(foremen.flatMap((f) => [[f.code, f.id], ...(f.nip ? [[f.nip, f.id]] : [])]));
  const nips = mapped.map((r) => (r.nip ? ref(r.nip) : null)).filter(Boolean);
  const nipTaken = new Map((await prisma.personnel.findMany({ where: { nip: { in: nips } }, select: { nip: true, name: true } })).map((p) => [p.nip, p.name]));
  const seenNip = new Map();
  const nrps = mapped.map((r) => (r.nrp ? ref(r.nrp) : null)).filter(Boolean);
  const nrpTaken = new Map((await prisma.personnel.findMany({ where: { nrp: { in: nrps } }, select: { nrp: true, name: true } })).map((p) => [p.nrp, p.name]));
  const seenNrp = new Map();
  // Tanpa NIK, orang yang sama hanya bisa dikenali dari NRP dan namanya.
  const activeNames = new Map((await prisma.personnel.findMany({ select: { name: true, currentSiteId: true } })).map((p) => [p.currentSiteId + nameKey(p.name), p.name]));
  for (const [index, row] of mapped.entries()) {
    const { body: normalized, errors, warnings } = normalizeImportRow(row);
    const { siteCode, foremanRef, workStatus = 'ACTIVE', ...body } = normalized;
    if (!['ACTIVE', 'NONAKTIF'].includes(workStatus)) errors.push('Status kerja pada import hanya Active atau Non Aktif.');
    // Rekening tidak pernah menggagalkan baris import: isian yang tidak valid dilewati dengan peringatan.
    for (const [k, label, check] of [
      ['bankName', 'Nama bank', (x) => x.length <= 60],
      ['bankAccount', 'No rekening', (x) => /^\d{5,30}$/.test(x)],
      ['bankAccountName', 'Nama pemilik rekening', (x) => x.length <= 120],
    ]) {
      if (body[k] && !check(body[k])) {
        delete body[k];
        warnings.push(`${label} tidak valid — tidak diimpor.`);
      }
    }
    if (!canSetEmployment(user) && (body.employmentType || body.contractEndDate)) {
      delete body.employmentType;
      delete body.contractEndDate;
      warnings.push('Status kepegawaian diabaikan (hanya HRD / HO HSE yang dapat mengisi).');
    }
    let parsed = null;
    const siteId = siteByCode[String(siteCode ?? '').toUpperCase()];
    if (!siteCode) errors.push('Kode site wajib diisi.');
    else if (!siteId) errors.push(`Kode site "${siteCode}" tidak dikenal.`);
    else {
      try {
        requireSite(user, siteId);
      } catch (e) {
        errors.push(e.message);
      }
    }
    if (foremanRef) {
      const fid = foremanByRef[ref(foremanRef)] ?? foremanByRef[ref(foremanRef).toUpperCase()];
      if (fid) body.foremanId = fid;
      else errors.push(`Mandor dengan NIP "${foremanRef}" tidak ditemukan.`);
    }
    const site = { id: siteId, code: String(siteCode ?? '').toUpperCase() };
    const lateIdentity = identityMayFollow(user.role, site.code, body.nrp);
    const result = parsePersonnel(body, null, { user, errors, lateIdentity });
    if (lateIdentity && !body.nik) {
      const same = activeNames.get(siteId + nameKey(body.name));
      if (same && !nrpTaken.has(body.nrp)) errors.push(`${same} sudah ada di site ${site.code}. Isi NIK bila memang orang yang berbeda.`);
      warnings.push('NIK belum diisi — lengkapi lewat Edit personel.');
    }
    if (lateIdentity && !body.ktpAddress) warnings.push('Alamat KTP belum diisi.');
    if (siteId) {
      try {
        checkSiteRules(result.v, site.code);
      } catch (e) {
        errors.push(e.message);
      }
    }
    if (!errors.length) parsed = { ...result, siteId, site, workStatus };
    let duplicate = null;
    if (parsed) {
      const nik = parsed.sensitive.nik;
      if (nik && seen.has(nik)) errors.push(`NIK ganda dengan baris ${seen.get(nik) + 2}.`);
      if (nik) seen.set(nik, index);
      const dup = nik && await prisma.personnel.findUnique({ where: { nikHash: lookupHash(nik) }, select: { name: true, nip: true } });
      if (dup) duplicate = personLabel(dup);
      const nip = parsed.v.nip;
      if (nip && seenNip.has(nip)) errors.push(`NIP ganda dengan baris ${seenNip.get(nip) + 2}.`);
      if (nip) seenNip.set(nip, index);
      if (nip && !dup && nipTaken.has(nip)) errors.push(`NIP ${nip} sudah dipakai oleh ${nipTaken.get(nip)}.`);
      const nrp = parsed.v.nrp;
      if (nrp && seenNrp.has(nrp)) errors.push(`NRP ganda dengan baris ${seenNrp.get(nrp) + 2}.`);
      if (nrp) seenNrp.set(nrp, index);
      if (nrp && !dup && nrpTaken.has(nrp)) errors.push(`NRP ${nrp} sudah dipakai oleh ${nrpTaken.get(nrp)}.`);
    }
    results.push({ row: index + 2, name: body.name ?? '-', nik: body.nik ? maskNik(String(body.nik).slice(-4)) : '-', siteCode: siteCode ?? '-', category: body.category ?? '-', errors, warnings, duplicate, parsed });
  }
  return results;
}

export async function importPreview(user, rows) {
  const results = await validateImport(user, rows);
  return {
    rows: results.map(({ parsed, ...r }) => { void parsed; return r; }),
    summary: {
      total: results.length,
      valid: results.filter((r) => !r.errors.length && !r.duplicate).length,
      duplicate: results.filter((r) => r.duplicate).length,
      invalid: results.filter((r) => r.errors.length).length,
    },
  };
}

export async function importCommit(user, rows) {
  const results = await validateImport(user, rows);
  const ok = results.filter((r) => !r.errors.length && !r.duplicate);
  ensure(ok.length > 0, 'Tidak ada baris valid untuk disimpan.');
  const created = await prisma.$transaction(async (tx) => {
    const codes = [];
    // NRP dari file disimpan lebih dulu agar nomor otomatis tidak mengambil nomor yang sudah tertulis.
    for (const r of [...ok.filter((x) => x.parsed.v.nrp), ...ok.filter((x) => !x.parsed.v.nrp)]) {
      const { v, sensitive, workStatus } = r.parsed;
      const inactive = INACTIVE_STATUSES.includes(workStatus);
      const startDate = v.startDate ?? today();
      const code = await nextNumber(tx, 'personnel', 'PJM-', 6);
      const person = await tx.personnel.create({ data: { ...v, ...encryptSensitive(sensitive), code, workStatus, isFormer: inactive, initialSiteId: r.parsed.siteId, currentSiteId: r.parsed.siteId } });
      await tx.placement.create({ data: { personnelId: person.id, siteId: r.parsed.siteId, position: v.position, startDate, ...(inactive ? { status: 'ENDED', endDate: startDate, endReason: 'LAINNYA', notes: 'Import Excel — non aktif' } : { status: 'ACTIVE', notes: 'Import Excel' }), createdBy: user.id } });
      await assignNrp(tx, person.id, r.parsed.site, startDate);
      codes.push(code);
    }
    await audit(tx, user, { action: 'IMPORT', module: 'personnel', note: `Import ${codes.length} personel (${results.length - ok.length} baris dilewati)`, after: { codes } });
    return codes;
  }, { timeout: 120000 });
  return { created: created.length, skipped: results.length - ok.length };
}

// ─── Export ─────────────────────────────────────────────────────────────────
export async function exportPersonnel(user, f) {
  const rows = await prisma.personnel.findMany({
    where: personnelWhere(user, f), orderBy: { name: 'asc' }, take: 10000,
    include: {
      currentSite: { select: { code: true } }, foreman: { select: { nip: true } },
      placements: { where: { endDate: { not: null } }, orderBy: { endDate: 'desc' }, take: 1, select: { endDate: true } },
    },
  });
  const now = today();
  const ktpAll = siteScope(user) === null && canSeeSensitive(user, 'KTP');
  const data = rows.map((p) => {
    const ktp = ktpAll || canSeeSensitive(user, 'KTP', p.currentSiteId);
    return {
      NIP: p.nip, NRP: p.nrp, NIK: ktp ? decrypt(p.nikEnc) : maskNik(p.nikLast4), Nama: p.name, 'Tempat Lahir': p.birthPlace, 'Tanggal Lahir': iso(p.birthDate),
      'Jenis Kelamin': p.gender, 'Status Nikah': p.maritalStatus, Pendidikan: p.education, Jurusan: p.major, 'No WA': p.phoneWa,
      'Kontak Darurat': p.emergencyName, 'No Kontak Darurat': p.emergencyPhone, 'Alamat KTP': ktp ? decrypt(p.ktpAddressEnc) : '[dibatasi]',
      'Alamat Domisili': p.domicileAddress, 'Asal Daerah': p.originRegion, Kategori: CATEGORY_LABELS[p.category] ?? p.category, 'Jenis Borongan': p.boronganType, Jabatan: p.position, Site: p.currentSite?.code,
      'Tanggal Mulai': iso(p.startDate), 'Masa Kerja': tenure(p.startDate, tenureEnd(p, now))?.label ?? '',
      'Status Kepegawaian': p.employmentType, 'Akhir Kontrak': iso(p.contractEndDate), 'Status Kerja': p.workStatus,
      NPWP: p.npwpEnc ? (ktp ? decrypt(p.npwpEnc) : '[dibatasi]') : '', 'BPJS Kesehatan': p.bpjsKesehatan, 'BPJS Ketenagakerjaan': p.bpjsKetenagakerjaan,
      'Gol Darah': p.bloodType, 'Ukuran Baju': p.shirtSize, 'Ukuran Sepatu': p.shoeSize, 'NIP Mandor': p.foreman?.nip, 'Mantan Personel': p.isFormer ? 'Ya' : '',
    };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'Personel');
  await audit(null, user, { action: 'EXPORT', module: 'personnel', note: `Export ${rows.length} personel` });
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

// ─── Integrasi: umpan perubahan untuk salinan lokal aplikasi lain ───────────
// Hanya field non-sensitif (tanpa NIK utuh, alamat KTP, rekening, NPWP, data medis).
// Riwayat penempatan ikut dikirim: ERP menurunkan penugasan proyek dari penempatan site (proyek ERP ditautkan ke site).
// Hasil & masa berlaku MCU terakhir (tanpa catatan medis) dan permit (tanpa nomor) dipakai ERP untuk menandai
// absensi/pengambilan BBM oleh personel MCU tidak berlaku atau SIMPER kedaluwarsa (tanda saja, tidak memblokir).
// Setiap perubahan penempatan, MCU dan permit juga memperbarui updatedAt personel agar terbawa umpan ini.
// Rekening hanya dikirim sebagai tanda `hasBankAccount` (terisi/belum) untuk peringatan payroll ERP, tanpa nomornya.
const SYNC_SELECT = {
  id: true, code: true, nip: true, name: true, nikLast4: true, category: true, position: true, workStatus: true, isFormer: true,
  employmentType: true, contractEndDate: true, startDate: true, phoneWa: true, bankName: true, bankAccountEnc: true,
  bpjsKesehatan: true, bpjsKetenagakerjaan: true, updatedAt: true,
  currentSite: { select: { id: true, code: true, name: true, isHo: true } },
  placements: {
    orderBy: { startDate: 'asc' },
    select: { id: true, siteId: true, position: true, startDate: true, endDate: true, status: true, site: { select: { code: true, isHo: true } } },
  },
  mcus: { where: { isLatest: true }, take: 1, select: { result: true, validUntil: true } },
  permits: { select: { id: true, siteId: true, permitType: true, startDate: true, endDate: true, revokedAt: true } },
};

export const syncRow = ({ currentSite, placements, mcus, permits, nikHash, bankAccountEnc, ...p }) => {
  void nikHash;
  return {
    ...p,
    hasBankAccount: Boolean(bankAccountEnc),
    siteId: currentSite?.id ?? null,
    siteCode: currentSite?.code ?? null,
    siteName: currentSite?.name ?? null,
    siteIsHo: currentSite?.isHo ?? false,
    placements: placements.map(({ site, ...pl }) => ({ ...pl, siteCode: site.code, siteIsHo: site.isHo })),
    mcu: mcus[0] ?? null,
    permits,
  };
};

/**
 * Perubahan personel berurutan (updatedAt, id) setelah kursor. Tanpa kursor = seluruh data.
 * `ids` (dipisah koma, maks. 100) = ambil baris tertentu, mis. tepat setelah disimpan dari aplikasi lain.
 * `next` berisi kursor halaman berikutnya, null bila sudah habis.
 */
export async function personnelChanges({ since, after, limit, ids } = {}) {
  if (ids) {
    const list = String(ids).split(',').map((x) => x.trim()).filter(Boolean);
    ensure(list.length <= 100, 'Maksimal 100 ID per permintaan.');
    const rows = await prisma.personnel.findMany({ where: { id: { in: list } }, select: SYNC_SELECT });
    return { rows: rows.map(syncRow), next: null };
  }
  const take = Math.min(500, Math.max(1, parseInt(limit ?? '500', 10) || 500));
  let where = {};
  if (since) {
    const at = new Date(since);
    ensure(Number.isFinite(at.getTime()), 'Kursor sinkronisasi tidak valid.');
    where = { OR: [{ updatedAt: { gt: at } }, { updatedAt: at, id: { gt: String(after ?? '') } }] };
  }
  const rows = await prisma.personnel.findMany({ where, orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take, select: SYNC_SELECT });
  const last = rows.at(-1);
  return {
    rows: rows.map(syncRow),
    next: rows.length === take ? { since: last.updatedAt.toISOString(), after: last.id } : null,
  };
}

/** Cocokkan NIK (dicari lewat HMAC) ke profil personel (baris sinkronisasi). Dipakai untuk menautkan data lama aplikasi lain. */
export async function lookupByNik(body) {
  object(body, ['niks']);
  ensure(Array.isArray(body.niks) && body.niks.length <= 1000, 'Kirim 0–1000 NIK.');
  const hashes = body.niks.map((n) => (/^\d{16}$/.test(String(n ?? '')) ? lookupHash(String(n)) : null));
  const found = await prisma.personnel.findMany({ where: { nikHash: { in: hashes.filter(Boolean) } }, select: { ...SYNC_SELECT, nikHash: true } });
  const byHash = new Map(found.map((p) => [p.nikHash, syncRow(p)]));
  return { matches: hashes.map((h) => (h ? byHash.get(h) ?? null : null)) };
}

/** File KTP personel (dicatat sebagai VIEW_SENSITIVE). */
export async function ktpFile(user, id) {
  const p = await scopedPersonnel(user, id);
  if (!canSeeSensitive(user, 'KTP', p.currentSiteId)) throw new InputError('Anda tidak memiliki akses ke data ini.', 403);
  ensure(p.ktpFileId, 'File KTP belum diunggah.', 404);
  const row = await prisma.fileObject.findUnique({ where: { id: p.ktpFileId } });
  ensure(row, 'File tidak ditemukan.', 404);
  await audit(null, user, { action: 'VIEW_SENSITIVE', module: 'files', recordId: row.id, siteId: row.siteId, note: 'KTP ' + row.fileName });
  return row;
}

export async function salaryMatrix() {
  return getSetting('access.salary');
}
