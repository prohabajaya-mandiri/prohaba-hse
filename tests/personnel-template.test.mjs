import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { mapImportRow, normalizeImportRow, readImportGrid } from '../src/lib/domain/personnel.js';
import { buildPersonnelTemplate } from '../src/lib/domain/personnel-template.js';

const choices = { sites: ['KTM - Kotim', 'TBG - Tabang'], categories: ['STAFF', 'MANPOWER', 'BORONGAN'], positions: ['Mekanik', 'Safety & HSE'] };
const open = (options) => XLSX.read(buildPersonnelTemplate(choices, options));
const gridOf = (wb) => XLSX.utils.sheet_to_json(wb.Sheets.Personel, { header: 1, defval: '', raw: true, blankrows: true, range: 0 });

test('template terbaca: kolom wajib di depan, tanpa kolom NRP khusus, tanpa baris isian palsu', () => {
  const wb = open();
  assert.deepEqual(wb.SheetNames, ['Personel', 'Petunjuk', 'Pilihan']);
  const grid = gridOf(wb);
  assert.deepEqual(grid[3].slice(0, 7), ['Nama *', 'NIK *', 'Alamat KTP *', 'Site *', 'Kategori *', 'Jabatan *', 'NIP / NRP']);
  assert.ok(!grid[3].some((h) => /tabang/i.test(h)));
  assert.equal(readImportGrid(grid).length, 0);
  assert.equal(gridOf(open({ plain: true }))[0][0], 'Nama *');
  assert.equal(wb.Sheets.Pilihan.A2.v, 'KTM - Kotim');
});

test('isian template terbaca dengan nomor baris Excel yang benar', () => {
  const grid = gridOf(open());
  const put = (row, values) => { grid[row - 1] = grid[3].map((h) => values[h.replace(' *', '')] ?? ''); };
  const wajib = { NIK: '6402011203900001', 'Alamat KTP': 'Jl. Contoh', Jabatan: 'Mekanik' };
  put(5, { ...wajib, Nama: 'Budi', Site: 'TBG - Tabang', Kategori: 'Harian Mandor', 'NIP / NRP': '210122600', 'Status Kerja': 'Aktif', 'Status Nikah': 'Belum menikah', 'Jenis Kelamin': 'Laki-laki', 'Tanggal Lahir': 32944 });
  put(7, { ...wajib, Nama: 'Ani', Site: 'KTM - Kotim', Kategori: 'Staff', 'NIP / NRP': '210122600' });
  const rows = readImportGrid(grid);
  assert.deepEqual(rows.map((r) => r.__row), [5, 7]);
  const [a, b] = rows.map((r) => normalizeImportRow(mapImportRow(r)).body);
  assert.deepEqual(a, { nrp: '210122600', name: 'Budi', nik: wajib.NIK, birthDate: '1990-03-12', gender: 'L', maritalStatus: 'BELUM_MENIKAH', ktpAddress: 'Jl. Contoh', category: 'MANPOWER', position: 'Mekanik', siteCode: 'TBG', workStatus: 'ACTIVE' });
  assert.equal(b.nip, '210122600');
  assert.equal(b.nrp, undefined);
});

test('file template lama dengan judul di baris pertama tetap terbaca', () => {
  const rows = readImportGrid([['NIK *', 'NIP', 'NRP (khusus Tabang)', 'Nama *', 'Kode Site *'], ['1', '77', '210122600', 'Budi', 'TBG'], ['', '', '', '', '']]);
  assert.equal(rows.length, 1);
  assert.deepEqual(normalizeImportRow(mapImportRow(rows[0])).body, { nik: '1', nip: '77', nrp: '210122600', name: 'Budi', siteCode: 'TBG' });
});
