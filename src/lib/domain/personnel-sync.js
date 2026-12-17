// Sinkron dari Excel hasil export. Yang dianggap perubahan hanya sel yang berbeda dari isi saat file diunduh;
// sel kosong tidak pernah menghapus data.
import { formatDate } from '../dates.js';
import { labelOf } from '../labels.js';
import { IMPORT_COLUMNS, mapImportRow, normalizeImportRow, personName } from './personnel.js';
import { CODE_HEADER } from './personnel-groups.js';

const LABEL = Object.fromEntries(IMPORT_COLUMNS.map(([f, header]) => [f, header]));
const DATES = ['birthDate', 'startDate', 'contractEndDate'];
const NUMBERS = ['nip', 'nrp'];

/** Baris file → isian baku, sehingga "12/03/1990" dan nomor seri tanggal Excel dianggap sama. */
export function canonical(raw, siteCode) {
  const { body, errors } = normalizeImportRow({ ...mapImportRow(raw), siteCode });
  const fields = Object.fromEntries(Object.entries(body).filter(([k]) => !['siteCode', 'workStatus'].includes(k)));
  if (fields.name) fields.name = personName(fields.name);
  return { fields, errors };
}

/** Satu kolom "NIP / NRP": nilainya kembali ke nomor yang tadi ditampilkan, termasuk NRP lama yang bukan 9 angka. */
function sameNumber({ nip, nrp, ...fields }, person) {
  const value = nrp ?? nip;
  if (value === undefined) return fields;
  const shown = String(person.current['NIP / NRP'] ?? '');
  const field = nrp !== undefined || (shown && shown === person.nrp) ? 'nrp' : 'nip';
  return { ...fields, [field]: value };
}

const siteOf = (raw) => String(raw.Site ?? '').split(/\s+[-–]\s+/)[0].trim().toUpperCase();
const statusOf = (raw) => String(raw['Status Kerja'] ?? '').trim().toLowerCase();
const differs = (read, row, origin) => Boolean(read(row)) && read(row) !== read(origin);

/**
 * Bandingkan baris dari file dengan data sekarang. Baris tanpa perubahan maupun pesan tidak dikembalikan.
 * items: [{ sheet, row, base }], base = isi saat diunduh atau null.
 * people: Map kode → { name, siteCode, nip, nrp, current }, current = baris export sekarang.
 */
export function planSync(items, people) {
  const seen = new Map();
  return items.map(({ sheet, row, base }) => {
    const code = String(row[CODE_HEADER] ?? '').trim();
    const at = `${sheet} baris ${row.__row}`;
    const person = people.get(code);
    const out = { code, at, name: person?.name ?? String(row.Nama ?? '-'), site: person?.siteCode || '-', changes: [], errors: [], warnings: [] };
    if (!person) return { ...out, errors: ['Kode Data tidak ditemukan. Kolom itu jangan diubah.'] };
    if (seen.has(code)) return { ...out, errors: [`Orang yang sama sudah ada di ${seen.get(code)}.`] };
    seen.set(code, at);
    const origin = base ?? person.current;
    if (differs(siteOf, row, origin)) out.warnings.push('Site tidak ikut diubah. Pindahkan lewat Penempatan & Mutasi.');
    if (differs(statusOf, row, origin)) out.warnings.push('Status kerja tidak ikut diubah. Ubah lewat profil karyawan.');
    const file = canonical(row, person.siteCode);
    const was = sameNumber(canonical(origin, person.siteCode).fields, person);
    const now = { ...canonical(person.current, person.siteCode).fields, nip: person.nip ?? undefined, nrp: person.nrp ?? undefined };
    file.fields = sameNumber(file.fields, person);
    out.errors.push(...file.errors);
    const cleared = Object.keys(was).filter((f) => file.fields[f] === undefined && !(NUMBERS.includes(f) && NUMBERS.some((n) => file.fields[n])));
    if (cleared.length && !file.errors.length) out.warnings.push(`Dikosongkan di Excel, data lama dipertahankan: ${cleared.map((f) => LABEL[f]).join(', ')}.`);
    for (const [field, to] of Object.entries(file.fields)) {
      if (to === (base ? was : now)[field] || to === now[field]) continue;
      out.changes.push({ field, label: LABEL[field], from: now[field] ?? null, to, conflict: Boolean(base) && now[field] !== was[field] });
    }
    return out;
  }).filter((r) => r.changes.length || r.errors.length || r.warnings.length);
}

/** Nilai untuk ditampilkan. NIK, NPWP, dan rekening cukup 4 angka terakhir. */
export function showValue(field, value) {
  if (!value) return null;
  if (DATES.includes(field)) return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : value;
  if (['nik', 'npwp', 'bankAccount'].includes(field)) return `…${String(value).slice(-4)}`;
  if (field === 'gender') return { L: 'Laki-laki', P: 'Perempuan' }[value] ?? value;
  return ['category', 'maritalStatus', 'employmentType'].includes(field) ? labelOf(value) : value;
}
