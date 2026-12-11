import test from 'node:test';
import assert from 'node:assert/strict';
import { arrivalFromNrp, kelompokOf, MONITOR_COLUMNS, nameScore, parseMonitorRow, SCORE_ASK, SCORE_AUTO, withAutoStatus } from '../src/lib/domain/permit-monitor.js';

const row = (group, values, url) => parseMonitorRow({ group, values, url });

test('baris spreadsheet: tanggal teks & serial, centang, tautan, kelompok', () => {
  const r = row('MANPOWER', {
    NRP: '229112601', NAMA: 'Budi (Budiono)', 'MANDOR / JENIS HARIAN': 'RUDI', JABATAN: 'Tukang', KELOMPOK: 'C1', KONDISI: 'fit with note',
    'BERKAS FAR 92': true, 'RILIS SKS': 'FALSE', 'PERMIT BERLAKU S/D': '05-08-2026', 'TANGGAL INDUKSI': 46360, 'STATUS PENGAJUAN PERMIT': 'WAITING PERMIT',
  }, 'https://drive.google.com/file/d/x/view');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.person, { nrp: '229112601', name: 'Budi', position: 'Tukang', category: 'HARIAN_KANTOR', boronganType: null });
  assert.equal(r.monitor.permitEnd.toISOString().slice(0, 10), '2026-08-05');
  assert.equal(r.monitor.inductionDate.toISOString().slice(0, 10), '2026-12-04');
  assert.equal(r.monitor.condition, 'FIT WITH NOTE');
  assert.equal(r.monitor.far92, true);
  assert.equal(r.monitor.sks, false);
  assert.equal(r.monitor.inductionUrl, 'https://drive.google.com/file/d/x/view');
  assert.equal(row('STAFF', { NRP: '11308004', NAMA: 'A' }, 'javascript:alert(1)').monitor.inductionUrl, null);
});

test('nilai yang tidak dikenal dilaporkan, bukan disimpan diam-diam', () => {
  const r = row('MANPOWER', { NRP: 'x', NAMA: 'A', KELOMPOK: 'C9', KONDISI: 'SAKIT', 'PERMIT BERLAKU S/D': 'besok' });
  assert.equal(r.errors.length, 4);
});

test('kategori calon dari kolom mandor; kelompok dapat dibentuk kembali', () => {
  const cat = (crew) => kelompokOf(row('CALON', { NRP: '230112600', NAMA: 'A', 'MANDOR / JENIS HARIAN': crew }).person);
  assert.deepEqual(['Alumunium', 'Harian Kantor', 'NASUKO', 'Staff'].map(cat), ['ALUMUNIUM', 'C1', 'C2', 'Staff']);
  assert.equal(kelompokOf(row('MANPOWER', { NRP: '20902001', NAMA: 'A', KELOMPOK: 'BAJA' }).person), 'BAJA');
});

test('centang tahapan memperbarui status, kecuali status diisi sendiri', () => {
  const base = { waiting: false, released: false, submission: null, permitState: 'NEW HIRE' };
  assert.equal(withAutoStatus(base, { waiting: true }).submission, 'WAITING PERMIT');
  assert.deepEqual(withAutoStatus({ ...base, waiting: true }, { released: true }), { released: true, submission: 'PERMIT RILIS', permitState: 'PERMIT AKTIF' });
  assert.equal(withAutoStatus(base, { waiting: true, submission: 'FOLLOW UP' }).submission, 'FOLLOW UP');
  assert.deepEqual(withAutoStatus(base, { sks: true }), { sks: true });
  assert.equal(withAutoStatus({ waiting: true, released: true, submission: 'PERMIT RILIS', permitState: 'PERMIT AKTIF' }, { released: false }).permitState, 'PERPANJANGAN');
});

test('NRP 9 digit memuat tanggal datang, NRP lama tidak', () => {
  assert.equal(arrivalFromNrp('229112601').toISOString().slice(0, 10), '2026-11-29');
  assert.equal(arrivalFromNrp('11308004'), null);
  assert.equal(arrivalFromNrp('231022600'), null);
});

test('kemiripan nama: singkatan dikenali, nama berbeda tidak dipasangkan otomatis', () => {
  assert.equal(nameScore('Joko Contoh', 'JOKO CONTOH'), 1);
  assert.ok(nameScore('M. Fajar Hidayat', 'Muhammad Fajar Hidayat') >= SCORE_AUTO);
  assert.ok(nameScore('Budi D.S', 'Budi Darma Saputra') >= SCORE_ASK);
  assert.ok(nameScore('Rahmat Misal', 'Joko Contoh') < SCORE_ASK);
});

test('kolom setiap sheet sama dengan spreadsheet', () => {
  assert.deepEqual(Object.values(MONITOR_COLUMNS).map((c) => c.length), [20, 20, 14]);
});

test('tautan pantauan hanya alamat Google https', async () => {
  const { validLinkUrl, MONITOR_LINKS } = await import('../src/lib/domain/permit-monitor.js');
  assert.deepEqual(MONITOR_LINKS.map(([k]) => k), ['sks', 'permit', 'induction', 'engineering']);
  assert.ok(validLinkUrl('https://script.google.com/macros/s/abc/exec'));
  assert.ok(validLinkUrl('https://docs.google.com/spreadsheets/d/abc/edit?gid=0#gid=0'));
  assert.ok(!validLinkUrl('http://script.google.com/macros/s/abc/exec'));
  assert.ok(!validLinkUrl('https://script.google.com.evil.example/x'));
  assert.ok(!validLinkUrl('javascript:alert(1)'));
  assert.ok(!validLinkUrl('https://docs.google.com/' + 'a'.repeat(500)));
});
