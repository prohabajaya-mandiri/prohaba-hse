import { CATEGORY_LABELS, nameKey, normalizeDate, personName } from './personnel.js';

// Pantauan permit site Tabang: kolom dan pilihan mengikuti spreadsheet STAFF / MANPOWER / CALON.
export const MONITOR_GROUPS = { STAFF: 'Staff', MANPOWER: 'Manpower', CALON: 'Calon' };
export const CONDITIONS = ['Normal', 'FIT', 'FIT WITH NOTE', 'FOLLOW UP', 'UNFIT'];
export const PERMIT_STATES = ['PERMIT AKTIF', 'PERPANJANGAN', 'NEW HIRE'];
export const SUBMISSIONS = ['FOLLOW UP', 'WAITING PERMIT', 'PERMIT RILIS'];
export const MCU_STATES = ['FIT', 'FIT WITH NOTE', 'FOLLOW UP', 'UNFIT'];
export const LOCATIONS = ['ONSITE', 'OFFSITE'];

// [field, header, jenis, pilihan]. Urutan = urutan kolom di spreadsheet.
const link = ['inductionUrl', 'LINK BERKAS INDUKSI', 'url'];
const HEAD = [['nrp', 'NRP', 'person']];
const TAIL = [['progressNote', 'CATATAN PROGRESS', 'note'], ['checkNote', 'CATATAN (CEK MANUAL)', 'note']];
const WORKER_COLUMNS = [
  ...HEAD,
  ['formRow', 'NOMOR BARIS FORM', 'text'],
  link,
  ['inductionDate', 'TANGGAL INDUKSI', 'date'],
  ['name', 'NAMA', 'person'],
  ['crew', 'MANDOR / JENIS HARIAN', 'text'],
  ['position', 'JABATAN', 'person'],
  ['kelompok', 'KELOMPOK', 'person'],
  ['condition', 'KONDISI', 'choice', CONDITIONS],
  ['permitState', 'STATUS PERMIT', 'choice', PERMIT_STATES],
  ['far92', 'BERKAS FAR 92', 'bool'],
  ['sks', 'RILIS SKS', 'bool'],
  ['induction', 'INDUKSI', 'bool'],
  ['waiting', 'WAITING PERMIT', 'bool'],
  ['released', 'PERMIT RILIS', 'bool'],
  ['permitEnd', 'PERMIT BERLAKU S/D', 'date'],
  ['daysLeft', 'SISA HARI', 'computed'],
  ['submission', 'STATUS PENGAJUAN PERMIT', 'choice', SUBMISSIONS],
  ...TAIL,
];
export const MONITOR_COLUMNS = {
  STAFF: WORKER_COLUMNS,
  MANPOWER: WORKER_COLUMNS,
  CALON: [
    ...HEAD,
    ['name', 'NAMA', 'person'],
    ['crew', 'MANDOR / JENIS HARIAN', 'text'],
    ['position', 'JABATAN', 'person'],
    ['location', 'POSISI', 'choice', LOCATIONS],
    ['mcuDone', 'MCU', 'bool'],
    ['mcuSubmitted', 'SUBMIT HASIL MCU', 'bool'],
    ['mcuState', 'STATUS', 'choice', MCU_STATES],
    ['followUp', 'FOLLOW UP', 'bool'],
    ['fuSubmitted', 'SUBMIT HASIL FU PARAMEDIC', 'bool'],
    ['far92', 'BERKAS FAR 92', 'bool'],
    ['remark', 'KETERANGAN', 'text'],
    ...TAIL,
  ],
};
export const editableColumns = (group) => MONITOR_COLUMNS[group].filter(([, , type]) => !['person', 'computed'].includes(type));

/** KELOMPOK diturunkan dari kategori: C1 = Harian Kantor, C2 = Harian Mandor, BAJA/ALUMUNIUM = Borongan. */
export function kelompokOf({ category, boronganType }) {
  if (category === 'BORONGAN') return (boronganType ?? CATEGORY_LABELS.BORONGAN).toUpperCase();
  return { STAFF: 'Staff', HARIAN_KANTOR: 'C1', MANPOWER: 'C2' }[category] ?? category;
}

const upper = (v) => String(v ?? '').trim().toUpperCase();
function categoryOf(group, kelompok, crew) {
  if (group === 'STAFF' || upper(crew) === 'STAFF') return { category: 'STAFF', boronganType: null };
  const key = group === 'CALON' ? upper(crew) : upper(kelompok);
  if (key === 'BAJA') return { category: 'BORONGAN', boronganType: 'Baja' };
  if (['ALUMUNIUM', 'ALUMINIUM'].includes(key)) return { category: 'BORONGAN', boronganType: 'Alumunium' };
  if (key === 'C1' || (group === 'CALON' && key.startsWith('HARIAN'))) return { category: 'HARIAN_KANTOR', boronganType: null };
  // Calon lain ditulis dengan nama mandornya, jadi termasuk Harian Mandor.
  if (key === 'C2' || (group === 'CALON' && key)) return { category: 'MANPOWER', boronganType: null };
  return null;
}

/**
 * Perubahan centang tahapan ikut memperbarui status, kecuali status itu diisi langsung.
 * Mengembalikan patch lengkap untuk disimpan.
 */
export function withAutoStatus(before, patch) {
  const out = { ...patch };
  const changed = (k) => k in patch && patch[k] !== before[k];
  if (!changed('waiting') && !changed('released')) return out;
  const now = { ...before, ...patch };
  if (!('submission' in patch)) out.submission = now.released ? 'PERMIT RILIS' : now.waiting ? 'WAITING PERMIT' : before.submission === 'FOLLOW UP' ? 'FOLLOW UP' : null;
  if (!('permitState' in patch) && changed('released')) {
    if (now.released) out.permitState = 'PERMIT AKTIF';
    else if (before.permitState === 'PERMIT AKTIF') out.permitState = 'PERPANJANGAN';
  }
  return out;
}

const DRIVE = /^https:\/\/(drive|docs)\.google\.com\//;
export const validFileUrl = (v) => DRIVE.test(v) && v.length <= 500;

/** Satu baris spreadsheet → { person, monitor, errors }. `values` berisi header → nilai sel, `url` = tautan sel berkas. */
export function parseMonitorRow({ group, values = {}, url }) {
  const errors = [];
  const cell = new Map(Object.entries(values).map(([k, v]) => [upper(k).replace(/\s+/g, ' '), v]));
  const raw = (header) => {
    const v = cell.get(header);
    return v === undefined || v === null ? '' : typeof v === 'string' ? v.trim() : v;
  };
  const monitor = { group };
  for (const [field, header, type, options] of editableColumns(group)) {
    const v = raw(header);
    if (type === 'bool') monitor[field] = v === true || upper(v) === 'TRUE';
    else if (type === 'url') monitor[field] = url && validFileUrl(url) ? url : null;
    else if (v === '') monitor[field] = null;
    else if (type === 'date') {
      const d = normalizeDate(v);
      const t = new Date(d + 'T00:00:00Z');
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(t.getTime()) && t.toISOString().slice(0, 10) === d) monitor[field] = t;
      else { monitor[field] = null; errors.push(`${header} "${v}" bukan tanggal.`); }
    } else if (type === 'choice') {
      monitor[field] = options.find((o) => upper(o) === upper(v)) ?? null;
      if (!monitor[field]) errors.push(`${header} "${v}" tidak dikenal.`);
    } else {
      const max = type === 'note' ? 1000 : 120;
      monitor[field] = String(v).slice(0, max);
      if (String(v).length > max) errors.push(`${header} maksimal ${max} karakter.`);
    }
  }
  const nrp = String(raw('NRP'));
  const name = String(raw('NAMA'));
  if (!/^\d{6,12}$/.test(nrp)) errors.push('NRP harus 6–12 digit angka.');
  if (!name || name.length > 150) errors.push('NAMA wajib diisi.');
  const category = categoryOf(group, raw('KELOMPOK'), raw('MANDOR / JENIS HARIAN'));
  if (!category) errors.push(`KELOMPOK "${raw('KELOMPOK')}" tidak dikenal.`);
  const position = String(raw('JABATAN')).slice(0, 100) || null;
  return { person: { nrp, name: personName(name.replace(/\s*\(.*?\)/g, '')), position, ...category }, monitor, errors };
}

/** Tanggal datang dari NRP 9 digit (1/2 + DDMMYY + urut); NRP lama 8 digit tidak memuat tanggal. */
export function arrivalFromNrp(nrp) {
  const m = /^[12](\d{2})(\d{2})(\d{2})\d{2}$/.exec(nrp);
  if (!m) return null;
  const d = new Date(`20${m[3]}-${m[2]}-${m[1]}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.getUTCDate() === Number(m[1]) ? d : null;
}

// ─── Kemiripan nama ─────────────────────────────────────────────────────────
const SAME = { muhammad: 'm', mohammad: 'm', mochammad: 'm', mochamad: 'm', muhamad: 'm', mohamad: 'm', moch: 'm', moh: 'm', muh: 'm', akhmad: 'ahmad', achmad: 'ahmad' };
const words = (s) => String(s).toLowerCase().replace(/['’`]/g, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z]+/g, ' ').trim().split(' ').map((w) => SAME[w] ?? w);
function similar(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}

/** 0–1. Memahami singkatan Muhammad/M. dan inisial; dipakai sebagai saran, bukan keputusan. */
export function nameScore(x, y) {
  if (nameKey(x) === nameKey(y)) return 1;
  const a = words(x), b = words(y);
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  const word = (p, q) => (Math.min(p.length, q.length) === 1 && p[0] === q[0] ? 0.6 : similar(p, q));
  let total = 0, weight = 0;
  for (const p of s) {
    weight += p.length;
    total += p.length * Math.max(...l.map((q) => word(p, q)));
  }
  const byWord = (total / weight) * (0.8 + (0.2 * s.length) / l.length) - (s.join('').length < 6 ? 0.1 : 0);
  return Math.max(similar(a.join(''), b.join('')), Math.min(byWord, 0.97));
}
export const SCORE_AUTO = 0.9; // dipasangkan otomatis, tetap terlihat di pratinjau
export const SCORE_ASK = 0.7; // pengguna wajib memilih

/** Tautan rujukan untuk cek manual (dashboard AMM, pantauan induksi). Hanya alamat Google yang diterima. */
export const MONITOR_LINKS = [
  ['sks', 'Monitoring SKS AMM'],
  ['permit', 'Monitoring Permit AMM'],
  ['induction', 'Pantauan Induksi'],
  ['engineering', 'Monitoring Admin Engineering'],
];
const GOOGLE = /^https:\/\/(script|docs|drive|sites)\.google\.com\/[^\s<>"']*$/;
export const validLinkUrl = (v) => typeof v === 'string' && v.length <= 500 && GOOGLE.test(v);
