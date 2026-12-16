import { iso } from '../dates.js';

// Alur karyawan site Tabang (docs/blueprint-master-data-karyawan.md). Fungsi murni agar dapat diuji dan dipakai di client.
export const VIEWS = { SEMUA: 'Semua karyawan', STAFF: 'Staff', MANPOWER: 'Manpower', CALON: 'Calon', ARSIP: 'Arsip Karyawan' };
export const EMPLOYEE_STATUSES = {
  AKTIF_BEKERJA: 'Aktif Bekerja', MENUNGGU_PERMIT: 'Menunggu Permit', PERMIT_HABIS: 'Permit Habis', UNFIT: 'UNFIT', TANPA_DATA: 'Belum ada data permit',
};
export const CANDIDATE_STEPS = { MCU: 'Isi hasil MCU', FOLLOW_UP: 'Selesaikan Follow Up', FAR92: 'Lengkapi FAR 92', SIAP: 'Siap migrasi', UNFIT: 'UNFIT' };
export const HEALTH_LABELS = { FIT: 'FIT', FOLLOW_UP: 'Follow Up', UNFIT: 'UNFIT', PROSES: 'Proses MCU', BELUM_MCU: 'Belum MCU', NORMAL: 'Normal', MCU_ULANG: 'MCU ulang' };
export const ARCHIVE_REASONS = { UNFIT: 'UNFIT', RESIGN: 'Resign', PHK: 'PHK', OUT: 'Out', UNFIT_OUT: 'UNFIT & Out', NONAKTIF: 'Non Aktif' };
/** [centang, tanggal, label] */
export const STAGES = [['far92', 'far92Date', 'FAR 92'], ['sks', 'sksDate', 'Rilis SKS'], ['induction', 'inductionDate', 'Induksi'], ['released', 'releasedDate', 'Permit rilis']];

const HEALTH = { FIT: 'FIT', 'FIT WITH NOTE': 'FIT', 'FOLLOW UP': 'FOLLOW_UP', UNFIT: 'UNFIT' };
/** Hasil MCU disalin ke kolom pantauan ini setiap kali diisi, jadi isian terakhir (aplikasi atau spreadsheet) yang berlaku. */
export const healthField = (group) => (group === 'CALON' ? 'mcuState' : 'condition');
export const healthValue = { FIT: 'FIT', FOLLOW_UP: 'FOLLOW UP', UNFIT: 'UNFIT' };

export function healthOf(m, latest) {
  const own = HEALTH[m?.[healthField(m?.group)]];
  if (own) return own;
  if (latest?.result === 'PENDING') return 'PROSES';
  if (m?.renewalAt) return 'MCU_ULANG';
  if (latest) return latest.result;
  return m?.condition === 'Normal' ? 'NORMAL' : 'BELUM_MCU';
}

/** Masa berlaku dari tahapan yang sudah berupa permit: bukan calon, dan karyawan baru hanya setelah Permit rilis dicentang. */
export const monitorPermitEnd = (m) => (m?.permitEnd && m.group !== 'CALON' && (m.released || m.permitState !== 'NEW HIRE') ? m.permitEnd : null);
export const laterDate = (a, b) => (!a ? b ?? null : !b || iso(a) >= iso(b) ? a : b);

/** `permitEnd`: masa berlaku terakhir dari menu Permit to Work, bila ada. */
export function employeeStatus(m, { health, permitEnd = null, today }) {
  const dates = [m?.permitEnd, permitEnd].filter(Boolean).map(iso).sort();
  const end = dates.at(-1) ?? null;
  const now = iso(today);
  let status;
  // Tanggal dari spreadsheet berlaku untuk permit yang pernah rilis; karyawan baru menunggu sampai Permit rilis dicentang.
  const issued = Boolean(permitEnd) || m?.released || m?.permitState !== 'NEW HIRE';
  if (health === 'UNFIT') status = 'UNFIT';
  else if (end && end >= now && issued) status = 'AKTIF_BEKERJA';
  else if (m?.released) status = end ? 'PERMIT_HABIS' : 'AKTIF_BEKERJA';
  else if (m?.renewalAt || m?.permitState === 'NEW HIRE' || m?.far92 || m?.sks || m?.induction || m?.waiting) status = 'MENUNGGU_PERMIT';
  else if (end || m?.permitState === 'PERPANJANGAN') status = 'PERMIT_HABIS';
  else status = 'TANPA_DATA';
  return { status, end: end ? new Date(end + 'T00:00:00Z') : null, dateMissing: status === 'AKTIF_BEKERJA' && !end };
}

/** Tahapan sedang berjalan: memulai perpanjangan lagi akan menghapus centang yang sudah ada. */
export const inProgress = (m) => Boolean(m?.renewalAt || (!m?.released && (m?.far92 || m?.sks || m?.induction)));

export function candidateStep(m, health) {
  if (health === 'UNFIT') return 'UNFIT';
  if (health === 'FOLLOW_UP') return 'FOLLOW_UP';
  if (health !== 'FIT') return 'MCU';
  return m.far92 ? 'SIAP' : 'FAR92';
}

/** Tambahkan siklus permit lama ke riwayat; satu tanggal berakhir hanya dicatat sekali. */
export function withHistory(m) {
  const list = Array.isArray(m.history) ? m.history : [];
  const end = iso(m.permitEnd);
  if (!end || list.some((h) => h.end === end)) return list;
  return [...list, { end, ...Object.fromEntries(STAGES.map(([, d]) => [d, iso(m[d])])) }];
}


// Pilihan mandor dibandingkan tanpa membedakan huruf besar dan spasi ganda.
const crewKey = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
export const findCrew = (list, name) => list.find((n) => crewKey(n) === crewKey(name)) ?? null;
export const uniqueCrews = (names) => names.filter((n, i) => crewKey(n) && names.findIndex((x) => crewKey(x) === crewKey(n)) === i).sort((a, b) => crewKey(a).localeCompare(crewKey(b)));

/** Yang masih kurang sebelum calon dapat dimigrasi; kosong = siap. */
export const migrationGaps = (m, health) => [...(m?.far92 ? [] : ['FAR 92 belum lengkap']), ...(health === 'FIT' ? [] : [`hasil MCU masih ${HEALTH_LABELS[health]}, harus FIT`])];

/** Keputusan di Excel pencocokan → tindakan. null = tidak dikenal. */
export function parseDecision(v) {
  const key = String(v ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  if (['TETAP', 'AKTIF', 'ACTIVE'].includes(key)) return 'TETAP';
  if (key === 'CUTI') return 'CUTI';
  if (['UNFITOUT', 'UNFITDANOUT', 'OUTUNFIT'].includes(key)) return 'UNFIT_OUT';
  return Object.hasOwn(ARCHIVE_REASONS, key) ? key : null;
}

/** Alasan arsip yang tampil: status kerja resign/PHK dari menu lain tetap terbaca benar. */
export const archiveReasonOf = (p) => (['RESIGN', 'PHK'].includes(p.workStatus) ? p.workStatus : p.permitMonitor?.archiveReason ?? 'NONAKTIF');
export const archiveWorkStatus = (reason) => (['RESIGN', 'PHK'].includes(reason) ? reason : 'NONAKTIF');
