import { prisma } from '../prisma.js';
import { canToggleMenu } from '../access.js';
import { audit } from '../audit.js';
import { bool, ensure, object } from '../validation.js';

const KEY = 'menu.disabled';
const SHOW_ALL = 'menu.showAll'; // id pengguna HO HSE yang memilih melihat semua menu

/** Simpan daftar menu nonaktif. Hanya HO HSE (lihat MODULES.menus). */
export async function saveDisabledMenus(user, body) {
  object(body, ['disabled']);
  ensure(Array.isArray(body.disabled) && body.disabled.every(canToggleMenu), 'Ada menu yang tidak dapat dinonaktifkan.');
  const value = [...new Set(body.disabled)].sort();
  return prisma.$transaction(async (tx) => {
    const before = await tx.setting.findUnique({ where: { key: KEY } });
    await tx.setting.upsert({ where: { key: KEY }, create: { key: KEY, value, status: 'APPROVED', updatedBy: user.id }, update: { value, updatedBy: user.id } });
    await audit(tx, user, { action: 'UPDATE', module: 'menus', recordId: KEY, before: { disabled: before?.value ?? [] }, after: { disabled: value } });
    return { disabled: value };
  });
}

/** Pilihan pribadi: tampilkan semua menu di sidebar sendiri. Pengguna lain tidak terpengaruh. */
export async function saveShowAllMenus(user, body) {
  object(body, ['showAll']);
  const showAll = bool(body.showAll);
  return prisma.$transaction(async (tx) => {
    const row = await tx.setting.findUnique({ where: { key: SHOW_ALL } });
    const others = (row?.value ?? []).filter((id) => id !== user.id);
    const value = showAll ? [...others, user.id] : others;
    await tx.setting.upsert({ where: { key: SHOW_ALL }, create: { key: SHOW_ALL, value, status: 'APPROVED', updatedBy: user.id }, update: { value, updatedBy: user.id } });
    return { showAll };
  });
}
