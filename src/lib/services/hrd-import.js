import { createHash } from 'node:crypto';
import { prisma } from '../prisma.js';
import { actorName, audit } from '../audit.js';
import { iso, today } from '../dates.js';
import { planHrd } from '../domain/hrd-import.js';
import { INACTIVE_STATUSES, nameKey } from '../domain/personnel.js';
import { array, choice, date, ensure, InputError, object, text } from '../validation.js';
import { createPersonnel, setWorkStatus } from './personnel.js';
import { createPlacement, decideMutation, requestMutation } from './placements.js';

// Pasangan nama yang pernah dipilih (ejaan HRD → profil), agar tidak ditanyakan lagi di file berikutnya.
const ALIASES = 'hrd.aliases';
const NOTE = 'Import data HRD';
const loadAliases = async (db) => (await db.setting.findUnique({ where: { key: ALIASES } }))?.value ?? {};

function map(value, name) {
  const v = object(value ?? {}, Object.keys(value ?? {}));
  ensure(Object.keys(v).length <= 1000 && Object.values(v).every((x) => typeof x === 'string' && x.length <= 60), `${name} tidak valid.`);
  return v;
}

async function build(user, body, db = prisma) {
  // Mutasi hanya disahkan HO HSE, dan import ini menyentuh semua site.
  if (user.role !== 'HO_HSE') throw new InputError('Import data HRD hanya untuk HO HSE.', 403);
  const rows = array(body.rows, 'Baris file', 1000).map((r) => {
    object(r, ['sheet', 'row', 'name', 'position', 'note']);
    return { sheet: text(r.sheet, 'Sheet', 60), row: Number(r.row) || 0, name: text(r.name, 'Nama', 150), position: text(r.position, 'Jabatan', 100, true) ?? '', note: text(r.note, 'Keterangan', 300, true) ?? '' };
  });
  const sites = await db.site.findMany({ where: { isActive: true }, select: { id: true, code: true } });
  const aliases = await loadAliases(db);
  const list = await db.personnel.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, category: true, position: true, workStatus: true, isFormer: true, currentSite: { select: { code: true } }, permitMonitor: { select: { group: true } } },
  });
  const people = list.map(({ currentSite, permitMonitor, ...p }) => ({ ...p, siteCode: currentSite?.code ?? null, candidate: permitMonitor?.group === 'CALON' }));
  const choices = map(body.choices, 'Pasangan');
  const plan = planHrd({ rows, people, siteCodes: sites.map((s) => s.code), choices, targets: map(body.targets, 'Site tujuan'), aliases, todayIso: iso(today()) });
  const view = {
    rows: plan.items.map((it) => ({
      key: it.key, sheet: it.sheet, row: it.row, name: it.name, position: it.position, note: it.note, kind: it.kind, site: it.site ?? null, sites: it.sites, needSite: !!it.needSite,
      status: it.status, changes: it.changes, errors: it.errors, warnings: it.warnings, similar: it.similar,
      match: it.match && { id: it.match.id, name: it.match.name, site: it.match.siteCode, workStatus: it.match.workStatus },
      candidates: it.candidates.map((p) => ({ id: p.id, name: p.name, site: p.siteCode, left: p.isFormer })),
    })),
    missing: plan.missing.map((p) => ({ id: p.id, name: p.name, position: p.position, site: p.siteCode, workStatus: p.workStatus })),
  };
  // Sidik rencana: yang disimpan harus persis yang ditinjau.
  const version = createHash('sha256').update(JSON.stringify(view)).digest('hex');
  return { plan, view: { ...view, version }, sites, aliases, choices };
}

const BODY = ['mode', 'rows', 'choices', 'targets'];

export async function previewHrd(user, body) {
  object(body, BODY);
  return (await build(user, body)).view;
}

/** `apply` = kunci baris yang dicentang, `archive` = {id: RESIGN|PHK|NONAKTIF} untuk staff yang tidak tercantum. Semua berhasil atau semua batal. */
export async function commitHrd(user, body) {
  object(body, [...BODY, 'version', 'apply', 'archive', 'effectiveDate']);
  const when = date(body.effectiveDate, 'Tanggal berlaku');
  ensure(when <= today(), 'Tanggal berlaku tidak boleh setelah hari ini.');
  ensure(Array.isArray(body.apply) && body.apply.length <= 1000, 'Pilihan baris tidak valid.');
  const apply = new Set(body.apply);
  const archive = Object.entries(map(body.archive, 'Arsip'));
  return prisma.$transaction(async (tx) => {
    const { plan, view, sites, aliases, choices } = await build(user, body, tx);
    ensure(view.version === body.version, 'Data karyawan berubah sejak ditinjau. Periksa ulang hasilnya, lalu simpan lagi.', 409);
    ensure(!plan.items.some((it) => it.kind === 'ASK'), 'Masih ada baris yang perlu dipilih.');
    const siteId = (code) => sites.find((s) => s.code === code).id;
    const todo = plan.items.filter((it) => apply.has(it.key));
    ensure(todo.length === apply.size && todo.every((it) => ['CHANGE', 'RESTORE', 'NEW'].includes(it.kind)), 'Pilihan baris tidak valid.');
    const learned = Object.fromEntries(plan.items.filter((it) => it.match && choices[it.key] === it.match.id && it.similar).map((it) => [nameKey(it.name), it.match.id]));
    ensure(todo.length || archive.length || Object.keys(learned).length, 'Tidak ada perubahan yang dipilih.');
    const done = { created: 0, updated: 0, restored: 0, archived: 0 };

    for (const it of todo) {
      if (it.kind === 'NEW') {
        const { id } = await createPersonnel(user, { name: it.name, category: 'STAFF', position: it.position, siteId: siteId(it.site) }, null, tx);
        if (it.status !== 'ACTIVE') await setWorkStatus(user, id, { workStatus: it.status, note: NOTE }, tx);
        done.created++;
        continue;
      }
      const { id } = it.match;
      const changed = Object.fromEntries(it.changes.map(([k, , to]) => [k, to]));
      const restore = it.kind === 'RESTORE';
      const status = changed.status ?? it.match.workStatus;
      const active = await tx.placement.findFirst({ where: { personnelId: id, status: 'ACTIVE' }, select: { id: true } });
      let now = it.match.workStatus;
      // Aktif lebih dulu: mantan personel tidak dapat dimutasi.
      if (restore) await setWorkStatus(user, id, { workStatus: now = 'ACTIVE', note: NOTE }, tx);
      if (!active && (restore || changed.site || status === 'ACTIVE')) {
        await createPlacement(user, { personnelId: id, siteId: siteId(it.site), position: it.position, startDate: iso(when), notes: NOTE }, tx);
        now = 'ACTIVE';
      } else if (changed.site) {
        const m = await requestMutation(user, { personnelId: id, toSiteId: siteId(it.site), toPosition: it.position, effectiveDate: iso(when), reason: NOTE }, tx);
        await decideMutation(user, m.id, { decision: 'APPROVE', note: NOTE }, tx);
      } else if (changed.position) {
        await tx.personnel.update({ where: { id }, data: { position: it.position } });
        await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: id, siteId: siteId(it.site), before: { position: it.match.position }, after: { position: it.position }, note: NOTE });
      }
      if (status !== now) await setWorkStatus(user, id, { workStatus: status, note: NOTE }, tx);
      done[restore ? 'restored' : 'updated']++;
    }
    for (const [id, status] of archive) {
      ensure(plan.missing.some((p) => p.id === id), 'Staff yang diarsipkan tidak ada di daftar "tidak tercantum".');
      await setWorkStatus(user, id, { workStatus: choice(status, INACTIVE_STATUSES, 'Alasan arsip'), note: `${NOTE}: tidak tercantum di file` }, tx);
      done.archived++;
    }
    if (Object.keys(learned).length) {
      const data = { value: { ...aliases, ...learned }, status: 'APPROVED', updatedBy: actorName(user) };
      await tx.setting.upsert({ where: { key: ALIASES }, create: { key: ALIASES, ...data }, update: data });
    }
    await audit(tx, user, { action: 'IMPORT', module: 'personnel', note: `${NOTE}: ${done.created} baru, ${done.updated} diperbarui, ${done.restored} diaktifkan lagi, ${done.archived} diarsipkan` });
    return done;
  }, { timeout: 120000 });
}
