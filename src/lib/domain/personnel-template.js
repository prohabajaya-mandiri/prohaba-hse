// Susunan template import karyawan: bagian, petunjuk singkat, dan pilihan dropdown.
import { BLOOD_TYPES, BORONGAN_TYPES, CATEGORY_LABELS, EMPLOYMENT_TYPES, importHeader, MARITAL_LABELS } from './personnel.js';
import { EDUCATION_LEVELS } from './registration.js';
import { columnName, writeStyledWorkbook } from '../xlsx-styled.js';

const ROWS = 1000;
const RED = 'B42318';
export const LINE = 'D5DAE1';
export const DATE = 'dd mmm yyyy';
const OTHER = 'Pilih dari daftar atau ketik sendiri';
const RELATIONS = ['Suami', 'Istri', 'Ayah', 'Ibu', 'Anak', 'Kakak', 'Adik', 'Paman', 'Bibi'];
const BANKS = ['BRI', 'BNI', 'Mandiri', 'BCA', 'BSI', 'BTN', 'CIMB Niaga', 'Danamon', 'Permata', 'Bank Aceh', 'Bankaltimtara', 'Bank Kalsel', 'Bank Kalteng', 'Bank Sumsel Babel', 'Bank Sulteng'];
const SHIRTS = ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL'];
const SHOES = Array.from({ length: 12 }, (_, i) => String(36 + i));

// [field, lebar, petunjuk, contoh, jenis]. Jenis: text | date | nik | { list, open } (open = boleh mengetik sendiri).
export const SECTIONS = (choices) => [
  ['Data wajib', RED, 'FDECEA', [
    ['name', 30, 'Sesuai KTP', 'BUDI CONTOH', 'text'],
    ['nik', 22, '16 angka', '6402011203900001', 'nik'],
    ['ktpAddress', 38, 'Sesuai KTP', 'Jl. Merdeka No. 1, Samarinda', 'text'],
    ['siteCode', 24, 'Pilih dari daftar', choices.sites[0] ?? 'HO - Head Office', { list: choices.sites }],
    ['category', 18, 'Pilih dari daftar', 'Staff', { list: choices.categories.map((c) => CATEGORY_LABELS[c]) }],
    ['position', 26, OTHER, 'Operator Excavator', { list: choices.positions, open: true }],
  ]],
  ['Pekerjaan', '1D4F91', 'E7EFF9', [
    ['employeeNo', 18, 'Boleh menyusul bila belum ada', '210122600', 'text'],
    ['startDate', 17, 'Contoh: 01/12/2026. Kosong = hari ini', '01/12/2026', 'date'],
    ['workStatus', 15, 'Pilih. Kosong = Aktif', 'Aktif', { list: ['Aktif', 'Non Aktif'] }],
    ...(choices.categories.includes('BORONGAN') ? [['boronganType', 17, 'Hanya untuk Borongan', '', { list: BORONGAN_TYPES }]] : []),
    ['employmentType', 19, 'Diisi HRD / HO HSE', 'PKWT', { list: EMPLOYMENT_TYPES }],
    ['contractEndDate', 20, 'Hanya untuk PKWT', '30/11/2027', 'date'],
    ['foremanRef', 18, 'Hanya untuk Harian Mandor', '', 'text'],
  ]],
  ['Data pribadi', '086840', 'E3F3EA', [
    ['birthPlace', 18, 'Kota atau kabupaten', 'Samarinda', 'text'],
    ['birthDate', 17, 'Contoh: 12/03/1990', '12/03/1990', 'date'],
    ['gender', 16, 'Pilih dari daftar', 'Laki-laki', { list: ['Laki-laki', 'Perempuan'] }],
    ['maritalStatus', 17, 'Pilih dari daftar', 'Menikah', { list: Object.values(MARITAL_LABELS) }],
    ['education', 15, 'Pilih dari daftar', 'SMA/SMK', { list: EDUCATION_LEVELS }],
    ['major', 20, 'Jurusan sekolah', 'Teknik Mesin', 'text'],
    ['originRegion', 18, 'Daerah asal', 'Kutai Kartanegara', 'text'],
    ['domicileAddress', 34, 'Kosongkan bila sama dengan KTP', '', 'text'],
    ['phoneWa', 19, 'Diawali 08', '081200000000', 'text'],
    ['bloodType', 12, 'Pilih', 'O', { list: BLOOD_TYPES }],
  ]],
  ['Kontak darurat', '9A4B00', 'FCEFE0', [
    ['emergencyName', 24, 'Nama keluarga', 'Ani', 'text'],
    ['emergencyPhone', 20, 'Diawali 08', '081211111111', 'text'],
    ['emergencyRelation', 20, OTHER, 'Istri', { list: RELATIONS, open: true }],
  ]],
  ['Pajak & BPJS', '5B3A8C', 'EFE9F8', [
    ['npwp', 24, '15 atau 16 angka', '', 'text'],
    ['bpjsKesehatan', 20, 'Nomor kartu', '', 'text'],
    ['bpjsKetenagakerjaan', 22, 'Nomor kartu', '', 'text'],
  ]],
  ['Rekening', '0B6470', 'E2F1F3', [
    ['bankName', 18, OTHER, 'BRI', { list: BANKS, open: true }],
    ['bankAccount', 22, 'Angka saja', '', 'text'],
    ['bankAccountName', 26, 'Sesuai buku tabungan', '', 'text'],
  ]],
  ['Seragam & APD', '4A5564', 'ECEFF3', [
    ['shirtSize', 13, 'Pilih', 'L', { list: SHIRTS }],
    ['shoeSize', 14, 'Pilih', '42', { list: SHOES }],
  ]],
];

/** Validasi sel (dropdown, tanggal, NIK) untuk baris first–last; pilihannya dibaca dari sheet Pilihan. */
export function cellValidations(columns, first, last) {
  const lists = columns.filter((c) => c.kind.list?.length);
  return columns.flatMap((c, i) => {
    const range = `${columnName(i)}${first}:${columnName(i)}${last}`;
    const title = c.header.slice(0, 32);
    if (c.kind.list?.length) {
      const col = columnName(lists.indexOf(c));
      return [{ range, type: 'list', f1: `Pilihan!$${col}$2:$${col}$${c.kind.list.length + 1}`, strict: c.kind.open ? null : true, title, message: c.kind.open ? OTHER + '.' : 'Pilih salah satu dari daftar.' }];
    }
    if (c.kind === 'date') return [{ range, type: 'date', operator: 'between', f1: 14611, f2: 73050, strict: false, title, message: 'Isi tanggal, contoh 12/03/1990.' }];
    if (c.kind === 'nik') return [{ range, type: 'textLength', operator: 'equal', f1: 16, strict: true, title, message: 'NIK harus 16 angka.' }];
    return [];
  });
}

/** Sheet tersembunyi berisi pilihan dropdown. */
export function choiceSheet(columns) {
  const lists = columns.filter((c) => c.kind.list?.length);
  return {
    name: 'Pilihan', hidden: true, columns: lists.map(() => 24),
    rows: [{ cells: lists.map((c) => ({ value: c.header, style: { bold: true } })) }, ...Array.from({ length: Math.max(...lists.map((c) => c.kind.list.length)) }, (_, r) => ({ cells: lists.map((c) => (c.kind.list[r] ? { value: c.kind.list[r], style: { format: '@' } } : null)) }))],
  };
}

function guideSheet(columns) {
  const steps = [
    'Isi data di sheet Personel mulai dari baris di bawah judul kolom. Satu baris untuk satu orang.',
    'Kolom berjudul merah dengan tanda * wajib diisi. Kolom lain boleh dikosongkan dan dilengkapi kemudian.',
    'Ketuk panah di dalam sel untuk memilih dari daftar.',
    'Jangan mengubah judul kolom. Kolom yang tidak dipakai boleh dibiarkan kosong.',
    'Simpan, lalu unggah lewat menu Karyawan > Import Excel. Hasilnya diperiksa dulu sebelum disimpan.',
    'NIK yang sudah terdaftar tidak membuat data ganda; barisnya dilewati.',
  ];
  const cell = { border: LINE, wrap: true };
  const head = { bold: true, color: 'FFFFFF', fill: '064A2E', border: LINE };
  return {
    name: 'Petunjuk', gridLines: false, columns: [20, 28, 12, 44, 32],
    rows: [
      { height: 30, cells: [{ value: 'Cara mengisi data karyawan', style: { bold: true, size: 16, color: '064A2E' } }] },
      ...steps.map((s, i) => ({ height: 21, cells: [{ value: `${i + 1}. ${s}`, style: {} }] })),
      { height: 14, cells: [] },
      { height: 24, cells: ['Bagian', 'Kolom', 'Wajib', 'Cara mengisi', 'Contoh'].map((value) => ({ value, style: head })) },
      ...columns.map((c) => ({
        height: 21,
        cells: [
          { value: c.section, style: { ...cell, bold: true, color: c.color, fill: c.tint } }, { value: c.header, style: cell },
          { value: c.required ? 'Wajib' : '', style: { ...cell, bold: true, color: RED } }, { value: c.hint, style: cell }, { value: c.example, style: { ...cell, color: '52606D' } },
        ],
      })),
    ],
  };
}

/**
 * Template .xlsx. choices: { sites: ["KTM - Kotim"], categories: [kode], positions: [jabatan] }.
 * `plain`: judul kolom di baris pertama tanpa baris bagian, untuk aplikasi lain yang membaca berkasnya sendiri.
 */
export function buildPersonnelTemplate(choices, { plain = false } = {}) {
  const columns = SECTIONS(choices).flatMap(([section, color, tint, items]) => items.map(([field, width, hint, example, kind], i) => ({ ...importHeader(field), field, width, hint, example, kind, section, color, tint, first: i === 0 })));
  const header = { height: 30, cells: columns.map((c) => ({ value: c.header + (c.required ? ' *' : ''), style: { bold: true, wrap: true, border: LINE, ...(c.required ? { color: 'FFFFFF', fill: RED } : { color: c.color, fill: c.tint }) } })) };
  // Tanpa sel gabungan: sel gabungan yang melewati kolom beku ditolak Google Sheets.
  const top = plain ? [header] : [
    { height: 28, cells: columns.map((c, i) => ({ value: i === 0 ? 'DATA KARYAWAN' : i === 1 ? 'Judul merah dengan tanda * wajib diisi. Judul lain boleh dikosongkan.' : '', style: i === 0 ? { bold: true, size: 14, color: '064A2E' } : { color: '52606D' } })) },
    { height: 24, cells: columns.map((c) => ({ value: c.first ? c.section.toUpperCase() : '', style: { bold: true, color: 'FFFFFF', fill: c.color } })) },
    { height: 32, cells: columns.map((c) => ({ value: c.hint, style: { italic: true, size: 9, color: '52606D', fill: c.tint, wrap: true } })) },
    header,
  ];
  const first = top.length + 1;
  const last = top.length + ROWS;
  const empty = { height: 20, cells: columns.map((c) => ({ style: { border: LINE, format: c.kind === 'date' ? DATE : '@', ...(c.required ? { fill: 'FFF8F7' } : {}) } })) };
  const validations = cellValidations(columns, first, last);
  const end = columnName(columns.length - 1);
  const required = columns.map((c, i) => (c.required ? i : -1)).filter((i) => i >= 0);
  return writeStyledWorkbook([
    {
      name: 'Personel', columns: columns.map((c) => c.width), freeze: { x: 1, y: top.length }, rows: [...top, ...Array.from({ length: ROWS }, () => empty)], validations,
      // Baris yang mulai diisi: kolom wajib yang masih kosong ditandai merah muda.
      highlights: [{ range: `${columnName(required[0])}${first}:${columnName(required.at(-1))}${last}`, fill: 'F9C6C0', formula: `AND(COUNTA($A${first}:$${end}${first})>0,LEN(A${first})=0)` }],
    },
    guideSheet(columns),
    choiceSheet(columns),
  ]);
}
