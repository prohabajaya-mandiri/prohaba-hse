import { prisma } from '../prisma.js';
import { actorName, audit } from '../audit.js';
import { canSeeSensitive, siteFilter } from '../access.js';
import { NRP_SITES } from '../domain/nrp.js';
import { findCrew, uniqueCrews } from '../domain/workforce.js';
import { ensure, InputError, object, text } from '../validation.js';

// Pilihan "Mandor / jenis harian" Tabang. Sebelum pernah diubah, daftarnya diambil dari data yang sudah ada.
const KEY = 'workforce.crews';
const USED = { crew: { not: null }, personnel: { category: { not: 'STAFF' } } };

export async function listCrews(db = prisma) {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  if (row) return row.value;
  const used = await db.permitMonitor.findMany({ where: USED, distinct: ['crew'], select: { crew: true } });
  return uniqueCrews(used.map((m) => m.crew));
}

/** Daftar untuk halaman Parameter, dengan jumlah orang yang memakainya. */
export async function crewUsage() {
  const [crews, used] = await Promise.all([listCrews(), prisma.permitMonitor.findMany({ where: USED, select: { crew: true } })]);
  return crews.map((name) => ({ name, count: used.filter((m) => findCrew([name], m.crew)).length }));
}

async function save(tx, user, before, after, note) {
  const value = uniqueCrews(after);
  const data = { value, updatedBy: actorName(user) };
  await tx.setting.upsert({ where: { key: KEY }, create: { key: KEY, ...data }, update: data });
  await audit(tx, user, { action: 'UPDATE', module: 'settings', recordId: KEY, before: { value: before }, after: { value }, note });
  return value;
}

/** Nilai baru dari spreadsheet ikut menjadi pilihan. */
export async function includeCrews(tx, user, names) {
  const before = await listCrews(tx);
  const fresh = uniqueCrews(names).filter((n) => !findCrew(before, n));
  if (fresh.length) await save(tx, user, before, [...before, ...fresh], 'Mandor baru dari import spreadsheet');
}

/** Pilihan harus ada di daftar; nilai lama orang itu sendiri tetap boleh. */
export async function pickCrew(value, current = null) {
  const name = text(value, 'Mandor', 120, true);
  if (!name || name === current) return name;
  const found = findCrew(await listCrews(), name);
  ensure(found, `"${name}" belum ada di daftar mandor. Tambahkan dulu.`);
  return found;
}

/** HO HSE dan HSE Site Tabang. */
export async function addCrew(user, body) {
  object(body, ['name']);
  const site = await prisma.site.findFirst({ where: { code: { in: NRP_SITES }, AND: siteFilter(user, undefined, 'id') }, select: { id: true } });
  if (!site || !canSeeSensitive(user, 'MEDICAL', site.id)) throw new InputError('Hanya HSE Site Tabang dan HO HSE yang dapat menambah mandor.', 403);
  const name = text(body.name, 'Nama mandor', 120);
  return prisma.$transaction(async (tx) => {
    const before = await listCrews(tx);
    const same = findCrew(before, name);
    if (same) return { name: same, existed: true };
    await save(tx, user, before, [...before, name], `Tambah mandor: ${name}`);
    return { name };
  });
}

const requireHo = (user) => { if (user.role !== 'HO_HSE') throw new InputError('Daftar mandor diubah oleh HO HSE.', 403); };

/** Ganti nama ikut mengubah data karyawan. Bila nama baru sudah ada, keduanya digabung. */
export async function renameCrew(user, body) {
  requireHo(user);
  object(body, ['from', 'to']);
  const from = text(body.from, 'Mandor', 120);
  const wanted = text(body.to, 'Nama baru', 120);
  return prisma.$transaction(async (tx) => {
    const before = await listCrews(tx);
    const current = findCrew(before, from);
    ensure(current, 'Mandor tidak ditemukan.', 404);
    const others = before.filter((n) => n !== current);
    const to = findCrew(others, wanted) ?? wanted;
    await save(tx, user, before, findCrew(others, wanted) ? others : before.map((n) => (n === current ? to : n)), `Ganti nama mandor: ${current} → ${to}`);
    const used = await tx.permitMonitor.findMany({ where: USED, select: { personnelId: true, crew: true } });
    const { count } = await tx.permitMonitor.updateMany({ where: { personnelId: { in: used.filter((m) => findCrew([current], m.crew)).map((m) => m.personnelId) } }, data: { crew: to, updatedBy: user.id } });
    return { name: to, count };
  });
}

export async function removeCrew(user, body) {
  requireHo(user);
  object(body, ['name']);
  const name = text(body.name, 'Mandor', 120);
  return prisma.$transaction(async (tx) => {
    const before = await listCrews(tx);
    const current = findCrew(before, name);
    ensure(current, 'Mandor tidak ditemukan.', 404);
    const used = (await tx.permitMonitor.findMany({ where: USED, select: { crew: true } })).filter((m) => findCrew([current], m.crew)).length;
    ensure(!used, `${current} masih dipakai ${used} orang. Ganti namanya atau pindahkan orangnya dulu.`, 409);
    await save(tx, user, before, before.filter((n) => n !== current), `Hapus mandor: ${current}`);
    return { name: current };
  });
}
