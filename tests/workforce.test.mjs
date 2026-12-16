import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveReasonOf, candidateStep, employeeStatus, findCrew, healthOf, inProgress, laterDate, migrationGaps, monitorPermitEnd, parseDecision, uniqueCrews, withHistory } from '../src/lib/domain/workforce.js';

const today = new Date('2026-12-10T00:00:00Z');
const d = (s) => new Date(s + 'T00:00:00Z');
const status = (m, extra = {}) => employeeStatus(m, { health: 'FIT', today, ...extra }).status;

test('status karyawan dihitung dari permit, tahapan, dan hasil MCU', () => {
  assert.equal(status({ released: true, permitEnd: d('2027-01-12') }), 'AKTIF_BEKERJA');
  assert.equal(status({ released: true, permitEnd: d('2026-12-10') }), 'AKTIF_BEKERJA');
  assert.equal(status({ released: true, permitEnd: d('2026-12-09') }), 'PERMIT_HABIS');
  assert.equal(status({ permitEnd: d('2026-08-05'), far92: true, permitState: 'PERPANJANGAN' }), 'MENUNGGU_PERMIT');
  assert.equal(status({ permitEnd: d('2026-02-19'), permitState: 'PERPANJANGAN' }), 'PERMIT_HABIS');
  assert.equal(status({ permitState: 'NEW HIRE' }), 'MENUNGGU_PERMIT');
  assert.equal(status({ released: true, permitEnd: d('2027-01-12') }, { health: 'UNFIT' }), 'UNFIT');
  assert.equal(status(null), 'TANPA_DATA');
  assert.equal(status(null, { permitEnd: d('2027-03-01') }), 'AKTIF_BEKERJA');
});

test('perpanjangan: permit lama tetap berlaku sampai habis; rilis tanpa tanggal diberi tanda', () => {
  assert.equal(status({ renewalAt: today, permitState: 'PERPANJANGAN', permitEnd: d('2026-12-20') }), 'AKTIF_BEKERJA');
  assert.equal(status({ renewalAt: today, permitState: 'PERPANJANGAN', permitEnd: d('2026-12-01') }), 'MENUNGGU_PERMIT');
  assert.deepEqual(employeeStatus({ released: true }, { health: 'FIT', today }), { status: 'AKTIF_BEKERJA', end: null, dateMissing: true });
});

test('hasil MCU: isian terakhir berlaku, FIT WITH NOTE dihitung FIT', () => {
  assert.equal(healthOf({ group: 'MANPOWER', condition: 'FIT WITH NOTE' }, { result: 'FOLLOW_UP' }), 'FIT');
  assert.equal(healthOf({ group: 'CALON', mcuState: 'FOLLOW UP' }, null), 'FOLLOW_UP');
  assert.equal(healthOf({ group: 'CALON' }, { result: 'PENDING' }), 'PROSES');
  assert.equal(healthOf({ group: 'STAFF', condition: 'Normal' }, { result: 'UNFIT' }), 'UNFIT');
  assert.equal(healthOf({ group: 'STAFF', condition: 'Normal' }, null), 'NORMAL');
  assert.equal(healthOf({ group: 'STAFF', renewalAt: today }, { result: 'FIT' }), 'MCU_ULANG');
  assert.equal(healthOf(null, null), 'BELUM_MCU');
});

test('perpanjangan tidak dapat dimulai dua kali', () => {
  assert.equal(inProgress({ far92: true, released: false }), true);
  assert.equal(inProgress({ renewalAt: today }), true);
  assert.equal(inProgress({ far92: true, released: true }), false);
  assert.equal(inProgress(null), false);
});

test('calon siap migrasi hanya bila FIT dan FAR 92 lengkap', () => {
  assert.equal(candidateStep({ far92: true }, 'FOLLOW_UP'), 'FOLLOW_UP');
  assert.equal(candidateStep({ far92: false }, 'FIT'), 'FAR92');
  assert.equal(candidateStep({ far92: true }, 'FIT'), 'SIAP');
  assert.equal(candidateStep({ far92: true }, 'BELUM_MCU'), 'MCU');
});

test('migrasi wajib FAR 92 dan FIT', () => {
  assert.deepEqual(migrationGaps({ far92: true }, 'FIT'), []);
  assert.equal(migrationGaps({ far92: false }, 'FIT').length, 1);
  assert.equal(migrationGaps({ far92: true }, 'FOLLOW_UP').length, 1);
  assert.match(migrationGaps({ far92: false }, 'BELUM_MCU')[0], /FAR 92/);
});

test('pilihan mandor tidak ganda karena huruf besar atau spasi', () => {
  assert.deepEqual(uniqueCrews(['Regu B', 'HARIAN KANTOR', 'Harian  Kantor', '', null]), ['HARIAN KANTOR', 'Regu B']);
  assert.equal(findCrew(['Regu B'], ' regu b '), 'Regu B');
  assert.equal(findCrew(['Regu B'], 'Regu C'), null);
});

test('keputusan Excel dan alasan arsip', () => {
  assert.deepEqual(['TETAP', 'cuti', 'NON AKTIF', 'RESIGN', 'OUT', 'UNFIT & OUT', 'entah', ''].map(parseDecision), ['TETAP', 'CUTI', 'NONAKTIF', 'RESIGN', 'OUT', 'UNFIT_OUT', null, null]);
  assert.equal(archiveReasonOf({ workStatus: 'RESIGN', permitMonitor: { archiveReason: 'OUT' } }), 'RESIGN');
  assert.equal(archiveReasonOf({ workStatus: 'NONAKTIF', permitMonitor: null }), 'NONAKTIF');
});

test('riwayat permit tidak mencatat tanggal yang sama dua kali', () => {
  const once = withHistory({ permitEnd: d('2026-08-05') });
  assert.equal(once.length, 1);
  assert.equal(withHistory({ history: once, permitEnd: d('2026-08-05') }).length, 1);
});

test('permit dari tahapan: calon dan karyawan baru yang belum rilis tidak dihitung', () => {
  const permitEnd = d('2027-01-12');
  assert.equal(monitorPermitEnd({ group: 'STAFF', permitEnd, permitState: 'PERMIT AKTIF' }), permitEnd);
  assert.equal(monitorPermitEnd({ group: 'MANPOWER', permitEnd, permitState: null }), permitEnd);
  assert.equal(monitorPermitEnd({ group: 'STAFF', permitEnd, permitState: 'NEW HIRE' }), null);
  assert.equal(monitorPermitEnd({ group: 'STAFF', permitEnd, permitState: 'NEW HIRE', released: true }), permitEnd);
  assert.equal(monitorPermitEnd({ group: 'CALON', permitEnd, released: true }), null);
  assert.equal(monitorPermitEnd(null), null);
});

test('permit tercatat di dua tempat: tanggal paling akhir yang berlaku', () => {
  const [a, b] = [d('2026-12-01'), d('2027-06-01')];
  assert.equal(laterDate(a, b), b);
  assert.equal(laterDate(b, a), b);
  assert.equal(laterDate(null, a), a);
  assert.equal(laterDate(a, null), a);
  assert.equal(laterDate(null, undefined), null);
});
