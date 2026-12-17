import { randomUUID } from 'node:crypto';
import { prisma } from '../prisma.js';
import { MODULES } from '../access.js';
import { actorName, audit } from '../audit.js';
import { canDeleteMessage, CHAT_MAX_LENGTH, chatWeekStart, presence } from '../domain/chat.js';
import { readUpload, storeFile } from '../files.js';
import { ensure, InputError, text } from '../validation.js';
import { detachFiles, filesOf, groupBy, purgeObjects } from './common.js';

const LIMIT = 300;
const ORDER = [{ createdAt: 'desc' }, { id: 'desc' }];
const thisWeek = () => ({ createdAt: { gte: chatWeekStart() } });

async function members() {
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { in: MODULES.chat.read } },
    select: { id: true, name: true, role: true, avatarFileId: true, lastSeenAt: true, sites: { select: { site: { select: { name: true } } } } },
    orderBy: { name: 'asc' },
  });
  return users
    .map(({ sites, lastSeenAt, ...u }) => ({ ...u, sites: u.role === 'HSE_SITE' ? sites.map((s) => s.site.name) : [], ...presence(lastSeenAt) }))
    .sort((a, b) => Number(b.active) - Number(a.active) || (a.seenMinutes ?? Infinity) - (b.seenMinutes ?? Infinity));
}

/**
 * Dipanggil berkala oleh aplikasi yang terbuka. `version` berubah bila ada pesan baru atau terhapus;
 * pesannya hanya dikirim bila berbeda dari yang sudah dimiliki pemanggil.
 */
export async function readChat(user, { version = null, visible = false } = {}) {
  if (visible) await prisma.user.updateMany({ where: { id: user.id, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(Date.now() - 15_000) } }] }, data: { lastSeenAt: new Date() } });
  const [count, last, people] = await Promise.all([
    prisma.chatMessage.count({ where: thisWeek() }),
    prisma.chatMessage.findFirst({ where: thisWeek(), orderBy: ORDER, select: { id: true } }),
    members(),
  ]);
  const current = `${count}:${last?.id ?? ''}`;
  if (current === version) return { version: current, members: people };
  const rows = (await prisma.chatMessage.findMany({ where: thisWeek(), orderBy: ORDER, take: LIMIT })).reverse();
  const files = groupBy(await filesOf('CHAT', rows.map((r) => r.id)), 'entityId');
  return { version: current, members: people, messages: rows.map((r) => ({ ...r, photoId: files[r.id]?.[0]?.id ?? null })) };
}

export async function sendMessage(user, form) {
  const photo = form.get('photo');
  const body = text(form.get('body') ?? '', 'Pesan', CHAT_MAX_LENGTH, true) ?? '';
  ensure(body || photo, 'Tulis pesan atau pilih foto.');
  const recent = await prisma.chatMessage.count({ where: { authorId: user.id, createdAt: { gt: new Date(Date.now() - 60_000) } } });
  if (recent >= 20) throw new InputError('Terlalu banyak pesan. Tunggu sebentar.', 429);
  const upload = photo ? await readUpload(photo, { imagesOnly: true }) : null;
  ensure(!upload || upload.mimeType.startsWith('image/'), 'Hanya foto JPG, PNG, atau WEBP.');
  const id = randomUUID();
  const file = upload && await storeFile(upload, { entityType: 'CHAT', entityId: id, label: 'Foto chat', uploadedBy: user.id });
  try {
    await prisma.$transaction(async (tx) => {
      if (file) await tx.fileObject.create({ data: file });
      await tx.chatMessage.create({ data: { id, authorId: user.id, authorName: actorName(user), body } });
    });
  } catch (e) {
    if (file) await purgeObjects([file.storageKey]);
    throw e;
  }
  return { id };
}

export async function deleteMessage(user, id) {
  const keys = await prisma.$transaction(async (tx) => {
    const message = await tx.chatMessage.findUnique({ where: { id } });
    ensure(message, 'Pesan sudah tidak ada.', 404);
    if (!canDeleteMessage(user, message)) throw new InputError('Hanya penulis pesan atau HO HSE yang dapat menghapus.', 403);
    const files = await detachFiles(tx, 'CHAT', id);
    await tx.chatMessage.delete({ where: { id } });
    // Isi pesan orang lain tidak disalin ke audit log; cukup siapa dan kapan.
    if (message.authorId !== user.id) await audit(tx, user, { action: 'DELETE', module: 'chat', recordId: id, note: `Pesan ${message.authorName} di Chat HSE dihapus` });
    return files;
  });
  await purgeObjects(keys);
  return { ok: true };
}

/** Hapus permanen pesan dan foto minggu lalu. Dijalankan tugas harian. */
export async function purgeChat() {
  const old = { createdAt: { lt: chatWeekStart() } };
  const ids = (await prisma.chatMessage.findMany({ where: old, select: { id: true } })).map((m) => m.id);
  if (!ids.length) return 0;
  const keys = await prisma.$transaction(async (tx) => {
    const files = await detachFiles(tx, 'CHAT', { in: ids });
    await tx.chatMessage.deleteMany({ where: { id: { in: ids } } });
    return files;
  });
  await purgeObjects(keys);
  return ids.length;
}
