// Isian data & akun HSE lewat formulir umum, dan ukuran baju. Fungsi murni (aman dipakai client & server).
import { array, choice, date, ensure, nik as parseNik, object, optionalDate, text } from '../validation.js';
import { nameKey, personName } from './personnel.js';
import { ageOn, EDUCATION_LEVELS } from './registration.js';

export const SHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL'];
const FIELDS = [
  'name', 'position', 'siteId', 'nik', 'birthDate', 'ktpAddress', 'emergencyName', 'emergencyPhone',
  'email', 'phoneWa', 'education', 'emergencyRelation', 'consent', 'shirtSize',
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Jabatan bagian HSE, mis. Safety Officer, Safety Man, Admin SHE. */
export const isHsePosition = (position) => /\b(hse|she|k3|safety)\b/i.test(position ?? '');

function phone(value, label) {
  const s = text(value, label, 30);
  ensure(s.replace(/\D/g, '').length >= 9, label + ' tidak valid.');
  return s;
}

/** Validasi isian formulir umum HSE. */
export function parseHseForm(body, today = new Date()) {
  object(body, FIELDS);
  ensure(body.consent === true, 'Persetujuan pemrosesan data wajib dicentang.');
  const name = personName(text(body.name, 'Nama lengkap', 120));
  ensure(nameKey(name).length >= 3, 'Nama lengkap tidak valid.');
  const position = text(body.position, 'Jabatan', 100);
  const siteId = text(body.siteId, 'Site', 40);
  const email = text(body.email, 'Email', 254).toLowerCase();
  ensure(EMAIL.test(email), 'Email tidak valid.');
  const data = {
    phoneWa: phone(body.phoneWa, 'No WhatsApp'),
    education: choice(body.education, EDUCATION_LEVELS, 'Pendidikan'),
    shirtSize: choice(body.shirtSize, SHIRT_SIZES, 'Ukuran baju'),
  };
  data.nik = parseNik(body.nik);
  data.birthDate = date(body.birthDate, 'Tanggal lahir').toISOString().slice(0, 10);
  const age = ageOn(data.birthDate, today);
  ensure(age !== null && age >= 15 && age <= 75, 'Tanggal lahir tidak valid.');
  data.ktpAddress = text(body.ktpAddress, 'Alamat KTP', 500);
  data.emergencyName = text(body.emergencyName, 'Nama kontak darurat', 120);
  data.emergencyPhone = phone(body.emergencyPhone, 'No HP kontak darurat');
  data.emergencyRelation = text(body.emergencyRelation, 'Hubungan kontak darurat', 60, true);
  return { name, position, siteId, email, data };
}

/** Karyawan yang cocok dengan isian: nama sama, utamakan di site yang dipilih. Ragu = null, HO memilih sendiri. */
export function matchPerson(request, people) {
  const same = people.filter((p) => nameKey(p.name) === nameKey(request.name));
  const here = same.filter((p) => p.currentSiteId === request.siteId);
  return (here.length ? here : same).length === 1 ? (here[0] ?? same[0]) : null;
}

/** Jumlah baju per ukuran untuk pemesanan. Ukuran di luar daftar tetap dihitung. */
export function shirtTotals(rows) {
  const sizes = rows.map((r) => r.shirtSize).filter(Boolean);
  return [...new Set([...SHIRT_SIZES, ...sizes])].map((size) => [size, sizes.filter((s) => s === size).length]).filter(([, n]) => n);
}
