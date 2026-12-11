import * as XLSX from 'xlsx';
import { prisma } from '../prisma.js';
import { canSeeSensitive, siteFilter } from '../access.js';
import { actorName, audit, diff } from '../audit.js';
import { decrypt, encrypt } from '../crypto.js';
import { daysBetween, iso, today } from '../dates.js';
import { NRP_SITES } from '../domain/nrp.js';
import { nameKey, normalizeDate } from '../domain/personnel.js';
import { ARCHIVE_REASONS, archiveReasonOf, candidateStep, employeeStatus, healthOf, inProgress, migrationGaps, parseDecision, STAGES, withHistory } from '../domain/workforce.js';
import { arrivalFromNrp, kelompokOf, LOCATIONS, MONITOR_COLUMNS, MONITOR_GROUPS, nameScore, parseMonitorRow, SCORE_ASK, SCORE_AUTO, validFileUrl, withAutoStatus } from '../domain/permit-monitor.js';
import { nextNumber } from '../sequence.js';
import { array, bool, choice, date, ensure, InputError, object, optionalChoice, optionalDate, text } from '../validation.js';
import { archivePerson, restorePerson } from './archive.js';
import { requireSite, scopedPersonnel } from './common.js';
import { includeCrews, pickCrew } from './crews.js';
import { recordMcuResult } from './mcu.js';
import { assignNrp } from './nrp.js';
import { checkDuplicate, encryptSensitive, parsePersonnel } from './personnel.js';

/** Site yang memakai pantauan permit dan boleh dilihat pengguna (Tabang), atau null. */
export async function monitorSite(user) {
  return prisma.site.findFirst({ where: { code: { in: NRP_SITES }, AND: siteFilter(user, undefined, 'id') }, select: { id: true, code: true, name: true } });
}

/** Catatan dapat memuat data medis, jadi pantauan hanya diubah oleh peran yang boleh melihatnya. */
export const canEditMonitor = (user, siteId) => canSeeSensitive(user, 'MEDICAL', siteId);

const CANDIDATE = { permitMonitor: { is: { group: 'CALON' } } };
/** Calon dikenali dari pantauan; Staff/Manpower dari kategori, jadi karyawan lama tanpa pantauan tetap tampil. */
const viewWhere = (site, view) => ({
  currentSiteId: site.id, isFormer: view === 'ARSIP',
  ...(view === 'ARSIP' ? {} : view === 'CALON' ? CANDIDATE : { NOT: CANDIDATE }),
  ...(view === 'STAFF' ? { category: 'STAFF' } : view === 'MANPOWER' ? { category: { not: 'STAFF' } } : {}),
});
const ROW = {
  id: true, nrp: true, name: true, position: true, category: true, boronganType: true, workStatus: true, startDate: true, permitMonitor: true,
  foreman: { select: { name: true } },
  mcus: { where: { isLatest: true }, take: 1, select: { result: true, stage: true, mcuDate: true, resultDate: true, validUntil: true, fuDueDate: true, fuDoctors: true, clinic: true } },
  permits: { where: { revokedAt: null, kind: 'PERMIT' }, orderBy: { endDate: 'desc' }, take: 1, select: { endDate: true } },
  placements: { where: { endDate: { not: null } }, orderBy: { endDate: 'desc' }, take: 1, select: { endDate: true } },
};

const toRow = (p, notes, now) => {
  const { progressNoteEnc, checkNoteEnc, personnelId, ...m } = p.permitMonitor ?? { group: p.category === 'STAFF' ? 'STAFF' : 'MANPOWER', history: [] };
  void personnelId;
  const note = (v) => (v ? (notes ? decrypt(v) : '[dibatasi]') : null);
  const latest = p.mcus[0] ?? null;
  const health = healthOf(m, latest);
  const { status, end, dateMissing } = employeeStatus(m, { health, permitEnd: p.permits[0]?.endDate, today: now });
  return {
    ...m, id: p.id, nrp: p.nrp, name: p.name, position: p.position, category: p.category, boronganType: p.boronganType, workStatus: p.workStatus, kelompok: kelompokOf(p),
    crew: m.crew ?? p.foreman?.name ?? null, health, mcu: latest, status, end, dateMissing,
    step: m.group === 'CALON' ? candidateStep(m, health) : null,
    endLeft: end ? daysBetween(now, end) : null,
    daysLeft: m.permitEnd ? daysBetween(now, m.permitEnd) : null,
    reason: archiveReasonOf(p), leftAt: m.archivedAt ?? p.placements[0]?.endDate ?? null,
    progressNote: note(progressNoteEnc), checkNote: note(checkNoteEnc),
  };
};

const tally = (rows, key) => rows.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] ?? 0) + 1 }), {});

/** Daftar satu tampilan. Status dihitung, jadi penyaringan status dilakukan setelah data dibaca (satu site). */
export async function listWorkforce(user, site, view, f = {}) {
  const q = String(f.q ?? '').slice(0, 80).trim();
  const like = { contains: q, mode: 'insensitive' };
  const people = await prisma.personnel.findMany({
    where: { AND: [viewWhere(site, view), q ? { OR: [{ name: like }, { nrp: { contains: q } }, { nip: like }, { position: like }, { foreman: { name: like } }, { permitMonitor: { crew: like } }] } : {}] },
    orderBy: view === 'ARSIP' ? [{ name: 'asc' }] : [{ permitMonitor: { sortOrder: { sort: 'asc', nulls: 'last' } } }, { name: 'asc' }],
    take: 2000, select: ROW,
  });
  const notes = canSeeSensitive(user, 'MEDICAL', site.id);
  const now = today();
  const all = people.map((p) => toRow(p, notes, now));
  const kinds = tally(all, 'category');
  const types = tally(all.filter((r) => r.category === 'BORONGAN'), 'boronganType');
  const inKind = view !== 'MANPOWER' ? all : all.filter((r) => (!f.jenis || r.category === f.jenis) && (f.jenis !== 'BORONGAN' || !f.borongan || r.boronganType === f.borongan));
  const key = view === 'CALON' ? 'step' : view === 'ARSIP' ? 'reason' : 'status';
  return { rows: f.status ? inKind.filter((r) => r[key] === f.status) : inKind, total: inKind.length, everyone: all.length, statuses: tally(inKind, key), kinds, types };
}

/** Tahapan permit untuk halaman profil; null bila personel di luar alur Tabang. */
export async function personWorkforce(user, id) {
  const p = await prisma.personnel.findUnique({ where: { id }, select: { ...ROW, isFormer: true, currentSiteId: true, currentSite: { select: { code: true } } } });
  if (!p || !NRP_SITES.includes(p.currentSite?.code)) return null;
  return { ...toRow(p, canSeeSensitive(user, 'MEDICAL', p.currentSiteId), today()), isFormer: p.isFormer };
}

const encryptNotes = ({ progressNote, checkNote, ...rest }) => ({
  ...rest,
  ...(progressNote !== undefined ? { progressNoteEnc: progressNote ? encrypt(progressNote) : null } : {}),
  ...(checkNote !== undefined ? { checkNoteEnc: checkNote ? encrypt(checkNote) : null } : {}),
});

async function editable(user, id) {
  const person = await scopedPersonnel(user, id, prisma, { id: true, name: true, category: true, workStatus: true, isFormer: true, permitMonitor: true, currentSite: { select: { code: true } } });
  ensure(NRP_SITES.includes(person.currentSite?.code), 'Alur ini hanya untuk karyawan site Tabang.');
  if (!canEditMonitor(user, person.currentSiteId)) throw new InputError('Hanya HSE Site dan HO HSE yang dapat mengubah data ini.', 403);
  return person;
}
const groupOf = (person) => person.permitMonitor?.group ?? (person.category === 'STAFF' ? 'STAFF' : 'MANPOWER');
const saveMonitor = (tx, user, id, group, data) => tx.permitMonitor.upsert({ where: { personnelId: id }, create: { personnelId: id, group, ...data, updatedBy: user.id }, update: { ...data, updatedBy: user.id } });

const DATES = { permitEnd: 'Permit berlaku s/d', ...Object.fromEntries(STAGES.map(([, d, label]) => [d, 'Tanggal ' + label])) };
const TEXTS = { remark: ['Keterangan', 120], progressNote: ['Catatan progress', 1000], checkNote: ['Catatan cek manual', 1000] };

/** Ubah tahapan, tanggal (semuanya opsional), dan catatan. Hasil MCU diisi lewat recordMcuResult. */
export async function updateMonitor(user, id, body) {
  const person = await editable(user, id);
  ensure(!person.isFormer, 'Kembalikan karyawan dari Arsip sebelum mengubah tahapannya.', 409);
  object(body, [...STAGES.map(([k]) => k), ...Object.keys(DATES), ...Object.keys(TEXTS), 'crew', 'location', 'inductionUrl', 'checked']);
  const m = person.permitMonitor ?? {};
  let patch = {};
  for (const [k] of STAGES) if (body[k] !== undefined) patch[k] = bool(body[k]);
  for (const [k, label] of Object.entries(DATES)) if (body[k] !== undefined) patch[k] = optionalDate(body[k], label);
  for (const [k, [label, max]] of Object.entries(TEXTS)) if (body[k] !== undefined) patch[k] = text(body[k], label, max, true);
  if (body.crew !== undefined) patch.crew = await pickCrew(body.crew, m.crew);
  if (body.location !== undefined) patch.location = optionalChoice(body.location, LOCATIONS, 'Posisi');
  if (body.inductionUrl !== undefined) {
    patch.inductionUrl = text(body.inductionUrl, 'Link berkas induksi', 500, true);
    ensure(!patch.inductionUrl || validFileUrl(patch.inductionUrl), 'Link berkas harus tautan Google Drive (https://drive.google.com/…).');
  }
  // Cek manual ke tautan pantauan (dashboard AMM, induksi, admin engineering): dicatat kapan dan oleh siapa.
  if (bool(body.checked)) Object.assign(patch, { checkedAt: new Date(), checkedBy: actorName(user) });
  // Di spreadsheet, WAITING PERMIT selalu mengikuti INDUKSI.
  if (patch.induction !== undefined) patch.waiting = patch.induction;
  patch = withAutoStatus(m, patch);
  if (patch.released && !m.released) {
    // Permit baru rilis: masa berlaku lama yang sudah lewat masuk riwayat, bukan dipakai lagi.
    patch.renewalAt = null;
    const same = patch.permitEnd === undefined || iso(patch.permitEnd) === iso(m.permitEnd);
    if (m.permitEnd && m.permitEnd < today() && same) patch.permitEnd = null;
    if (m.permitEnd && patch.permitEnd !== undefined && iso(patch.permitEnd) !== iso(m.permitEnd)) patch.history = withHistory({ history: m.history, permitEnd: m.permitEnd });
  }
  const data = encryptNotes(patch);
  return prisma.$transaction(async (tx) => {
    await saveMonitor(tx, user, id, groupOf(person), data);
    const changes = diff(m, data);
    if (changes.changed) await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: id, siteId: person.currentSiteId, ...changes, note: 'Tahapan permit' });
    return { id };
  });
}

async function migrateCandidate(user, person) {
  const m = person.permitMonitor;
  ensure(m?.group === 'CALON' && !person.isFormer, 'Hanya calon yang dapat dimigrasi.', 409);
  const latest = await prisma.mcuRecord.findFirst({ where: { personnelId: person.id, isLatest: true }, select: { result: true } });
  const gaps = migrationGaps(m, healthOf(m, latest));
  ensure(!gaps.length, `Belum bisa dimigrasi: ${gaps.join('; ')}.`);
  const group = person.category === 'STAFF' ? 'STAFF' : 'MANPOWER';
  const workStatus = person.workStatus === 'MCU' ? 'ACTIVE' : person.workStatus;
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.permitMonitor.updateMany({ where: { personnelId: person.id, group: 'CALON' }, data: { group, condition: m.mcuState ?? 'FIT', sortOrder: null, permitState: 'NEW HIRE', updatedBy: user.id } });
    ensure(count, 'Calon ini sudah dimigrasi.', 409);
    await tx.personnel.update({ where: { id: person.id }, data: { workStatus } });
    await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: person.id, siteId: person.currentSiteId, before: { group: 'CALON', workStatus: person.workStatus }, after: { group, workStatus }, note: `Migrasi calon ke ${MONITOR_GROUPS[group]}` });
    return { id: person.id, group };
  });
}

/** Perpanjangan mengulang dari MCU. Masa berlaku lama tetap dipakai sampai habis dan tersimpan di riwayat. */
async function renewPermit(user, person) {
  const m = person.permitMonitor ?? {};
  ensure(m.group !== 'CALON' && !person.isFormer, 'Perpanjangan hanya untuk Staff dan Manpower.', 409);
  ensure(!inProgress(m), 'Perpanjangan sudah berjalan.', 409);
  const data = {
    ...Object.fromEntries(STAGES.flatMap(([k, d]) => [[k, false], [d, null]])),
    waiting: false, submission: null, permitState: 'PERPANJANGAN', condition: null, renewalAt: today(), history: withHistory(m),
  };
  return prisma.$transaction(async (tx) => {
    await saveMonitor(tx, user, person.id, groupOf(person), data);
    await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: person.id, siteId: person.currentSiteId, ...diff(m, data), note: 'Perpanjangan permit dimulai' });
    return { id: person.id };
  });
}

/** Aksi satu karyawan dari halaman Master Data. */
export async function workforceAction(user, id, body) {
  const person = await editable(user, id);
  const action = choice(body?.action, ['MIGRATE', 'RENEW', 'MCU', 'ARCHIVE', 'RESTORE'], 'Aksi');
  const rest = { ...body };
  delete rest.action;
  if (action === 'MCU') {
    ensure(!person.isFormer, 'Kembalikan karyawan dari Arsip sebelum mengisi hasil MCU.', 409);
    return recordMcuResult(user, id, rest, groupOf(person) === 'CALON');
  }
  object(rest, action === 'ARCHIVE' ? ['reason', 'date', 'note'] : action === 'RESTORE' ? ['date'] : []);
  if (action === 'MIGRATE') return migrateCandidate(user, person);
  if (action === 'RENEW') return renewPermit(user, person);
  const when = optionalDate(rest.date, action === 'ARCHIVE' ? 'Tanggal keluar' : 'Tanggal kembali');
  if (action === 'RESTORE') return prisma.$transaction((tx) => restorePerson(tx, user, id, { date: when }));
  const reason = choice(rest.reason, Object.keys(ARCHIVE_REASONS), 'Alasan');
  const note = text(rest.note, 'Catatan', 500, true);
  return prisma.$transaction((tx) => archivePerson(tx, user, id, { reason, date: when, note }));
}

/** Tambah calon: cukup nama, jabatan, dan kelompok. NIK boleh menyusul, tetapi bila diisi tetap harus unik. */
export async function createCandidate(user, body) {
  const site = await monitorSite(user);
  ensure(site, 'Site Tabang di luar cakupan Anda.', 403);
  if (!canEditMonitor(user, site.id)) throw new InputError('Hanya HSE Site dan HO HSE yang dapat menambah calon.', 403);
  object(body, ['name', 'position', 'category', 'boronganType', 'crew', 'location', 'nik', 'phoneWa', 'startDate', 'acknowledge']);
  const filled = Object.fromEntries(['name', 'position', 'category', 'boronganType', 'nik', 'phoneWa', 'startDate'].filter((k) => body[k]).map((k) => [k, body[k]]));
  const { v, sensitive } = parsePersonnel(filled, null, { user, lateIdentity: true });
  ensure(v.category !== 'BORONGAN' || v.boronganType, 'Jenis borongan wajib dipilih.');
  const monitor = { group: 'CALON', crew: await pickCrew(body.crew), location: optionalChoice(body.location, LOCATIONS, 'Posisi'), updatedBy: user.id };
  return prisma.$transaction(async (tx) => {
    if (sensitive.nik) await checkDuplicate(tx, sensitive.nik);
    const people = await tx.personnel.findMany({ where: { currentSiteId: site.id }, select: { name: true, isFormer: true } });
    const same = people.find((p) => nameKey(p.name) === nameKey(v.name));
    if (same && !bool(body.acknowledge)) throw new InputError(`${same.name} sudah tercatat di Tabang${same.isFormer ? ' (ada di Arsip)' : ''}. Tetap tambahkan sebagai orang baru?`, 422);
    const arrival = v.startDate ?? today();
    const code = await nextNumber(tx, 'personnel', 'PJM-', 6);
    const person = await tx.personnel.create({ data: { ...v, ...encryptSensitive(sensitive), code, workStatus: 'MCU', initialSiteId: site.id, currentSiteId: site.id } });
    await tx.placement.create({ data: { personnelId: person.id, siteId: site.id, position: v.position, startDate: arrival, status: 'ACTIVE', notes: 'Calon karyawan', createdBy: user.id } });
    const nrp = await assignNrp(tx, person.id, site, arrival);
    await tx.permitMonitor.update({ where: { personnelId: person.id }, data: monitor });
    await audit(tx, user, { action: 'CREATE', module: 'personnel', recordId: person.id, siteId: site.id, after: { name: v.name, position: v.position, category: v.category, nrp, code }, note: 'Tambah calon' });
    return { id: person.id, nrp };
  }, { timeout: 20000 });
}

// ─── Import keputusan (tetap, cuti, out, resign, …) untuk karyawan lama ─────
const isArchive = (decision) => Object.hasOwn(ARCHIVE_REASONS, decision ?? '');

async function planDecisions(user, body) {
  object(body, ['mode', 'rows']);
  if (user.role !== 'HO_HSE') throw new InputError('Import keputusan hanya untuk HO HSE.', 403);
  const site = await monitorSite(user);
  ensure(site, 'Site Tabang tidak ditemukan.', 404);
  const people = await prisma.personnel.findMany({ where: { currentSiteId: site.id }, select: { id: true, name: true, position: true, workStatus: true, isFormer: true, permitMonitor: { select: { archiveReason: true } }, placements: { where: { status: 'ACTIVE' }, select: { startDate: true } } } });
  const seen = new Set();
  const items = array(body.rows, 'Baris', 1000).map((r) => {
    object(r, ['name', 'decision', 'date', 'row']);
    const name = text(String(r.name ?? ''), 'Nama', 150);
    const found = people.filter((p) => nameKey(p.name) === nameKey(name));
    const raw = String(r.decision ?? '').trim().slice(0, 40);
    const item = { row: Number(r.row) || 0, name, decision: parseDecision(raw), raw, date: null, person: null, error: null };
    if (r.date !== undefined && r.date !== null && r.date !== '') {
      try { item.date = date(normalizeDate(r.date), 'Tanggal'); } catch { item.error = `Tanggal "${String(r.date).slice(0, 30)}" tidak dikenali.`; }
    }
    if (!item.decision) item.error ??= raw ? `Keputusan "${raw}" tidak dikenali.` : 'Keputusan kosong.';
    else if (found.length !== 1) item.error ??= found.length ? 'Ada lebih dari satu orang dengan nama ini.' : 'Nama tidak ditemukan di site Tabang.';
    else if (seen.has(found[0].id)) item.error ??= 'Nama ini muncul lebih dari sekali.';
    else {
      [item.person] = found;
      seen.add(found[0].id);
      const start = found[0].placements[0]?.startDate;
      if (item.date && start && item.date < start && isArchive(item.decision)) item.error ??= `Tanggal keluar sebelum tanggal mulai (${iso(start)}).`;
    }
    const p = item.person;
    if (item.error) item.effect = 'ERROR';
    else if (isArchive(item.decision)) item.effect = p.isFormer && archiveReasonOf(p) === item.decision ? 'SAME' : 'ARCHIVE';
    else if (p.isFormer) item.effect = 'IN_ARCHIVE';
    else item.effect = item.decision === 'CUTI' && p.workStatus !== 'CUTI' ? 'LEAVE' : 'SAME';
    return item;
  });
  return { site, items };
}

export async function previewDecisions(user, body) {
  const { items } = await planDecisions(user, body);
  return { rows: items.map(({ person, ...i }) => ({ ...i, position: person?.position ?? null })), summary: tally(items, 'effect') };
}

export async function commitDecisions(user, body) {
  const { site, items } = await planDecisions(user, body);
  const todo = items.filter((i) => ['ARCHIVE', 'LEAVE'].includes(i.effect));
  ensure(todo.length, 'Tidak ada perubahan yang perlu disimpan.');
  return prisma.$transaction(async (tx) => {
    for (const i of todo) {
      if (i.effect === 'ARCHIVE') await archivePerson(tx, user, i.person.id, { reason: i.decision, date: i.date });
      else {
        await tx.personnel.update({ where: { id: i.person.id }, data: { workStatus: 'CUTI' } });
        await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: i.person.id, siteId: site.id, before: { workStatus: i.person.workStatus }, after: { workStatus: 'CUTI' }, note: 'Import keputusan' });
      }
    }
    const archived = todo.filter((i) => i.effect === 'ARCHIVE').length;
    await audit(tx, user, { action: 'IMPORT', module: 'personnel', siteId: site.id, note: `Import keputusan karyawan Tabang: ${archived} diarsipkan, ${todo.length - archived} cuti` });
    return { archived, leave: todo.length - archived, skipped: items.length - todo.length };
  }, { timeout: 120000 });
}

// ─── Import spreadsheet Tabang: pratinjau → pilih pasangan → simpan ─────────
async function planImport(user, body) {
  object(body, ['mode', 'rows', 'choices', 'sheetNames', 'startDate']);
  if (user.role !== 'HO_HSE') throw new InputError('Import spreadsheet Tabang hanya untuk HO HSE.', 403);
  const site = await monitorSite(user);
  ensure(site, 'Site Tabang tidak ditemukan.', 404);
  requireSite(user, site.id);
  const raw = array(body.rows, 'Baris', 1000);
  ensure(raw.length > 0, 'Spreadsheet tidak berisi data.');
  const choices = body.choices ?? {};
  ensure(typeof choices === 'object' && !Array.isArray(choices), 'Pilihan pasangan tidak valid.');
  const defaultStart = date(body.startDate, 'Tanggal mulai orang baru');

  const people = await prisma.personnel.findMany({
    select: { id: true, name: true, nrp: true, category: true, boronganType: true, position: true, workStatus: true, isFormer: true, currentSiteId: true, currentSite: { select: { code: true } }, permitMonitor: true },
  });
  const here = people.filter((p) => p.currentSiteId === site.id);
  const byNrp = new Map(people.filter((p) => p.nrp).map((p) => [p.nrp, p]));
  const byId = new Map(here.map((p) => [p.id, p]));
  const items = raw.map((r, i) => {
    object(r, ['group', 'row', 'values', 'url']);
    const group = choice(r.group, Object.keys(MONITOR_GROUPS), 'Sheet');
    return { ...parseMonitorRow({ group, values: object(r.values, Object.keys(r.values ?? {})), url: typeof r.url === 'string' ? r.url : null }), group, row: Number(r.row) || i + 1, order: i, match: null, kind: null, candidates: [] };
  });

  const seen = new Map();
  for (const it of items) {
    if (seen.has(it.person.nrp)) it.errors.push(`NRP ganda dengan ${seen.get(it.person.nrp)}.`);
    seen.set(it.person.nrp, it.person.name);
  }
  const taken = new Set();
  const claim = (it, p, kind) => { it.match = p; it.kind = kind; taken.add(p.id); };
  const valid = items.filter((it) => !it.errors.length);
  const open = () => valid.filter((it) => !it.kind);
  // Urutan: pilihan pengguna → NRP → nama persis → nama mirip. Satu profil hanya untuk satu baris.
  for (const it of valid) {
    const c = Object.hasOwn(choices, it.person.nrp) ? choices[it.person.nrp] : null;
    if (c === 'new') it.kind = 'NEW';
    else if (c) {
      const p = byId.get(c);
      ensure(p, `Pasangan untuk ${it.person.name} tidak ditemukan.`);
      if (taken.has(p.id)) it.errors.push(`${p.name} sudah dipasangkan dengan baris lain.`);
      else claim(it, p, 'CHOSEN');
    }
  }
  for (const it of open()) {
    const p = byNrp.get(it.person.nrp);
    if (!p || taken.has(p.id)) continue;
    if (p.currentSiteId === site.id) claim(it, p, 'NRP');
    else { it.kind = 'OTHER_SITE'; it.match = p; }
  }
  const exact = (list, it) => list.filter((p) => !taken.has(p.id) && nameKey(p.name) === nameKey(it.person.name));
  for (const it of open()) {
    const same = exact(here, it);
    const rivals = open().filter((x) => nameKey(x.person.name) === nameKey(it.person.name));
    if (same.length === 1 && rivals.length === 1) claim(it, same[0], 'NAME');
  }
  for (const it of open()) {
    const elsewhere = exact(people.filter((p) => p.currentSiteId !== site.id && !p.isFormer), it);
    if (elsewhere.length && !exact(here, it).length) { it.kind = 'OTHER_SITE'; it.match = elsewhere[0]; }
  }
  const scored = open().flatMap((it) => here.filter((p) => !taken.has(p.id)).map((p) => ({ it, p, s: nameScore(it.person.name, p.name) }))).filter((x) => x.s >= SCORE_ASK).sort((a, b) => b.s - a.s);
  for (const { it, p, s } of scored) {
    if (it.kind || taken.has(p.id) || s < SCORE_AUTO) continue;
    const tie = scored.some((x) => (x.it === it) !== (x.p === p) && x.s >= SCORE_AUTO && !x.it.kind && !taken.has(x.p.id));
    if (!tie) claim(it, p, 'SIMILAR');
  }
  for (const it of open()) {
    it.candidates = scored.filter((x) => x.it === it && !taken.has(x.p.id)).slice(0, 4).map((x) => x.p);
    it.kind = it.candidates.length ? 'ASK' : 'NEW';
  }
  // NRP tujuan masih dipegang profil lain (mis. karena pasangan dipilih manual).
  for (const it of valid) {
    const holder = byNrp.get(it.person.nrp);
    if (['NEW', 'CHOSEN'].includes(it.kind) && holder && holder.id !== it.match?.id) it.errors.push(`NRP sudah dipakai oleh ${holder.name}.`);
  }
  // Calon yang sudah dimigrasi di E-HSE tidak dikembalikan menjadi calon oleh spreadsheet lama.
  for (const it of valid) if (it.group === 'CALON' && it.match && !['OTHER_SITE', 'ASK'].includes(it.kind) && it.match.permitMonitor && it.match.permitMonitor.group !== 'CALON') it.kind = 'MIGRATED';
  const outside = here.filter((p) => !p.isFormer && !taken.has(p.id));
  return { site, items, outside, defaultStart, sheetNames: bool(body.sheetNames) };
}

const personPatch = (it, sheetNames) => ({
  nrp: it.person.nrp,
  category: it.person.category,
  boronganType: it.person.boronganType,
  // JABATAN kosong di spreadsheet tidak menghapus jabatan yang sudah ada.
  ...(it.person.position ? { position: it.person.position } : {}),
  ...(sheetNames ? { name: it.person.name } : {}),
  ...(it.person.category !== 'MANPOWER' ? { foremanId: null } : {}),
});
const ready = (it) => !it.errors.length && !['ASK', 'OTHER_SITE', 'MIGRATED'].includes(it.kind);

export async function previewMonitorImport(user, body) {
  const { items, outside, sheetNames } = await planImport(user, body);
  return {
    rows: items.map((it) => {
      const d = it.match && !['OTHER_SITE', 'MIGRATED'].includes(it.kind) ? diff(it.match, { ...personPatch(it, sheetNames), foremanId: undefined }) : null;
      return {
        group: it.group, row: it.row, nrp: it.person.nrp, name: it.person.name, kind: it.errors.length ? 'ERROR' : it.kind, errors: it.errors,
        match: it.match && { id: it.match.id, name: it.match.name, site: it.match.currentSite?.code, left: it.match.isFormer },
        changes: d ? Object.keys(d.after).map((k) => [k, d.before[k], d.after[k]]) : [],
        candidates: it.candidates.map((p) => ({ id: p.id, name: p.name })),
      };
    }),
    outside: outside.map((p) => ({ id: p.id, name: p.name, position: p.position })),
    summary: {
      total: items.length,
      update: items.filter((it) => ready(it) && it.match).length,
      create: items.filter((it) => ready(it) && !it.match).length,
      ask: items.filter((it) => !it.errors.length && it.kind === 'ASK').length,
      skip: items.filter((it) => it.errors.length || ['OTHER_SITE', 'MIGRATED'].includes(it.kind)).length,
    },
  };
}

export async function commitMonitorImport(user, body) {
  const { site, items, defaultStart, sheetNames } = await planImport(user, body);
  const ask = items.filter((it) => !it.errors.length && it.kind === 'ASK').length;
  ensure(!ask, `${ask} nama mirip belum dipilih pasangannya.`);
  const ok = items.filter(ready);
  ensure(ok.length > 0, 'Tidak ada baris yang dapat disimpan.');
  return prisma.$transaction(async (tx) => {
    let created = 0, updated = 0;
    for (const it of ok) {
      const patch = personPatch(it, sheetNames);
      const monitor = encryptNotes({ ...it.monitor, sortOrder: it.order, updatedBy: user.id });
      let id = it.match?.id;
      if (id) {
        const d = diff(it.match, { ...patch, foremanId: undefined });
        if (d.changed) {
          await tx.personnel.update({ where: { id }, data: patch });
          await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: id, siteId: site.id, ...d, note: 'Import spreadsheet Tabang' });
        }
        updated++;
      } else {
        const workStatus = it.group === 'CALON' ? 'MCU' : 'ACTIVE';
        const startDate = arrivalFromNrp(it.person.nrp) ?? defaultStart;
        const position = it.person.position ?? 'Belum diisi';
        const code = await nextNumber(tx, 'personnel', 'PJM-', 6);
        const person = await tx.personnel.create({ data: { ...patch, name: it.person.name, position, startDate, code, workStatus, initialSiteId: site.id, currentSiteId: site.id } });
        id = person.id;
        await tx.placement.create({ data: { personnelId: id, siteId: site.id, position, startDate, status: 'ACTIVE', notes: 'Import spreadsheet Tabang', createdBy: user.id } });
        created++;
      }
      await tx.permitMonitor.upsert({ where: { personnelId: id }, create: { personnelId: id, ...monitor }, update: monitor });
      // Calon UNFIT langsung masuk Arsip; karyawan UNFIT tetap tampil sampai diarsipkan HSE.
      if (it.monitor.mcuState === 'UNFIT' && !it.match?.isFormer) await archivePerson(tx, user, id, { reason: 'UNFIT', note: 'Calon UNFIT di spreadsheet' });
    }
    await includeCrews(tx, user, ok.filter((it) => it.person.category !== 'STAFF' && it.monitor.crew).map((it) => it.monitor.crew));
    await audit(tx, user, { action: 'IMPORT', module: 'personnel', siteId: site.id, note: `Import spreadsheet Tabang: ${created} baru, ${updated} diperbarui, ${items.length - ok.length} dilewati` });
    return { created, updated, skipped: items.length - ok.length };
  }, { timeout: 120000 });
}

// ─── Export dengan susunan yang sama seperti spreadsheet ────────────────────
const dmy = (d) => iso(d)?.split('-').reverse().join('-') ?? '';
export async function exportMonitor(user) {
  const site = await monitorSite(user);
  ensure(site, 'Site Tabang di luar cakupan Anda.', 403);
  const wb = XLSX.utils.book_new();
  let total = 0;
  for (const [group, label] of Object.entries(MONITOR_GROUPS)) {
    const { rows } = await listWorkforce(user, site, group);
    total += rows.length;
    const columns = MONITOR_COLUMNS[group];
    const ws = XLSX.utils.aoa_to_sheet([
      [`${label.toUpperCase()} · SITE TABANG`], [`Data per ${dmy(today())}`], columns.map(([, h]) => h),
      ...rows.map((r) => columns.map(([field, , type]) => (type === 'date' ? dmy(r[field]) : type === 'url' ? (r[field] ? 'Buka berkas' : '') : r[field] ?? ''))),
    ]);
    const at = columns.findIndex(([, , type]) => type === 'url');
    rows.forEach((r, i) => { if (at >= 0 && r.inductionUrl) ws[XLSX.utils.encode_cell({ r: i + 3, c: at })].l = { Target: r.inductionUrl }; });
    ws['!cols'] = columns.map(([, h]) => ({ wch: Math.max(12, h.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, group);
  }
  const { rows: former } = await listWorkforce(user, site, 'ARSIP');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['ARSIP · SITE TABANG'], [`Data per ${dmy(today())}`], ['NRP', 'NAMA', 'JABATAN', 'KELOMPOK', 'ALASAN', 'TANGGAL KELUAR', 'CATATAN'],
    ...former.map((r) => [r.nrp ?? '', r.name, r.position, r.kelompok, ARCHIVE_REASONS[r.reason], dmy(r.leftAt), r.archiveNote ?? '']),
  ]), 'ARSIP');
  total += former.length;
  await audit(null, user, { action: 'EXPORT', module: 'personnel', siteId: site.id, note: `Export pantauan permit Tabang (${total} orang)` });
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
