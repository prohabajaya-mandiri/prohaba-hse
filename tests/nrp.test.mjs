import test from 'node:test';
import assert from 'node:assert/strict';
import { nrpPrefix, usesNrp } from '../src/lib/domain/nrp.js';
import { registrationChecks } from '../src/lib/domain/registration.js';
import { categoriesFor, categoryAllowed, identityMayFollow, mapImportRow, normalizeCategory, normalizeImportRow } from '../src/lib/domain/personnel.js';
import { assignNrp } from '../src/lib/services/nrp.js';

const fakeTx = (people) => {
  const seq = {}, groups = {};
  return {
    permitMonitor: { upsert: async ({ where, create }) => { groups[where.personnelId] ??= create.group; } },
    groups,
    sequence: { upsert: async ({ where: { key } }) => ({ value: (seq[key] = (seq[key] ?? 0) + 1) }) },
    personnel: {
      findUnique: async ({ where }) => people.find((p) => (where.id ? p.id === where.id : p.nrp === where.nrp)) ?? null,
      update: async ({ where, data }) => Object.assign(people.find((p) => p.id === where.id), data),
    },
  };
};

test('NRP mengikuti pola Tabang: staff/non-staff + tanggal datang + urutan', () => {
  assert.equal(nrpPrefix('STAFF', '2026-12-05'), '1051226');
  assert.equal(nrpPrefix('BORONGAN', new Date('2026-12-10T00:00:00Z')), '2101226');
  assert.equal(usesNrp('TBG'), true);
  assert.equal(usesNrp('KTG'), false);
});

test('NRP otomatis melewati nomor terpakai, tidak mengganti NRP lama, dan hanya di Tabang', async () => {
  const people = [{ id: 'lama', nrp: '210122600', category: 'MANPOWER' }, { id: 'a', category: 'BORONGAN' }, { id: 'b', category: 'MANPOWER' }, { id: 'c', category: 'STAFF' }];
  const tx = fakeTx(people);
  assert.equal(await assignNrp(tx, 'a', { code: 'TBG' }, '2026-12-10'), '210122601');
  assert.equal(await assignNrp(tx, 'b', { code: 'TBG' }, '2026-12-10'), '210122602');
  assert.equal(await assignNrp(tx, 'lama', { code: 'TBG' }, '2026-12-11'), '210122600');
  assert.equal(await assignNrp(tx, 'c', { code: 'KTG' }, '2026-12-10'), null);
  assert.equal(people[3].nrp, undefined);
});

test('Borongan hanya di Tabang dan dikenali dari file import', () => {
  assert.equal(categoryAllowed('BORONGAN', 'TBG'), true);
  assert.equal(categoryAllowed('BORONGAN', 'KTG'), false);
  assert.ok(!categoriesFor(['KTG', 'HO']).includes('BORONGAN'));
  assert.ok(categoriesFor(['KTG', 'TBG']).includes('BORONGAN'));
  assert.equal(normalizeCategory('Borongan'), 'BORONGAN');
  const { body } = normalizeImportRow(mapImportRow({ 'NRP (khusus Tabang)': 210122600, 'Kategori (Staff/Harian Kantor/Harian Mandor/Borongan)': 'Borongan', 'Jenis Borongan (Baja/Alumunium)': 'ALUMUNIUM' }));
  assert.deepEqual(body, { nrp: '210122600', category: 'BORONGAN', boronganType: 'Alumunium' });
});

test('NIK boleh menyusul hanya untuk import HO HSE di Tabang yang ber-NRP', () => {
  assert.equal(identityMayFollow('HO_HSE', 'TBG', '210122600'), true);
  assert.equal(identityMayFollow('HO_HSE', 'TBG', ''), false);
  assert.equal(identityMayFollow('HSE_SITE', 'TBG', '210122600'), false);
  assert.equal(identityMayFollow('HO_HSE', 'KTG', '210122600'), false);
});

test('status Non Aktif dikenali dari file import; pendaftaran bernama sama diberi peringatan', () => {
  assert.equal(normalizeImportRow(mapImportRow({ 'Status Kerja (Active/Non Aktif)': 'Non Aktif' })).body.workStatus, 'NONAKTIF');
  const data = { nik: '6402011203900001', birthDate: '1990-03-12', gender: 'L', hasKtp: true };
  const warned = registrationChecks(data, { withoutNik: { name: 'Budi', nrp: '210122600' } }).find((c) => c.key === 'withoutNik');
  assert.equal(warned.level, 'danger');
  assert.equal(registrationChecks(data).some((c) => c.key === 'withoutNik'), false);
});
