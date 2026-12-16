import assert from 'node:assert/strict';
import test from 'node:test';
import { isHsePosition, matchPerson, parseHseForm, shirtTotals } from '../src/lib/domain/hse-account.js';

const base = {
  name: ' budi  contoh ', position: 'Safety Officer', siteId: 'ktm', nik: '3201010101900001', birthDate: '1990-01-01', ktpAddress: 'Jl. KTP 1', emergencyName: 'Ani', emergencyPhone: '081211111111', emergencyRelation: 'Istri',
  email: ' Contoh@Mail.test ', phoneWa: '081200000000', education: 'S1', consent: true,
  shirtSize: 'L',
};
test('jabatan HSE dikenali tanpa salah tangkap', () => {
  for (const p of ['Safety Officer', 'Safety Man', 'Admin SHE', 'HSE OFFICER HO', 'Ahli K3']) assert.ok(isHsePosition(p), p);
  for (const p of ['Mekanik', 'Sheet Metal', 'Operator', null]) assert.ok(!isHsePosition(p), String(p));
});

test('isian formulir HSE dirapikan', () => {
  const r = parseHseForm(base);
  assert.equal(r.name, 'BUDI CONTOH');
  assert.equal(r.email, 'contoh@mail.test');
  assert.equal(r.data.nik, base.nik);
});

test('isian formulir HSE menolak data yang tidak sah', () => {
  const bad = (over, pattern) => assert.throws(() => parseHseForm({ ...base, ...over }), pattern);
  bad({ consent: false }, /Persetujuan/);
  bad({ name: '' }, /Nama lengkap/);
  bad({ nik: '123' }, /NIK/);
  bad({ password: 'kiriman-luar' }, /Field tidak diizinkan/);
  bad({ shirtSize: 'JUMBO' }, /Ukuran baju/);
  bad({ role: 'HO_HSE' }, /Field tidak diizinkan/);
});

test('isian dicocokkan ke karyawan lewat nama, utamakan site yang dipilih', () => {
  const people = [{ id: 1, name: 'BUDI CONTOH', currentSiteId: 'ktm' }, { id: 2, name: 'BUDI CONTOH', currentSiteId: 'tbg' }, { id: 3, name: 'ANI CONTOH', currentSiteId: 'tbg' }];
  assert.equal(matchPerson({ name: 'Budi Contoh', siteId: 'ktm' }, people).id, 1);
  assert.equal(matchPerson({ name: 'ANI CONTOH', siteId: 'ktm' }, people).id, 3);
  assert.equal(matchPerson({ name: 'BUDI CONTOH', siteId: 'lht' }, people), null);
  assert.equal(matchPerson({ name: 'CICI', siteId: 'ktm' }, people), null);
});

test('jumlah baju per ukuran, urut dari yang terkecil', () => {
  const rows = [{ shirtSize: 'XL' }, { shirtSize: 'M' }, { shirtSize: 'XL' }, { shirtSize: null }, { shirtSize: '42' }];
  assert.deepEqual(shirtTotals(rows), [['M', 1], ['XL', 2], ['42', 1]]);
});
