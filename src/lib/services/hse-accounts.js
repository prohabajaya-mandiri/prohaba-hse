import bcrypt from 'bcryptjs';
import { prisma } from '../prisma.js';
import { audit } from '../audit.js';
import { EMAIL, isHsePosition } from '../domain/hse-account.js';
import { sitePassword } from '../initial-password.js';
import { array, ensure, id as parseId, InputError, object, text } from '../validation.js';
import { password as parsePassword } from './users.js';

const PERSON = {
  id: true, name: true, position: true, phoneWa: true, currentSiteId: true,
  currentSite: { select: { id: true, name: true, isHo: true } }, user: { select: { email: true } },
};

/** Karyawan HSE menurut jabatan, atau yang akunnya tertaut. HO di urutan atas, lalu per site. */
export async function listHseTeam() {
  const people = await prisma.personnel.findMany({ where: { isFormer: false }, select: PERSON });
  return people.filter((p) => p.user || isHsePosition(p.position)).map((p) => ({
    id: p.id, personnelId: p.id, name: p.name, position: p.position, site: p.currentSite, email: p.user?.email ?? null, hasAccount: Boolean(p.user),
    // Akun HO dibuat lewat Tambah pengguna, jadi tanpa status.
    status: p.user ? 'AKUN_AKTIF' : p.currentSite?.isHo ? null : 'BELUM_ADA_AKUN',
  })).sort((a, b) => Number(b.site?.isHo ?? 0) - Number(a.site?.isHo ?? 0) || (a.site?.name ?? '').localeCompare(b.site?.name ?? '') || a.name.localeCompare(b.name));
}

/**
 * Buat beberapa akun HSE Site sekaligus dari daftar HO. Semua berhasil atau tidak sama sekali.
 * Kata sandi hanya dikembalikan sekali ke HO HSE; yang disimpan hash-nya.
 */
export async function createHseAccounts(user, body) {
  object(body, ['accounts']);
  const list = array(body.accounts, 'Daftar akun', 50).map((a) => {
    object(a, ['personnelId', 'email', 'password']);
    const email = text(a.email, 'Email', 254).toLowerCase();
    ensure(EMAIL.test(email), `Email ${email} tidak valid.`);
    return { personnelId: parseId(a.personnelId, 'Karyawan'), email, password: parsePassword(a.password, true) };
  });
  ensure(new Set(list.map((a) => a.email)).size === list.length && new Set(list.map((a) => a.personnelId)).size === list.length, 'Ada nama atau email yang sama di daftar.');
  const [people, taken] = await Promise.all([
    prisma.personnel.findMany({ where: { id: { in: list.map((a) => a.personnelId) }, isFormer: false }, select: PERSON }),
    prisma.user.findMany({ where: { email: { in: list.map((a) => a.email) } }, select: { email: true } }),
  ]);
  ensure(!taken.length, `Email sudah dipakai akun lain: ${taken.map((t) => t.email).join(', ')}.`, 409);
  const ready = await Promise.all(list.map(async (a) => {
    const p = people.find((x) => x.id === a.personnelId);
    ensure(p?.currentSite, 'Karyawan aktif tidak ditemukan.', 404);
    ensure(!p.currentSite.isHo, 'Akun HO dibuat lewat Tambah pengguna.');
    ensure(!p.user, `${p.name} sudah punya akun login.`, 409);
    const password = a.password ?? sitePassword(p.currentSite.name);
    return { p, email: a.email, password, hash: await bcrypt.hash(password, 12) };
  }));
  await prisma.$transaction(async (tx) => {
    for (const { p, email, hash } of ready) {
      const access = { name: p.name, email, role: 'HSE_SITE' };
      const account = await tx.user.create({ data: { ...access, password: hash, personnelId: p.id, sites: { create: [{ siteId: p.currentSiteId }] } }, select: { id: true } });
      await audit(tx, user, { action: 'CREATE', module: 'users', recordId: account.id, siteId: p.currentSiteId, after: { ...access, siteIds: [p.currentSiteId] }, note: 'Akun dibuat dari daftar HO HSE' });
    }
  }, { timeout: 30000 }).catch((e) => {
    if (e.code === 'P2002') throw new InputError('Salah satu nama atau email baru saja dipakai akun lain. Muat ulang lalu coba lagi.', 409);
    throw e;
  });
  return { accounts: ready.map(({ p, email, password }) => ({ name: p.name, phoneWa: p.phoneWa, email, password })) };
}
