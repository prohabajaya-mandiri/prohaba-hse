// Akun login tim HSE. Fungsi murni (aman dipakai client & server).
import { nameKey } from './personnel.js';

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Jabatan bagian HSE, mis. Safety Officer, Safety Man, Admin SHE. */
export const isHsePosition = (position) => /\b(hse|she|k3|safety)\b/i.test(position ?? '');

/**
 * Daftar akun yang ditempel HO: satu baris "nama, email, kata sandi" per orang, boleh bernomor.
 * Nama dicocokkan ke tim HSE; baris tanpa email dilewati, baris bermasalah diberi alasannya.
 */
export function parseAccountList(input, team) {
  const accounts = [];
  const skipped = [];
  for (const line of String(input ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const found = line.match(/[^\s|,;=]+@[^\s|,;=]+\.[^\s|,;=]+/);
    if (!found) {
      if (!/\bemail\b/i.test(line)) skipped.push(line);
      continue;
    }
    const name = line.slice(0, found.index).replace(/^\s*\d+\s*[.)]?\s*/, '').replace(/[\s|,;=]+$/, '');
    const email = found[0].toLowerCase();
    const password = line.slice(found.index + found[0].length).replace(/^[\s|,;=]+/, '');
    const same = nameKey(name) ? team.filter((p) => p.personnelId && nameKey(p.name) === nameKey(name)) : [];
    const person = same.length === 1 ? same[0] : null;
    accounts.push({
      name: person?.name ?? (name || '(tanpa nama)'), email, password, personnelId: person?.personnelId ?? null, site: person?.site?.name ?? null,
      problem: (!person && (same.length ? 'Nama ini ada lebih dari satu di data karyawan.' : 'Nama tidak ada di tim HSE. Samakan dengan data karyawan.'))
        || (person.hasAccount && 'Sudah punya akun login.')
        || (person.site?.isHo && 'Akun HO dibuat lewat Tambah pengguna.')
        || (accounts.some((a) => a.email === email) && 'Email sama dengan baris lain.')
        || (accounts.some((a) => a.personnelId === person.personnelId) && 'Nama sama dengan baris lain.')
        || (password && (/\s/.test(password) || password.length < 10) && 'Kata sandi minimal 10 karakter tanpa spasi.')
        || null,
    });
  }
  return { accounts, skipped };
}
