import { prisma } from '../prisma.js';
import { canToggleMenu } from '../access.js';
import { audit } from '../audit.js';
import { ensure, object } from '../validation.js';

const KEY = 'menu.disabled';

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
