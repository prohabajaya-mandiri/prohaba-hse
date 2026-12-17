import assert from 'node:assert/strict';
import test from 'node:test';
import { canAccess } from '../src/lib/access.js';
import { canDeleteMessage, chatWeekStart, presence } from '../src/lib/domain/chat.js';

test('chat direset Senin 00.00 waktu aplikasi (WIB)', () => {
  const start = (iso) => chatWeekStart(new Date(iso)).toISOString();
  assert.equal(start('2026-12-17T03:00:00Z'), '2026-12-13T17:00:00.000Z');
  assert.equal(start('2026-12-20T16:59:59Z'), '2026-12-13T17:00:00.000Z'); // Minggu 23.59 WIB
  assert.equal(start('2026-12-20T17:00:00Z'), '2026-12-20T17:00:00.000Z'); // Senin 00.00 WIB
});

test('status aktif mengikuti laporan terakhir', () => {
  const now = new Date('2026-12-17T03:00:00Z');
  assert.deepEqual(presence(new Date(now - 30_000), now), { active: true, seenMinutes: 0 });
  assert.deepEqual(presence(new Date(now - 600_000), now), { active: false, seenMinutes: 10 });
  assert.deepEqual(presence(null, now), { active: false, seenMinutes: null });
});

test('hak chat: HO, HSE Site, dan HRD ikut; peran lain tidak', () => {
  for (const r of ['HO_HSE', 'HSE_SITE', 'HRD']) assert.ok(canAccess(r, '/api/chat', 'POST'), r);
  for (const r of ['PJO', 'PM', 'DIREKSI']) assert.ok(!canAccess(r, '/api/chat'), r);
  const own = { authorId: 'a' };
  assert.ok(canDeleteMessage({ id: 'a', role: 'HSE_SITE' }, own) && canDeleteMessage({ id: 'x', role: 'HO_HSE' }, own));
  assert.ok(!canDeleteMessage({ id: 'b', role: 'HSE_SITE' }, own) && !canDeleteMessage({ id: 'b', role: 'HRD' }, own));
});
