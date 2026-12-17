import assert from 'node:assert/strict';
import test from 'node:test';
import { isHsePosition, parseAccountList } from '../src/lib/domain/hse-account.js';

test('jabatan HSE dikenali tanpa salah tangkap', () => {
  for (const p of ['Safety Officer', 'Safety Man', 'Admin SHE', 'HSE OFFICER HO', 'Ahli K3']) assert.ok(isHsePosition(p), p);
  for (const p of ['Mekanik', 'Sheet Metal', 'Operator', null]) assert.ok(!isHsePosition(p), String(p));
});

test('daftar akun yang ditempel dicocokkan ke tim HSE', () => {
  const site = { name: 'Kotim', isHo: false };
  const team = [
    { personnelId: 'a', name: 'BUDI CONTOH', site }, { personnelId: 'b', name: 'ANI', site }, { personnelId: 'c', name: 'CICI', site, hasAccount: true },
  ];
  const { accounts, skipped } = parseAccountList([
    'No.\tNama\tEmail\tPassword', '1\tBudi Contoh\tBudi@Contoh.test\tsandi.contoh.1', '2. Ani = ani@contoh.test', '3  DEDI HARIAN', '4\tCici\tcici@contoh.test\tsandi.contoh.2',
    '5\tEko\teko@contoh.test\tsandi.contoh.3', '6\tAni\tani@contoh.test\tpendek',
  ].join('\n'), team);
  assert.deepEqual(skipped, ['3  DEDI HARIAN']);
  assert.deepEqual(accounts.map((a) => [a.personnelId, a.email, a.password, Boolean(a.problem)]), [
    ['a', 'budi@contoh.test', 'sandi.contoh.1', false], ['b', 'ani@contoh.test', '', false], ['c', 'cici@contoh.test', 'sandi.contoh.2', true],
    [null, 'eko@contoh.test', 'sandi.contoh.3', true], ['b', 'ani@contoh.test', 'pendek', true],
  ]);
});
