import { prisma } from '../prisma.js';
import { actorName, audit } from '../audit.js';
import { MONITOR_LINKS, validLinkUrl } from '../domain/permit-monitor.js';
import { ensure, InputError, object, text } from '../validation.js';

// Alamat dashboard AMM dan pantauan induksi. Disimpan di Parameter supaya bisa diganti tanpa rilis aplikasi.
const KEY = 'workforce.links';
const EMPTY = Object.fromEntries(MONITOR_LINKS.map(([k]) => [k, '']));

export async function listLinks(db = prisma) {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  return { ...EMPTY, ...(row?.value ?? {}) };
}

/** Hanya HO HSE. Isian kosong menyembunyikan tombolnya. */
export async function saveLinks(user, body) {
  if (user.role !== 'HO_HSE') throw new InputError('Tautan pantauan diubah oleh HO HSE.', 403);
  object(body, MONITOR_LINKS.map(([k]) => k));
  const value = { ...EMPTY };
  for (const [k, label] of MONITOR_LINKS) {
    const url = text(body[k] ?? '', label, 500, true) ?? '';
    ensure(!url || validLinkUrl(url), `${label}: tautan harus alamat Google (https://script.google.com/… atau https://docs.google.com/…).`);
    value[k] = url;
  }
  return prisma.$transaction(async (tx) => {
    const before = await listLinks(tx);
    const data = { value, status: 'APPROVED', updatedBy: actorName(user) };
    await tx.setting.upsert({ where: { key: KEY }, create: { key: KEY, ...data }, update: data });
    await audit(tx, user, { action: 'UPDATE', module: 'settings', recordId: KEY, before: { value: before }, after: { value }, note: 'Tautan pantauan Tabang' });
    return value;
  });
}
