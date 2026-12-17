// Excel hasil export karyawan: rapi untuk dibaca, dan bisa diunggah lagi untuk memperbarui data (personnel-sync.js).
import { columnName, writeStyledWorkbook } from '../xlsx-styled.js';
import { formatDate } from '../dates.js';
import { labelOf } from '../labels.js';
import { cellValidations, choiceSheet, DATE, LINE, SECTIONS } from './personnel-template.js';
import { CATEGORY_LABELS, importHeader, MARITAL_LABELS } from './personnel.js';
import { BASE_SHEET, CODE_HEADER, COLUMN_GROUPS, DATA_KINDS } from './personnel-groups.js';

const DARK = '064A2E';
const GRAY = 'ECEFF3';
const STRIPE = 'F5FAF7';
const GROUP_OF = Object.fromEntries(Object.entries(COLUMN_GROUPS).map(([key, label]) => [label, key]));
// Site dan status kerja punya riwayat sendiri, jadi hanya berubah lewat menunya.
const READ_ONLY = ['siteCode', 'workStatus', 'mcuEnd', 'permitEnd', 'code'];
const OWN_HEADERS = { mcuEnd: 'MCU berlaku s/d', permitEnd: 'Permit berlaku s/d', code: CODE_HEADER };
const MISSING = [['nik', 'NIK'], ['ktpAddress', 'Alamat KTP'], ['employeeNo', 'NIP/NRP'], ['phoneWa', 'No WA']];
export const missingFields = (p) => MISSING.filter(([f]) => !p[f]).map(([, label]) => label);
export const isStaff = (p) => p.category === 'STAFF';

const serial = (d) => (d ? Math.round(new Date(d).getTime() / 86400000) + 25569 : '');
const DISPLAY = {
  siteCode: (p) => (p.siteCode ? `${p.siteCode} - ${p.siteName}` : ''),
  category: (p) => CATEGORY_LABELS[p.category] ?? p.category,
  workStatus: (p) => ({ ACTIVE: 'Aktif', NONAKTIF: 'Non Aktif' })[p.workStatus] ?? labelOf(p.workStatus),
  gender: (p) => ({ L: 'Laki-laki', P: 'Perempuan' })[p.gender] ?? '',
  maritalStatus: (p) => MARITAL_LABELS[p.maritalStatus] ?? p.maritalStatus ?? '',
};
const cellValue = (c, p) => (DISPLAY[c.field] ? DISPLAY[c.field](p) : c.kind === 'date' ? serial(p[c.field]) : String(p[c.field] ?? ''));

/** Kolom sesuai kelompok yang dicentang. Data wajib dan Kode Data selalu ikut agar orangnya bisa dikenali lagi. */
export function exportColumns(choices, groups) {
  const sections = Object.fromEntries(SECTIONS(choices).map((s) => [GROUP_OF[s[0]] ?? 'wajib', s]));
  sections.mcu = [COLUMN_GROUPS.mcu, '0B6470', 'E2F1F3', [['mcuEnd', 17, '', '', 'date'], ['permitEnd', 18, '', '', 'date']]];
  const used = Object.keys(COLUMN_GROUPS).filter((g) => g === 'wajib' || groups.includes(g)).map((g) => sections[g]);
  return [...used, ['Untuk sinkron', '4A5564', GRAY, [['code', 20, '', '', 'text']]]].flatMap(([section, color, tint, items]) => items.map(([field, width, , , kind], i) => {
    const locked = READ_ONLY.includes(field);
    return {
      field, width, color, tint, locked, section: i ? '' : section, kind: locked && kind !== 'date' ? 'text' : kind,
      ...(OWN_HEADERS[field] ? { header: OWN_HEADERS[field], required: false } : importHeader(field)),
    };
  }));
}

/** Satu orang sebagai baris file (judul kolom → nilai), sama dengan yang tertulis di Excel. */
export const exportRow = (columns, p) => Object.fromEntries(columns.map((c) => [c.header, cellValue(c, p)]));

function dataSheet(name, columns, people, stamp) {
  const top = 4;
  const needed = MISSING.map(([f]) => f);
  return {
    name, gridLines: false, columns: columns.map((c) => c.width), freeze: { x: 1, y: top },
    filter: `A${top}:${columnName(columns.length - 1)}${top + Math.max(people.length, 1)}`,
    validations: people.length ? cellValidations(columns, top + 1, top + people.length) : [],
    rows: [
      { height: 30, cells: [{ value: `DATA ${name.toUpperCase()}`, style: { bold: true, size: 14, color: DARK } }, { value: `Diunduh ${stamp}  |  ${people.length} orang`, style: { color: '52606D' } }] },
      { height: 22, cells: [null, { value: 'Merah muda = belum diisi. Kolom abu-abu jangan diubah.', style: { italic: true, size: 10, color: '9A4B00' } }] },
      { height: 22, cells: columns.map((c) => ({ value: c.section.toUpperCase(), style: { bold: true, size: 10, color: 'FFFFFF', fill: c.color } })) },
      { height: 32, cells: columns.map((c) => ({ value: c.header + (c.required ? ' *' : ''), style: { bold: true, color: c.locked ? '4A5564' : c.color, fill: c.locked ? GRAY : c.tint, border: LINE, wrap: true } })) },
      ...people.map((p, r) => ({
        height: 21,
        cells: columns.map((c, i) => {
          const value = cellValue(c, p);
          const fill = !value && needed.includes(c.field) ? 'F9C6C0' : c.locked ? GRAY : r % 2 ? STRIPE : 'FFFFFF';
          return { value, style: { border: LINE, fill, bold: i === 0, ...(c.kind === 'date' ? { format: DATE, align: 'left' } : { format: '@' }) } };
        }),
      })),
    ],
  };
}

const SUMMARY = [['staff', 'Staff'], ['manpower', 'Manpower'], ['total', 'Total'], ['joined', 'Masuk'], ['left', 'Keluar'], ['away', 'Cuti / sakit'], ['incomplete', 'Data belum lengkap']];

function summarySheet(report, period) {
  const head = { bold: true, color: 'FFFFFF', fill: DARK, border: LINE, align: 'center', wrap: true };
  const total = { bold: true, color: DARK, fill: 'E3F3EA', border: LINE };
  return {
    name: 'Ringkasan', gridLines: false, columns: [28, 13, 13, 13, 13, 13, 16, 18],
    rows: [
      { height: 32, cells: [{ value: 'LAPORAN KARYAWAN', style: { bold: true, size: 16, color: DARK } }] },
      { height: 20, cells: [{ value: `PT Prohaba Jaya Mandiri  |  Masuk dan keluar: ${period}`, style: { color: '52606D' } }] },
      { height: 12, cells: [] },
      { height: 34, cells: [{ value: 'Site', style: { ...head, align: 'left' } }, ...SUMMARY.map(([, value]) => ({ value, style: head }))] },
      ...report.sites.map((s, i) => ({ height: 22, cells: [{ value: `${s.code} - ${s.name}`, style: { bold: true, border: LINE } }, ...SUMMARY.map(([f]) => ({ value: s[f], style: { border: LINE, align: 'center', fill: f === 'incomplete' && s[f] ? 'FCEFE0' : i % 2 ? STRIPE : 'FFFFFF' } }))] })),
      { height: 24, cells: [{ value: 'Total', style: total }, ...SUMMARY.map(([f]) => ({ value: report.totals[f], style: { ...total, align: 'center' } }))] },
    ],
  };
}

/** people sudah memuat nilai terbuka (NIK, alamat). kinds: STAFF dan/atau MANPOWER. */
export function buildPersonnelExport({ people, kinds, columns, report, period, stamp }) {
  // Isi saat diunduh, untuk membedakan sel yang diubah di Excel dari data yang berubah di aplikasi.
  const base = {
    name: BASE_SHEET, hidden: true, columns: columns.map((c) => c.width),
    rows: [{ cells: columns.map((c) => ({ value: c.header, style: { bold: true } })) }, ...people.map((p) => ({ cells: columns.map((c) => ({ value: cellValue(c, p), style: { format: c.kind === 'date' ? DATE : '@' } })) }))],
  };
  return writeStyledWorkbook([
    summarySheet(report, period),
    ...kinds.map((k) => dataSheet(DATA_KINDS[k], columns, people.filter((p) => isStaff(p) === (k === 'STAFF')), stamp)),
    choiceSheet(columns), base,
  ]);
}

// ─── Laporan mingguan ───────────────────────────────────────────────────────
export const DUE_DAYS = 30;
const inside = (d, from, to) => d && new Date(d) >= from && new Date(d) <= to;

/**
 * Angka laporan. people = karyawan aktif, left = yang keluar ({ name, position, siteCode, reason, date }).
 * from, to, now = tanggal bisnis (tengah malam UTC).
 */
export function personnelReport({ people, left, sites, from, to, now }) {
  const joined = people.filter((p) => inside(p.startDate, from, to)).sort((a, b) => a.startDate - b.startDate);
  const gone = left.filter((p) => inside(p.date, from, to)).sort((a, b) => a.date - b.date);
  const due = people.flatMap((p) => [['MCU', p.mcuEnd], ['Permit', p.permitEnd]].filter(([, end]) => end)
    .map(([kind, end]) => ({ name: p.name, siteCode: p.siteCode, kind, end, days: Math.round((new Date(end) - now) / 86400000) })))
    .filter((x) => x.days <= DUE_DAYS).sort((a, b) => a.days - b.days);
  const of = (list, code) => list.filter((p) => p.siteCode === code).length;
  const rows = sites.map(({ code, name }) => {
    const here = people.filter((p) => p.siteCode === code);
    const staff = here.filter(isStaff).length;
    return {
      code, name, staff, manpower: here.length - staff, total: here.length, joined: of(joined, code), left: of(gone, code),
      away: here.filter((p) => ['CUTI', 'SAKIT'].includes(p.workStatus)).length, incomplete: here.filter((p) => missingFields(p).length).length,
    };
  }).filter((s) => s.total || s.left);
  const totals = Object.fromEntries(SUMMARY.map(([f]) => [f, rows.reduce((n, s) => n + s[f], 0)]));
  return { sites: rows, totals, joined, left: gone, expired: due.filter((x) => x.days < 0), soon: due.filter((x) => x.days >= 0) };
}

export const periodLabel = (from, to) => `${formatDate(from, from.getUTCFullYear() === to.getUTCFullYear() ? { day: 'numeric', month: 'short' } : undefined)} - ${formatDate(to)}`;
