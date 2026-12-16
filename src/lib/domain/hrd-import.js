import { INACTIVE_STATUSES, nameKey, personName } from './personnel.js';
import { nameScore, SCORE_ASK, SCORE_AUTO } from './permit-monitor.js';

// Import "DATA KARYAWAN" dari HRD: satu sheet per site, isinya khusus staff. Fungsi murni agar dapat diuji dan dipakai di client.
const SHEETS = {
  OFFICE: ['HO'], ANGSANA: ['ANG'], BUKITASAM: ['BA'], LAHAT: ['LHT'], ACEH: ['ACH'], TABANG: ['TBG'], PURUKCAHU: ['PRC'],
  ADIKARYA: ['KTG', 'KTM'], KATINGAN: ['KTG'], KOTIM: ['KTM'], VALE: ['SRW'], SOROWAKO: ['SRW'],
};
const upper = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z]/g, '');
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Kode site yang dicakup satu sheet; kosong bila sheet tidak dikenal. `siteCodes` = kode site di aplikasi. */
export function sheetSites(sheet, siteCodes) {
  const key = upper(sheet);
  return (Object.hasOwn(SHEETS, key) ? SHEETS[key] : [key]).filter((c) => siteCodes.includes(c));
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des'];
/** "Cuti tgl on site (14Desember 2026)" → 2026-12-14; null bila tidak memuat tanggal yang sah. */
export function returnDate(note) {
  const m = /(\d{1,2})\s*([a-z]{3})[a-z]*\.?\s*(20\d{2})/i.exec(String(note ?? ''));
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  if (month < 0) return null;
  const d = new Date(Date.UTC(Number(m[3]), month, Number(m[1])));
  return d.getUTCDate() === Number(m[1]) ? d.toISOString().slice(0, 10) : null;
}

/** Status kerja dari kolom KETERANGAN; null = tidak dikenali. Cuti diperiksa lebih dulu karena sering memuat "on site tgl …". */
export function statusFromNote(note) {
  const s = String(note ?? '').toLowerCase();
  if (/\bcuti\b/.test(s)) return 'CUTI';
  if (/rumah/.test(s)) return 'DIRUMAHKAN';
  if (/\bsakit\b/.test(s)) return 'SAKIT';
  if (/\bphk\b/.test(s)) return 'PHK';
  if (/resign|mengundurkan/.test(s)) return 'RESIGN';
  if (/non\s*-?aktif/.test(s)) return 'NONAKTIF';
  if (/on\s*-?site|\baktif\b/.test(s)) return 'ACTIVE';
  return null;
}

/** Baris karyawan dari isi satu sheet (array dua dimensi). null bila judul kolom NAMA & JABATAN tidak ada. `offset` = baris pertama sheet. */
export function sheetRows(sheet, grid, offset = 0) {
  const head = (r) => r.map((v) => clean(v).toUpperCase());
  const top = grid.findIndex((r) => head(r).includes('NAMA') && head(r).includes('JABATAN'));
  if (top < 0) return null;
  const at = (k) => head(grid[top]).indexOf(k);
  const get = (r, k) => (at(k) < 0 ? '' : clean(r[at(k)]));
  return grid.slice(top + 1)
    .map((r, i) => ({ sheet, row: offset + top + 2 + i, name: get(r, 'NAMA'), position: get(r, 'JABATAN'), note: get(r, 'KETERANGAN') }))
    .filter((r) => r.name);
}

export const rowKey = (r) => `${r.sheet}|${nameKey(r.name)}`;

/**
 * Cocokkan baris HRD dengan data aplikasi. `people`: {id,name,category,position,workStatus,isFormer,siteCode,candidate}.
 * `choices` {kunci baris: id | 'new' | 'skip'}, `targets` {kunci baris: kode site}, `aliases` {nameKey: id} dari import sebelumnya.
 * kind: ERROR | ASK (pasangan atau site perlu dipilih) | RESTORE (dari Arsip) | CHANGE | NEW | SAME | SKIP.
 */
export function planHrd({ rows, people, siteCodes, choices = {}, targets = {}, aliases = {}, todayIso }) {
  const staff = people.filter((p) => p.category === 'STAFF');
  const taken = new Set();
  const seen = new Map();
  for (const r of rows) seen.set(nameKey(r.name), (seen.get(nameKey(r.name)) ?? 0) + 1);
  const items = rows.map((r) => {
    const sites = sheetSites(r.sheet, siteCodes);
    const it = { ...r, key: rowKey(r), name: personName(r.name), sites, status: statusFromNote(r.note), errors: [], warnings: [], candidates: [], match: null, similar: false, changes: [] };
    if (!sites.length) it.errors.push(`Sheet ${r.sheet} tidak cocok dengan site mana pun.`);
    if (!r.position) it.errors.push('Jabatan kosong.');
    if (!nameKey(r.name)) it.errors.push('Nama tidak valid.');
    else if (seen.get(nameKey(r.name)) > 1) it.errors.push('Nama ini tercantum lebih dari sekali di file.');
    return it;
  });
  const open = () => items.filter((it) => !it.errors.length && !it.match && !it.skip && !it.fresh);
  const take = (it, p, similar = false) => { it.match = p; it.similar = similar; taken.add(p.id); };
  const free = (test) => staff.filter((p) => !taken.has(p.id) && test(p));
  const same = (it) => (p) => nameKey(p.name) === nameKey(it.name);
  const here = (it) => (p) => !p.isFormer && it.sites.includes(p.siteCode);

  // Nama satu kata ("Umar") mirip dengan banyak orang, jadi selalu ditanyakan.
  const full = (name) => name.includes(' ');

  for (const it of open()) {
    const chosen = choices[it.key];
    if (chosen === 'skip') it.skip = true;
    else if (chosen === 'new') it.fresh = true;
    else if (chosen) {
      const p = free((x) => x.id === chosen)[0];
      if (p) take(it, p, !same(it)(p)); else it.errors.push('Pasangan yang dipilih tidak tersedia atau sudah dipakai baris lain.');
    }
  }
  for (const it of open()) {
    const p = free((x) => x.id === aliases[nameKey(it.name)])[0];
    if (p) take(it, p, !same(it)(p));
  }
  // Nama persis: yang aktif didahulukan, lalu yang berada di site yang sama, terakhir Arsip.
  for (const it of open()) {
    const exact = free(same(it));
    const active = exact.filter((p) => !p.isFormer);
    const near = active.filter(here(it));
    const pick = near.length === 1 ? near : active.length ? active : exact;
    if (pick.length === 1) take(it, pick[0]);
    else if (pick.length) { it.ask = true; it.candidates = pick; }
  }
  for (const it of open().filter((x) => !x.ask)) {
    const other = people.find((p) => p.category !== 'STAFF' && !p.isFormer && same(it)(p));
    if (other) it.errors.push(`Tercatat di aplikasi bukan sebagai Staff (site ${other.siteCode ?? '-'}). Ubah kategorinya di profil, lalu import ulang.`);
  }
  for (const it of open().filter((x) => !x.ask)) {
    const scored = free(() => true).map((p) => ({ p, score: nameScore(it.name, p.name) })).filter((x) => x.score >= SCORE_ASK).sort((a, b) => b.score - a.score);
    const sure = scored.filter((x) => x.score >= SCORE_AUTO);
    if (sure.length === 1 && here(it)(sure[0].p) && full(it.name) && full(sure[0].p.name)) take(it, sure[0].p, true);
    else if (scored.length) { it.ask = true; it.candidates = scored.slice(0, 5).map((x) => x.p); }
  }

  // Nama yang tampak baru, padahal ada staff di site itu yang tidak tercantum: bisa jadi orang yang sama dengan ejaan jauh berbeda.
  for (const it of open().filter((x) => !x.ask)) {
    const near = free((p) => here(it)(p) && !p.candidate);
    if (near.length) { it.ask = true; it.candidates = near; }
  }

  for (const it of items) {
    const p = it.match;
    if (it.errors.length) { it.kind = 'ERROR'; continue; }
    if (it.skip) { it.kind = 'SKIP'; continue; }
    if (it.ask && !p && !it.fresh) { it.kind = 'ASK'; continue; }
    const stays = p && it.sites.includes(p.siteCode);
    const left = INACTIVE_STATUSES.includes(it.status);
    if (!it.status) it.warnings.push(`Keterangan "${it.note || 'kosong'}" tidak dikenali, status ${p ? 'tidak diubah' : 'diisi Aktif'}.`);
    const back = it.status === 'CUTI' ? returnDate(it.note) : null;
    if (back && back <= todayIso) it.warnings.push(`Tanggal kembali ${back.split('-').reverse().join('-')} sudah lewat, tetapi di file masih cuti.`);
    if (left && (!p || p.isFormer)) { it.kind = 'SAME'; continue; } // sudah keluar dan memang tidak ada di daftar aktif
    const target = stays ? p.siteCode : it.sites.length === 1 ? it.sites[0] : it.sites.includes(targets[it.key]) ? targets[it.key] : null;
    it.site = target;
    if (!target) { it.kind = 'ASK'; it.needSite = true; continue; }
    if (!p) { it.kind = 'NEW'; it.status = it.status ?? 'ACTIVE'; continue; }
    if (p.siteCode !== target) it.changes.push(['site', p.siteCode, target]);
    if (clean(p.position).toLowerCase() !== it.position.toLowerCase()) it.changes.push(['position', p.position, it.position]);
    // Calon mengikuti alur permit; mutasi yang belum berlaku tidak dibatalkan oleh "On Site".
    const keep = !p.isFormer && (p.candidate || (p.workStatus === 'MUTASI' && it.status === 'ACTIVE'));
    const status = p.isFormer ? it.status ?? 'ACTIVE' : it.status;
    if (status && !keep && status !== p.workStatus) it.changes.push(['status', p.workStatus, status]);
    it.kind = p.isFormer ? 'RESTORE' : it.changes.length ? 'CHANGE' : 'SAME';
  }
  // Hanya site yang sheet-nya ada di file: site lain tidak boleh dianggap "tidak tercantum".
  const covered = new Set(items.flatMap((it) => it.sites));
  const missing = staff.filter((p) => !p.isFormer && !p.candidate && !taken.has(p.id) && covered.has(p.siteCode));
  return { items, missing, covered: [...covered] };
}
