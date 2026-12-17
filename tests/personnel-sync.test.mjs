import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { canSyncPersonnel } from '../src/lib/access.js';
import { toDate } from '../src/lib/dates.js';
import { buildPersonnelExport, exportColumns, exportRow, personnelReport } from '../src/lib/domain/personnel-export.js';
import { COLUMN_GROUPS, DEFAULT_GROUPS, syncRows } from '../src/lib/domain/personnel-groups.js';
import { planSync, showValue } from '../src/lib/domain/personnel-sync.js';
import { readImportGrid } from '../src/lib/domain/personnel.js';

const choices = { sites: [], categories: ['STAFF', 'MANPOWER'], positions: ['Mekanik', 'Welder'] };
const person = (code, extra) => ({
  code, name: 'BUDI CONTOH', nik: '6402011203900001', ktpAddress: 'Jl. Contoh', siteCode: 'KTM', siteName: 'Kotim', category: 'MANPOWER', position: 'Mekanik', employeeNo: 'KTM-1', nip: 'KTM-1', nrp: null,
  startDate: toDate('2026-12-14'), birthDate: toDate('1990-03-12'), workStatus: 'ACTIVE', phoneWa: '081200000000', gender: 'L', mcuEnd: null, permitEnd: null, ...extra,
});
const A = person('PJM-000001');
const B = person('PJM-000002', { name: 'RINA CONTOH', nik: null, category: 'STAFF', position: 'Admin Site', employeeNo: null, nip: null, phoneWa: null, startDate: toDate('2024-01-01'), mcuEnd: toDate('2026-12-12') });
const sites = [{ code: 'HO', name: 'Head Office' }, { code: 'KTM', name: 'Kotim' }];
const week = { from: toDate('2026-12-11'), to: toDate('2026-12-17'), now: toDate('2026-12-17') };
const columns = exportColumns(choices, Object.keys(COLUMN_GROUPS));
const report = personnelReport({ people: [A, B], sites, ...week, left: [{ name: 'TONO', siteCode: 'KTM', date: toDate('2026-12-15') }, { name: 'LAMA', siteCode: 'KTM', date: toDate('2026-11-01') }, { name: 'TANPA TANGGAL', siteCode: 'KTM', date: null }] });

const workbook = (kinds = ['STAFF', 'MANPOWER']) => XLSX.read(buildPersonnelExport({ people: [A, B], kinds, columns, report, period: '-', stamp: '-' }));
const gridOf = (wb, name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true, blankrows: true, range: 0 });
const sheetsOf = (wb) => wb.SheetNames.map((name) => ({ name, rows: readImportGrid(gridOf(wb, name)) }));
const people = (...list) => new Map(list.map((p) => [p.code, { ...p, current: exportRow(columns, p) }]));
const edit = (changes, base = true) => ({ sheet: 'Manpower', row: { ...exportRow(columns, A), __row: 5, ...changes }, base: base ? exportRow(columns, A) : null });

test('laporan: masuk, keluar, dan masa berlaku sesuai periode', () => {
  assert.deepEqual(report.sites, [{ code: 'KTM', name: 'Kotim', staff: 1, manpower: 1, total: 2, joined: 1, left: 1, away: 0, incomplete: 1 }]);
  assert.equal(report.totals.total, 2);
  assert.deepEqual(report.expired.map((x) => [x.name, x.kind, x.days]), [['RINA CONTOH', 'MCU', -5]]);
});

test('Excel: sheet sesuai ceklist, angka tetap angka, dan kolom sesuai pilihan', () => {
  const wb = workbook();
  assert.deepEqual(wb.SheetNames, ['Ringkasan', 'Staff', 'Manpower', 'Pilihan', 'Asal']);
  assert.equal(wb.Sheets.Ringkasan.D5.v, 2);
  assert.deepEqual(workbook(['STAFF']).SheetNames, ['Ringkasan', 'Staff', 'Pilihan', 'Asal']);
  const headers = exportColumns(choices, DEFAULT_GROUPS).map((c) => c.header);
  assert.ok(!headers.includes('No Rekening') && headers.includes('NIK') && headers.at(-1) === 'Kode Data');
});

test('file yang belum diedit tidak menghasilkan perubahan', () => {
  const found = syncRows(sheetsOf(workbook()));
  assert.deepEqual([found.items.length, found.same, found.hasBase], [0, 2, true]);
  assert.deepEqual(planSync([edit({})], people(A)), []);
});

test('hanya sel yang diedit yang menjadi perubahan', () => {
  const wb = workbook();
  const at = gridOf(wb, 'Staff')[3].indexOf('No WA');
  XLSX.utils.sheet_add_aoa(wb.Sheets.Staff, [['081299999999']], { origin: { r: 4, c: at } });
  const found = syncRows(sheetsOf(wb));
  assert.equal(found.items.length, 1);
  const [r] = planSync(found.items, people(A, B));
  assert.deepEqual([r.name, r.at, r.changes], ['RINA CONTOH', 'Staff baris 5', [{ field: 'phoneWa', label: 'No WA', from: null, to: '081299999999', conflict: false }]]);
});

test('data yang berubah di aplikasi setelah diunduh tidak tertimpa', () => {
  const now = people({ ...A, phoneWa: '081277777777' });
  // Tidak disentuh di Excel: isi lama di file bukan perubahan.
  assert.deepEqual(planSync([edit({ Jabatan: 'Welder' })], now)[0].changes.map((c) => c.field), ['position']);
  const [r] = planSync([edit({ 'No WA': '081211111111' })], now);
  assert.deepEqual([r.changes[0].from, r.changes[0].conflict], ['081277777777', true]);
});

test('sel kosong, site, dan status kerja tidak mengubah data', () => {
  const [r] = planSync([edit({ 'No WA': '', Site: 'HO - Head Office', 'Status Kerja': 'Resign' })], people(A));
  assert.equal(r.changes.length, 0);
  assert.equal(r.warnings.length, 3);
});

test('tanggal tulisan tangan sama dengan nomor seri Excel; kode asing dan ganda ditolak', () => {
  assert.deepEqual(planSync([edit({ 'Tanggal Lahir': '12/03/1990' })], people(A)), []);
  assert.match(planSync([edit({ 'Kode Data': 'PJM-999999' })], people(A))[0].errors[0], /tidak ditemukan/);
  assert.match(planSync([edit({}), edit({})], people(A))[0].errors[0], /sudah ada/);
});

test('NRP format lama tetap dibaca sebagai NRP', () => {
  const T = person('PJM-000003', { siteCode: 'TBG', siteName: 'Tabang', employeeNo: '11308004', nip: null, nrp: '11308004' });
  const row = (no) => ({ sheet: 'Manpower', row: { ...exportRow(columns, T), __row: 5, 'NIP / NRP': no }, base: null });
  assert.deepEqual(planSync([row('11308004')], people(T)), []);
  assert.deepEqual(planSync([row('11308005')], people(T))[0].changes.map((c) => [c.field, c.from, c.to]), [['nrp', '11308004', '11308005']]);
});

test('NIK tidak ditampilkan utuh; hak akses HO HSE, HRD, dan HSE Site', () => {
  assert.equal(showValue('nik', '6402011203900001'), '…0001');
  assert.deepEqual(['HO_HSE', 'HRD', 'HSE_SITE', 'DIREKSI'].map((role) => canSyncPersonnel({ role })), [true, true, true, false]);
});
