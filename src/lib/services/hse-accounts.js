import bcrypt from 'bcryptjs';
import { createHash, randomInt } from 'node:crypto';
import * as XLSX from 'xlsx';
import { prisma } from '../prisma.js';
import { actorName, audit, diff } from '../audit.js';
import { decrypt, encrypt, lookupHash, maskNik } from '../crypto.js';
import { isHsePosition, matchPerson, parseHseForm, shirtTotals } from '../domain/hse-account.js';
import { nikInfo } from '../domain/personnel.js';
import { waNumber } from '../domain/registration.js';
import { choice, ensure, id as parseId, InputError, object, text } from '../validation.js';
import { notifyRoles } from './notify.js';
import { checkDuplicate, encryptSensitive } from './personnel.js';

const PUBLIC_ACTOR = { id: null, name: 'Formulir data HSE' };
const OPEN = ['TERISI', 'DIKEMBALIKAN'];
// Tanpa huruf/angka yang mirip (0/o, 1/l/i) agar mudah diketik ulang dari WhatsApp.
const PASSWORD_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const newPassword = () => Array.from({ length: 12 }, () => PASSWORD_CHARS[randomInt(PASSWORD_CHARS.length)]).join('');
const readData = (request) => JSON.parse(decrypt(request.dataEnc));
const toDate = (iso) => (iso ? new Date(iso + 'T00:00:00Z') : null);
const SITE = { select: { id: true, code: true, name: true, isHo: true } };
const PERSON = { id: true, name: true, position: true, phoneWa: true, nikHash: true, currentSiteId: true, currentSite: SITE, user: { select: { email: true } }, shirtSize: true };
const COLUMN = { nik: 'nikHash', ktpAddress: 'ktpAddressEnc' };
const activePeople = (db) => db.personnel.findMany({ where: { isFormer: false }, select: PERSON });

/** Pilihan untuk formulir umum. Nama karyawan sengaja tidak ikut dikirim ke halaman publik. */
export function hseFormSites() {
  return prisma.site.findMany({ where: { isActive: true, isHo: false }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
}

/** Tim HSE menurut jabatan atau akun tertaut, digabung dengan isian formulir yang belum selesai. */
export async function listHseTeam() {
  const [people, requests] = await Promise.all([
    activePeople(prisma),
    prisma.hseAccountRequest.findMany({ where: { status: { in: OPEN } }, include: { site: SITE }, orderBy: { createdAt: 'asc' } }),
  ]);
  const sent = requests.map((r) => ({ ...r, data: readData(r), person: matchPerson(r, people) }));
  const row = (p, r) => ({
    id: r?.id ?? p.id, personnelId: p?.id ?? null, name: p?.name ?? r.name, position: p?.position ?? r.position, site: p?.currentSite ?? r.site,
    phoneWa: r?.data.phoneWa ?? p.phoneWa, email: p?.user?.email ?? r?.email ?? null,
    // HO memakai akun yang dibuat lewat Tambah pengguna, jadi tanpa status.
    status: r?.status ?? (p.user ? 'AKUN_AKTIF' : p.currentSite?.isHo ? null : 'BELUM_MENGISI'),
    request: r ? { id: r.id, createdAt: r.createdAt, decisionNote: r.decisionNote } : null,
    shirtSize: (r?.status === 'TERISI' ? r.data.shirtSize : null) ?? p?.shirtSize ?? null,
  });
  const withRequest = new Set(sent.map((r) => r.person?.id));
  return [
    ...sent.map((r) => row(r.person, r)),
    ...people.filter((p) => !withRequest.has(p.id) && (p.user || isHsePosition(p.position))).map((p) => row(p)),
  ].sort((a, b) => Number(b.status === 'TERISI') - Number(a.status === 'TERISI') || Number(b.site?.isHo ?? 0) - Number(a.site?.isHo ?? 0) || (a.site?.name ?? '').localeCompare(b.site?.name ?? '') || a.name.localeCompare(b.name));
}

async function consumeQuota(ip) {
  const window = Math.floor(Date.now() / 900000);
  const key = `hse:${createHash('sha256').update(String(ip)).digest('hex')}:${window}`;
  const row = await prisma.loginAttempt.upsert({ where: { key }, create: { key, attempts: 1, resetAt: new Date((window + 1) * 900000) }, update: { attempts: { increment: 1 } } });
  if (row.attempts > 30) throw new InputError('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', 429);
}

/**
 * Terima isian formulir umum. Pengisi belum terbukti siapa, jadi email atau NIK yang sudah terdaftar
 * tidak diberitahukan di sini; HO HSE yang melihat peringatannya saat memeriksa.
 */
export async function submitHseForm(body, { ip = 'local' } = {}) {
  await consumeQuota(ip);
  const { data, ...who } = parseHseForm(body);
  const site = (await hseFormSites()).find((s) => s.id === who.siteId);
  ensure(site, 'Site tidak valid.');
  return prisma.$transaction(async (tx) => {
    const pending = await tx.hseAccountRequest.findFirst({ where: { email: who.email, status: 'TERISI' }, select: { id: true } });
    ensure(!pending, 'Data dengan email ini sudah terkirim dan sedang diperiksa HO HSE.', 409);
    // Perbaikan menggantikan isian lama yang dikembalikan.
    await tx.hseAccountRequest.deleteMany({ where: { status: 'DIKEMBALIKAN', OR: [{ email: who.email }, { name: who.name, siteId: site.id }] } });
    const request = await tx.hseAccountRequest.create({ data: { ...who, dataEnc: encrypt(JSON.stringify(data)), consentAt: new Date() } });
    await notifyRoles(tx, ['HO_HSE'], null, {
      type: 'HSE_ACCOUNT', title: `Data akun HSE: ${who.name}`, body: `${who.position}, ${site.name}. Periksa lalu aktifkan akunnya.`, link: '/users?tab=isian', dedupeKey: `hse-account:${request.id}`,
    });
    await audit(tx, PUBLIC_ACTOR, { action: 'SUBMIT', module: 'users', recordId: request.id, siteId: site.id, note: `${who.name} mengisi data akun HSE` });
    return { name: who.name, email: who.email };
  }).catch((e) => {
    if (e.code === 'P2002') throw new InputError('Data dengan email ini sudah terkirim dan sedang diperiksa HO HSE.', 409);
    throw e;
  });
}

/** Isian lengkap untuk diperiksa HO HSE beserta hal yang perlu dipastikan. NIK tetap disamarkan. */
export async function getHseRequest(id) {
  const request = await prisma.hseAccountRequest.findUnique({ where: { id }, include: { site: SITE } });
  ensure(request, 'Isian tidak ditemukan.', 404);
  ensure(request.status === 'TERISI', 'Isian ini sudah diputuskan.', 409);
  const { nik, ...data } = readData(request);
  const [people, emailUser, nikOwner] = await Promise.all([
    activePeople(prisma),
    prisma.user.findUnique({ where: { email: request.email }, select: { name: true } }),
    prisma.personnel.findUnique({ where: { nikHash: lookupHash(nik) }, select: { id: true, name: true } }),
  ]);
  const match = matchPerson(request, people);
  return {
    ...data, id, name: request.name, position: request.position, site: request.site.name, email: request.email, nikMasked: maskNik(nik.slice(-4)),
    match: match && { id: match.id, name: match.name, position: match.position, site: match.currentSite?.name ?? '-' },
    warnings: [
      emailUser && `Email ini sudah dipakai akun ${emailUser.name}. Hapus akun lamanya dulu, atau kembalikan dan minta email lain.`,
      match?.user && `${match.name} sudah punya akun login (${match.user.email}).`,
      nikOwner && nikOwner.id !== match?.id && `NIK ini terdaftar atas nama ${nikOwner.name}.`,
      match?.nikHash && match.nikHash !== lookupHash(nik) && 'NIK berbeda dengan yang ada di data karyawan.',
      nikInfo(nik)?.birthDate !== data.birthDate && 'NIK tidak cocok dengan tanggal lahir.',
      match?.phoneWa && waNumber(match.phoneWa) !== waNumber(data.phoneWa) && `No WhatsApp berbeda dengan data karyawan (${match.phoneWa}). Pastikan ini memang orangnya.`,
    ].filter(Boolean),
  };
}

export async function decideHseRequest(user, id, body) {
  object(body, ['decision', 'note', 'personnelId']);
  const approve = choice(body.decision, ['SETUJUI', 'KEMBALIKAN'], 'Keputusan') === 'SETUJUI';
  const note = text(body.note, 'Alasan', 500, approve);
  const personnelId = approve ? parseId(body.personnelId, 'Karyawan') : null;
  return prisma.$transaction(async (tx) => {
    const request = await tx.hseAccountRequest.findUnique({ where: { id } });
    ensure(request, 'Isian tidak ditemukan.', 404);
    const now = new Date();
    const { count } = await tx.hseAccountRequest.updateMany({
      where: { id, status: 'TERISI' },
      data: {
        status: approve ? 'DISETUJUI' : 'DIKEMBALIKAN', decidedAt: now, decidedByName: actorName(user), decisionNote: note, personnelId,
        // Setelah disetujui, isian sudah ada di data karyawan sehingga salinannya dihapus.
        ...(approve ? { dataEnc: null } : {}),
      },
    });
    ensure(count === 1, 'Isian ini sudah diputuskan.', 409);
    await readNotifications(tx, id, now);
    if (!approve) {
      await audit(tx, user, { action: 'REJECT', module: 'users', recordId: id, siteId: request.siteId, note: `Isian akun ${request.name} dikembalikan: ${note}` });
      return { approved: false, name: request.name, phoneWa: readData(request).phoneWa, note };
    }
    const p = await tx.personnel.findUnique({ where: { id: personnelId }, include: { user: { select: { id: true } }, currentSite: SITE } });
    ensure(p && !p.isFormer && p.currentSite, 'Karyawan aktif tidak ditemukan.', 404);
    ensure(!p.currentSite.isHo, 'Formulir ini untuk HSE Site. Akun HO dibuat lewat Tambah pengguna.');
    ensure(!p.user, `${p.name} sudah punya akun login.`, 409);
    const { nik, ktpAddress, birthDate, emergencyName, emergencyPhone, emergencyRelation, ...fields } = readData(request);
    ensure(!(await tx.user.findUnique({ where: { email: request.email }, select: { id: true } })), 'Email ini sudah dipakai akun lain. Hapus akun lamanya dulu, atau kembalikan dan minta email lain.', 409);
    // Identitas hanya melengkapi yang masih kosong; data HO/HRD yang sudah ada tidak ditimpa.
    const empty = (key) => !p[COLUMN[key] ?? key];
    if (empty('nik')) await checkDuplicate(tx, nik, p.id);
    const update = {
      ...fields,
      ...(empty('birthDate') ? { birthDate: toDate(birthDate) } : {}),
      ...(empty('emergencyName') ? { emergencyName, emergencyRelation } : {}),
      ...(empty('emergencyPhone') ? { emergencyPhone } : {}),
      ...(empty('nik') && !p.gender ? { gender: nikInfo(nik)?.gender ?? null } : {}),
      ...encryptSensitive({ ...(empty('nik') ? { nik } : {}), ...(empty('ktpAddress') ? { ktpAddress } : {}) }),
    };
    await tx.personnel.update({ where: { id: p.id }, data: update });
    // Kata sandi awal hanya dikembalikan sekali ke HO HSE; yang disimpan hash-nya.
    const password = newPassword();
    const account = await tx.user.create({
      data: { name: p.name, email: request.email, password: await bcrypt.hash(password, 12), role: 'HSE_SITE', personnelId: p.id, sites: { create: [{ siteId: p.currentSiteId }] } },
      select: { id: true },
    });
    const { before, after } = diff(p, update);
    await audit(tx, user, { action: 'UPDATE', module: 'personnel', recordId: p.id, siteId: p.currentSiteId, before, after, note: 'Dari formulir data HSE' });
    await audit(tx, user, { action: 'CREATE', module: 'users', recordId: account.id, siteId: p.currentSiteId, after: { name: p.name, email: request.email, role: 'HSE_SITE', siteIds: [p.currentSiteId] }, note: 'Akun diaktifkan dari formulir data HSE' });
    return { approved: true, name: p.name, phoneWa: fields.phoneWa, email: request.email, password };
  }, { timeout: 20000 });
}

const readNotifications = (tx, id, now) => tx.notification.updateMany({ where: { dedupeKey: { startsWith: `hse-account:${id}` }, readAt: null }, data: { readAt: now } });

export async function deleteHseRequest(user, id) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.hseAccountRequest.findUnique({ where: { id }, select: { name: true, siteId: true, status: true } });
    ensure(request, 'Isian tidak ditemukan.', 404);
    ensure(request.status !== 'DISETUJUI', 'Isian sudah disetujui.', 409);
    await tx.hseAccountRequest.delete({ where: { id } });
    await readNotifications(tx, id, new Date());
    await audit(tx, user, { action: 'DELETE', module: 'users', recordId: id, siteId: request.siteId, note: `Isian akun HSE ${request.name} dihapus` });
    return { ok: true };
  });
}

export async function exportShirtSizes(user) {
  const rows = await listHseTeam();
  const wb = XLSX.utils.book_new();
  const sheet = (header, data, widths, name) => {
    const ws = XLSX.utils.aoa_to_sheet([header, ...data]);
    ws['!cols'] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  sheet(['No', 'Nama', 'Jabatan', 'Site', 'Ukuran Baju', 'No WhatsApp'], rows.map((r, i) => [i + 1, r.name, r.position, r.site?.name ?? '', r.shirtSize ?? '', r.phoneWa ?? '']), [4, 32, 20, 20, 12, 17], 'Per orang');
  sheet(['Ukuran', 'Jumlah'], shirtTotals(rows), [10, 10], 'Jumlah pesanan');
  await audit(null, user, { action: 'EXPORT', module: 'users', note: `Export ukuran baju ${rows.length} orang HSE` });
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
