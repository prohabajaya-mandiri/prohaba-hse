// Aturan Chat HSE. Fungsi murni agar dapat diuji tanpa database.
import { TIMEZONE, today, weekRange } from '../dates.js';

export const CHAT_MAX_LENGTH = 2000;
// Aplikasi yang terbuka melapor paling lambat tiap 20 detik; lewat dari ini dianggap sudah ditutup.
const ACTIVE_MS = 75_000;

// Selisih jam zona aplikasi terhadap UTC (zona Indonesia: jam bulat, tanpa musim panas).
const OFFSET_HOURS = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, hour: '2-digit', hourCycle: 'h23' }).format(new Date('2026-01-01T00:00:00Z')));

/** Saat chat minggu ini dimulai: Senin pukul 00.00 waktu aplikasi. Pesan sebelum itu dihapus. */
export const chatWeekStart = (now = new Date()) => new Date(weekRange(today(now)).start.getTime() - OFFSET_HOURS * 3_600_000);

export function presence(lastSeenAt, now = new Date()) {
  if (!lastSeenAt) return { active: false, seenMinutes: null };
  const ms = now - new Date(lastSeenAt);
  return { active: ms < ACTIVE_MS, seenMinutes: Math.max(0, Math.floor(ms / 60_000)) };
}

/** Pesan boleh dihapus penulisnya atau HO HSE. */
export const canDeleteMessage = (user, message) => user.role === 'HO_HSE' || message.authorId === user.id;
