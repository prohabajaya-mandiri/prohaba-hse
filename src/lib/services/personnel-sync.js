import { createHash } from 'node:crypto';
import { prisma } from '../prisma.js';
import { canSeeSensitive, canSetEmployment, canSyncPersonnel, siteWhere } from '../access.js';
import { audit } from '../audit.js';
import { decrypt } from '../crypto.js';
import { addDays, formatDate, iso, today, todayIso, toDate } from '../dates.js';
import { usesNrp } from '../domain/nrp.js';
import { categoriesFor, INACTIVE_STATUSES } from '../domain/personnel.js';
import { buildPersonnelExport, exportColumns, exportRow, periodLabel, personnelReport } from '../domain/personnel-export.js';
import { CODE_HEADER, COLUMN_GROUPS, DATA_KINDS, DEFAULT_GROUPS } from '../domain/personnel-groups.js';
import { planSync, showValue } from '../domain/personnel-sync.js';
import { labelOf } from '../labels.js';
import { array, ensure, InputError, object, optionalDate } from '../validation.js';
import { checkSiteRules, parsePersonnel, personnelWhere, updatePersonnel } from './personnel.js';
import { currentPermitEnd, MONITOR_PERMIT } from './permit-status.js';

const allow = (user) => ensure(canSyncPersonnel(user), 'Fitur ini hanya untuk HO HSE, HRD, dan HSE Site.', 403);
const picked = (value, options, fallback) => {
  const list = String(value ?? '').split(',').filter((v) => Object.hasOwn(options, v));
  return list.length ? list : fallback;
};

/** Pilihan dari jendela Export (query string). Rekening hanya untuk peran yang boleh melihatnya. */
function exportOptions(user, q) {
  const to = optionalDate(q.sampai, 'Tanggal akhir') ?? today();
  const from = optionalDate(q.dari, 'Tanggal awal') ?? addDays(to, -6);
  ensure(from <= to, 'Tanggal awal tidak boleh setelah tanggal akhir.');
  return {
    kinds: picked(q.data, DATA_KINDS, Object.keys(DATA_KINDS)), siteId: q.siteId ? String(q.siteId) : '', from, to,
    groups: picked(q.kolom, COLUMN_GROUPS, DEFAULT_GROUPS).filter((g) => g !== 'rekening' || canSeeSensitive(user, 'BANK')),
  };
}

const INCLUDE = {
  currentSite: { select: { code: true, name: true } }, foreman: { select: { nip: true, code: true } },
  mcus: { where: { isLatest: true }, take: 1, select: { validUntil: true } },
  permits: { where: { revokedAt: null }, orderBy: { endDate: 'desc' }, take: 1, select: { endDate: true } },
  permitMonitor: MONITOR_PERMIT,
};

/** Nilai terbuka satu orang untuk laporan dan Excel. */
const openRow = (user) => (p) => {
  const ktp = canSeeSensitive(user, 'KTP', p.currentSiteId);
  const bank = canSeeSensitive(user, 'BANK', p.currentSiteId);
  const read = (ok, value) => (ok && value ? decrypt(value) : null);
  return {
    ...p, siteCode: p.currentSite?.code ?? '', siteName: p.currentSite?.name ?? '',
    nik: read(ktp, p.nikEnc), ktpAddress: read(ktp, p.ktpAddressEnc), npwp: read(ktp, p.npwpEnc), bankAccount: read(bank, p.bankAccountEnc),
    employeeNo: (usesNrp(p.currentSite?.code) && p.nrp) || p.nip || p.nrp, foremanRef: p.foreman?.nip ?? p.foreman?.code ?? null,
    mcuEnd: p.mcus[0]?.validUntil ?? null, permitEnd: currentPermitEnd(p) ?? null,
  };
};

const kindWhere = (kinds) => (kinds.length > 1 ? {} : { category: kinds[0] === 'STAFF' ? 'STAFF' : { not: 'STAFF' } });

/** Yang sudah keluar. Tanggalnya dari arsip, penempatan yang berakhir, atau catatan perubahan status. */
async function leavers(user, { kinds, siteId, from }) {
  const rows = await prisma.personnel.findMany({
    where: { ...personnelWhere(user, { siteId, former: '1', noCandidates: true }), ...kindWhere(kinds) },
    select: {
      id: true, name: true, position: true, workStatus: true, currentSite: { select: { code: true } }, permitMonitor: { select: { archivedAt: true } },
      placements: { orderBy: { startDate: 'desc' }, take: 5, select: { status: true, endDate: true, notes: true } },
    },
  });
  if (!rows.length) return [];
  const logs = await prisma.auditLog.findMany({
    where: { module: 'personnel', action: 'UPDATE', createdAt: { gte: addDays(from, -1) }, recordId: { in: rows.map((p) => p.id) } },
    orderBy: { createdAt: 'asc' }, select: { recordId: true, createdAt: true, after: true },
  });
  const logged = new Map(logs.filter((l) => INACTIVE_STATUSES.includes(l.after?.workStatus)).map((l) => [l.recordId, toDate(todayIso(l.createdAt))]));
  return rows.map((p) => {
    // Orang yang diimpor langsung sebagai Non Aktif keluar sebelum tercatat di aplikasi; tanggalnya tidak diketahui.
    const imported = p.placements.some((x) => x.notes?.startsWith('Import Excel — non aktif'));
    const ended = imported || p.placements.some((x) => x.status === 'ACTIVE') ? null : p.placements.find((x) => x.endDate)?.endDate;
    return { name: p.name, position: p.position, siteCode: p.currentSite?.code ?? '', reason: labelOf(p.workStatus), date: p.permitMonitor?.archivedAt ?? ended ?? logged.get(p.id) ?? null };
  });
}

export async function loadReport(user, q) {
  allow(user);
  const options = exportOptions(user, q);
  const [rows, left, sites] = await Promise.all([
    prisma.personnel.findMany({ where: { ...personnelWhere(user, { siteId: options.siteId, noCandidates: true }), ...kindWhere(options.kinds) }, orderBy: { name: 'asc' }, take: 10000, include: INCLUDE }),
    leavers(user, options),
    prisma.site.findMany({ where: siteWhere(user, 'id'), select: { id: true, code: true, name: true }, orderBy: [{ isHo: 'desc' }, { name: 'asc' }] }),
  ]);
  const people = rows.map(openRow(user));
  const now = today();
  return { options, people, now, site: sites.find((s) => s.id === options.siteId) ?? (sites.length === 1 ? sites[0] : null), report: personnelReport({ people, left, sites, from: options.from, to: options.to, now }) };
}

function columnsFor(people, groups) {
  const positions = new Map(people.map((p) => p.position?.trim()).filter((p) => p && !/^belum diisi$/i.test(p)).map((p) => [p.toLowerCase(), p]));
  const codes = [...new Set(people.map((p) => p.siteCode))];
  return exportColumns({ sites: [], categories: categoriesFor(codes.length ? codes : ['']), positions: [...positions.values()].sort((a, b) => a.localeCompare(b, 'id')) }, groups);
}

export async function exportWorkbook(user, q) {
  const { options, people, now, report } = await loadReport(user, q);
  const file = buildPersonnelExport({ people, kinds: options.kinds, columns: columnsFor(people, options.groups), report, period: periodLabel(options.from, options.to), stamp: formatDate(now) });
  await audit(null, user, { action: 'EXPORT', module: 'personnel', note: `Export ${people.length} karyawan (${options.kinds.map((k) => DATA_KINDS[k]).join(', ')}; kolom ${options.groups.map((g) => COLUMN_GROUPS[g]).join(', ')})` });
  return file;
}

// ─── Sinkron dari Excel ─────────────────────────────────────────────────────
const KEEP = [
  'name', 'birthPlace', 'gender', 'maritalStatus', 'education', 'major', 'phoneWa', 'emergencyName', 'emergencyPhone', 'emergencyRelation', 'domicileAddress', 'originRegion',
  'category', 'boronganType', 'position', 'bpjsKesehatan', 'bpjsKetenagakerjaan', 'bloodType', 'shirtSize', 'shoeSize', 'bankName', 'bankAccountName', 'foremanId',
];

/** Isian lengkap untuk updatePersonnel: data sekarang ditimpa perubahan yang disetujui. */
function editBody(p, changes, foremen) {
  const body = { ...Object.fromEntries(KEEP.map((k) => [k, p[k]])), birthDate: iso(p.birthDate), startDate: iso(p.startDate) };
  for (const { field, to } of changes) {
    if (field === 'foremanRef') body.foremanId = foremen.get(to.toUpperCase());
    else body[field] = to;
  }
  return body;
}

async function build(user, body, db = prisma) {
  allow(user);
  const items = array(body.items, 'Baris yang berubah', 1000).map((it) => {
    object(it, ['sheet', 'row', 'base']);
    ensure(it.row && typeof it.row === 'object' && (it.base === null || typeof it.base === 'object'), 'Isi file tidak valid.');
    return { sheet: String(it.sheet ?? '').slice(0, 60), row: it.row, base: it.base };
  });
  const codes = items.map((it) => String(it.row[CODE_HEADER] ?? '').trim()).filter(Boolean);
  const rows = (await db.personnel.findMany({ where: { code: { in: codes }, ...siteWhere(user, 'currentSiteId') }, include: INCLUDE })).map(openRow(user));
  const columns = columnsFor(rows, Object.keys(COLUMN_GROUPS));
  const people = new Map(rows.map((p) => [p.code, { ...p, current: exportRow(columns, p) }]));
  const plan = planSync(items, people);

  const refs = plan.flatMap((r) => r.changes.filter((c) => c.field === 'foremanRef').map((c) => c.to));
  const found = refs.length ? await db.personnel.findMany({ where: { OR: [{ nip: { in: refs } }, { code: { in: refs.map((r) => r.toUpperCase()) } }] }, select: { id: true, nip: true, code: true } }) : [];
  const foremen = new Map(found.flatMap((f) => [[f.code, f.id], ...(f.nip ? [[f.nip.toUpperCase(), f.id]] : [])]));
  for (const r of plan) {
    const p = people.get(r.code);
    if (!p) continue;
    // Isian di luar hak pengguna dilewati, agar perbaikan lain di baris yang sama tetap bisa disimpan.
    const skip = (locked, note) => {
      if (!r.changes.some((c) => locked(c.field))) return;
      r.changes = r.changes.filter((c) => !locked(c.field));
      r.warnings.push(note);
    };
    if (!canSeeSensitive(user, 'BANK')) skip((f) => f.startsWith('bank'), 'Rekening hanya dapat diubah oleh HRD.');
    if (!canSetEmployment(user)) skip((f) => ['employmentType', 'contractEndDate'].includes(f), 'Status kepegawaian dan akhir kontrak hanya dapat diubah oleh HRD atau HO HSE.');
    const edit = editBody(p, r.changes, foremen);
    const { v } = parsePersonnel(edit, p, { user, errors: r.errors });
    for (const c of r.changes) {
      if (c.field === 'foremanRef' && !edit.foremanId) r.errors.push(`Mandor dengan NIP "${c.to}" tidak ditemukan.`);
      if (c.field === 'contractEndDate' && !r.errors.length && !v.contractEndDate) r.errors.push('Akhir kontrak hanya untuk status PKWT.');
    }
    try {
      checkSiteRules(v, p.siteCode, p);
    } catch (e) {
      r.errors.push(e.message);
    }
    r.errors = [...new Set(r.errors)];
  }
  const version = createHash('sha256').update(JSON.stringify(plan.map((r) => [r.code, r.changes]))).digest('hex');
  return { plan, people, foremen, version };
}

export async function previewSync(user, body) {
  const { plan, version } = await build(user, body);
  return { version, rows: plan.map((r) => ({ ...r, changes: r.changes.map((c) => ({ ...c, from: showValue(c.field, c.from), to: showValue(c.field, c.to) })) })) };
}

/** apply: ["KODE|kolom"] yang dicentang. Semua tersimpan, atau tidak sama sekali. */
export async function commitSync(user, body) {
  const apply = new Set(array(body.apply, 'Perubahan yang dicentang', 20000).map(String));
  return prisma.$transaction(async (tx) => {
    const { plan, people, foremen, version } = await build(user, body, tx);
    ensure(version === body.version, 'Data di aplikasi berubah sejak diperiksa. Unggah filenya sekali lagi.', 409);
    let fields = 0, saved = 0;
    for (const r of plan) {
      const changes = r.changes.filter((c) => apply.has(`${r.code}|${c.field}`));
      if (!changes.length) continue;
      ensure(!r.errors.length, `${r.name}: ${r.errors.join(' ')}`);
      const p = people.get(r.code);
      try {
        await updatePersonnel(user, p.id, editBody(p, changes, foremen), null, tx);
      } catch (e) {
        throw e instanceof InputError ? new InputError(`${r.name}: ${e.message}`, e.status) : e;
      }
      saved++;
      fields += changes.length;
    }
    ensure(saved, 'Tidak ada perubahan yang dicentang.');
    await audit(tx, user, { action: 'IMPORT', module: 'personnel', note: `Sinkron Excel: ${fields} isian pada ${saved} karyawan` });
    return { saved, fields };
  }, { timeout: 120000 });
}
