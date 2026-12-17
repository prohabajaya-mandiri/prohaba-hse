// Pilihan pada jendela Export dan pembacaan file sinkron. Terpisah dari penyusun Excel karena dipakai di browser.
export const DATA_KINDS = { STAFF: 'Staff', MANPOWER: 'Manpower' };
export const COLUMN_GROUPS = {
  wajib: 'Data wajib', pekerjaan: 'Pekerjaan', pribadi: 'Data pribadi', mcu: 'MCU & permit',
  darurat: 'Kontak darurat', pajak: 'Pajak & BPJS', rekening: 'Rekening', seragam: 'Seragam & APD',
};
export const DEFAULT_GROUPS = ['wajib', 'pekerjaan', 'pribadi', 'mcu'];

export const CODE_HEADER = 'Kode Data';
export const BASE_SHEET = 'Asal';

const same = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => k === '__row' || String(a[k] ?? '').trim() === String(b[k] ?? '').trim());

/**
 * Baris dari file yang perlu diperiksa server. sheets: [{ name, rows }]. Baris yang masih sama dengan sheet Asal
 * (isi saat diunduh) cukup dihitung, tidak dikirim.
 */
export function syncRows(sheets) {
  const usable = sheets.filter((s) => s.rows.some((r) => String(r[CODE_HEADER] ?? '').trim()));
  const base = new Map(usable.filter((s) => s.name === BASE_SHEET).flatMap((s) => s.rows).map((r) => [String(r[CODE_HEADER]).trim(), r]));
  const out = { items: [], same: 0, unknown: [], hasBase: base.size > 0 };
  for (const { name, rows } of usable.filter((s) => s.name !== BASE_SHEET)) {
    for (const row of rows) {
      const code = String(row[CODE_HEADER] ?? '').trim();
      if (!code) { out.unknown.push(`${name} baris ${row.__row}`); continue; }
      const origin = base.get(code) ?? null;
      if (origin && same(row, origin)) out.same++;
      else out.items.push({ sheet: name, row, base: origin });
    }
  }
  return out;
}
