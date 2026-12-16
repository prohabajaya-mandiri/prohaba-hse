import test from 'node:test';
import assert from 'node:assert/strict';
import { planHrd, returnDate, rowKey, sheetRows, sheetSites, statusFromNote } from '../src/lib/domain/hrd-import.js';

const siteCodes = ['HO', 'ANG', 'TBG', 'KTG', 'KTM', 'SRW'];
const person = (id, name, siteCode, extra) => ({ id, name, siteCode, category: 'STAFF', position: 'Driver', workStatus: 'ACTIVE', isFormer: false, candidate: false, ...extra });
const row = (sheet, name, note = 'On Site', position = 'Driver') => ({ sheet, row: 1, name, position, note });
const plan = (rows, people, extra) => planHrd({ rows, people, siteCodes, todayIso: '2026-12-16', ...extra });

test('sheet HRD dipetakan ke site; Adikarya mencakup dua site', () => {
  assert.deepEqual(sheetSites('OFFICE', siteCodes), ['HO']);
  assert.deepEqual(sheetSites(' Adikarya ', siteCodes), ['KTG', 'KTM']);
  assert.deepEqual(sheetSites('VALE', siteCodes), ['SRW']);
  assert.deepEqual(sheetSites('TBG', siteCodes), ['TBG']);
  assert.deepEqual(sheetSites('constructor', siteCodes), []);
});

test('keterangan: cuti menang atas "on site tgl", tanggal kembali terbaca', () => {
  assert.equal(statusFromNote('Cuti tgl on site (14Desember 2026)'), 'CUTI');
  assert.equal(statusFromNote('ON SITE'), 'ACTIVE');
  assert.equal(statusFromNote('DIRUMAHKAN'), 'DIRUMAHKAN');
  assert.equal(statusFromNote('Non Aktif'), 'NONAKTIF');
  assert.equal(statusFromNote(''), null);
  assert.equal(returnDate('Cuti tgl on site (14Desember 2026)'), '2026-12-14');
  assert.equal(returnDate('31 Feb 2026'), null);
  assert.equal(returnDate('CUTI'), null);
});

test('judul kolom dicari sendiri, kolom NIP tidak menggeser isi', () => {
  const rows = sheetRows('ANGSANA', [['DATA'], ['NO', 'NIP', 'NAMA', 'JABATAN', 'KETERANGAN'], [1, '20', ' Budi  Contoh ', 'Driver', 'On Site'], ['', '', '', '', '']], 7);
  assert.deepEqual(rows, [{ sheet: 'ANGSANA', row: 10, name: 'Budi Contoh', position: 'Driver', note: 'On Site' }]);
  assert.equal(sheetRows('X', [['a']]), null);
});

test('beda site, jabatan, status, orang baru, dan yang sama', () => {
  const r = plan([row('OFFICE', 'Budi Contoh', 'CUTI', 'Admin'), row('TABANG', 'Joko Misal'), row('ANGSANA', 'Sari Umpama')], [person('1', 'BUDI CONTOH', 'TBG'), person('2', 'JOKO MISAL', 'TBG')]);
  assert.deepEqual(r.items.map((i) => i.kind), ['CHANGE', 'SAME', 'NEW']);
  assert.deepEqual(r.items[0].changes, [['site', 'TBG', 'HO'], ['position', 'Driver', 'Admin'], ['status', 'ACTIVE', 'CUTI']]);
});

test('tidak tercantum hanya untuk site yang ada sheet-nya, tanpa calon', () => {
  const r = plan([row('TABANG', 'Joko Misal')], [person('1', 'JOKO MISAL', 'TBG'), person('2', 'RANI LAIN', 'TBG'), person('3', 'DODI HO', 'HO'), person('4', 'CALON SATU', 'TBG', { candidate: true })]);
  assert.deepEqual(r.missing.map((p) => p.id), ['2']);
});

test('ejaan mirip: pasti di site sama dipasangkan, ragu ditanyakan, pilihan lama diingat', () => {
  const people = [person('1', 'REMON ANUGERAH', 'TBG'), person('2', 'GILANG ANANDA', 'TBG')];
  const a = plan([row('TABANG', 'Remon Anugrah')], people).items[0];
  assert.deepEqual([a.kind, a.match.id, a.similar], ['SAME', '1', true]);
  const b = row('TABANG', 'Gilang');
  assert.equal(plan([b], people).items[0].kind, 'ASK');
  assert.equal(plan([b], people, { aliases: { gilang: '2' } }).items[0].kind, 'SAME');
  assert.equal(plan([b], people, { choices: { [rowKey(b)]: '2' } }).items[0].match.id, '2');
  assert.equal(plan([b], people, { choices: { [rowKey(b)]: 'new' } }).items[0].kind, 'NEW');
  assert.equal(plan([b], people, { choices: { [rowKey(b)]: 'x' } }).items[0].kind, 'ERROR');
});

test('nama baru ditanyakan bila ada staff site itu yang tidak tercantum', () => {
  const people = [person('1', 'MOHAMMAD NABILAH CONTOH', 'TBG'), person('2', 'JOKO MISAL', 'HO')];
  const b = row('TABANG', 'Muhammad Nabil');
  const it = plan([b], people).items[0];
  assert.deepEqual([it.kind, it.candidates.map((p) => p.id)], ['ASK', ['1']]);
  assert.equal(plan([b], people, { choices: { [rowKey(b)]: 'new' } }).items[0].kind, 'NEW');
});

test('arsip menjadi pengaktifan ulang; yang sudah keluar di file diabaikan', () => {
  const people = [person('1', 'BUDI CONTOH', 'KTM', { isFormer: true, workStatus: 'PHK' })];
  const r = plan([row('TABANG', 'Budi Contoh')], people).items[0];
  assert.equal(r.kind, 'RESTORE');
  assert.deepEqual(r.changes, [['site', 'KTM', 'TBG'], ['status', 'PHK', 'ACTIVE']]);
  assert.equal(plan([row('TABANG', 'Budi Contoh', 'RESIGN')], people).items[0].kind, 'SAME');
});

test('sheet dua site: yang sudah di salah satunya tetap, yang baru wajib pilih site', () => {
  const people = [person('1', 'BUDI CONTOH', 'KTM')];
  const b = row('ADIKARYA', 'Sari Umpama');
  const r = plan([row('ADIKARYA', 'Budi Contoh'), b], people);
  assert.deepEqual(r.items.map((i) => i.kind), ['SAME', 'ASK']);
  assert.equal(plan([row('ADIKARYA', 'Budi Contoh'), b], people, { targets: { [rowKey(b)]: 'KTG' } }).items[1].site, 'KTG');
  assert.equal(plan([row('ADIKARYA', 'Budi Contoh'), b], people, { targets: { [rowKey(b)]: 'HO' } }).items[1].kind, 'ASK');
});

test('nama ganda, jabatan kosong, dan bukan staff dilaporkan', () => {
  const r = plan([row('TABANG', 'Budi Contoh'), row('OFFICE', 'Budi Contoh'), row('TABANG', 'Joko Misal', 'On Site', ''), row('TABANG', 'Harian Satu')], [person('9', 'HARIAN SATU', 'TBG', { category: 'MANPOWER' })]);
  assert.deepEqual(r.items.map((i) => i.kind), ['ERROR', 'ERROR', 'ERROR', 'ERROR']);
});

test('calon dan mutasi terjadwal tidak diubah statusnya; cuti lewat tanggal diberi peringatan', () => {
  const r = plan([row('TABANG', 'Budi Contoh'), row('TABANG', 'Joko Misal'), row('ANGSANA', 'Rani Lain', 'Cuti tgl on site (14Desember 2026)')],
    [person('1', 'BUDI CONTOH', 'TBG', { candidate: true, workStatus: 'MCU' }), person('2', 'JOKO MISAL', 'TBG', { workStatus: 'MUTASI' }), person('3', 'RANI LAIN', 'ANG', { workStatus: 'CUTI' })]);
  assert.deepEqual(r.items.map((i) => i.kind), ['SAME', 'SAME', 'SAME']);
  assert.equal(r.items[2].warnings.length, 1);
});
