import { menuVisible } from './access.js';

// Sub-menu modul yang tampil di sidebar. Setiap sub-menu adalah tampilan pada
// halaman modulnya, dipilih lewat ?tab= sehingga bisa dibuka langsung dan
// tetap terpilih saat halaman dimuat ulang. Aman dipakai di client.

// Item sub-menu: [kunci, label, peran?]; peran (opsional) membatasi sub-menu yang tampil di sidebar.
// `root`: modulnya sendiri adalah halaman (menampilkan semuanya), sub-menu mempersempitnya.
export const MODULE_TABS = {
  '/personnel': {
    param: 'tab',
    root: true,
    nested: ['staff', 'manpower'], // bagian dari halamannya sendiri, tampil menjorok di bawahnya
    items: [
      ['staff', 'Staff'],
      ['manpower', 'Manpower'],
      ['arsip', 'Arsip Karyawan'],
    ],
  },
  '/csms': {
    param: 'tab',
    items: [
      ['summary', 'Ringkasan CSMS'],
      ['checklist', 'Checklist & Bukti'],
      ['documents', 'Dokumen Induk HO'],
      ['verify', 'Verifikasi & Tindak Lanjut'],
      ['assessment', 'Assessment Internal', ['HO_HSE', 'HSE_SITE', 'PJO', 'PM', 'DIREKSI']],
      ['setup', 'Template & Penerapan', ['HO_HSE']],
    ],
  },
  '/roster': {
    param: 'tab',
    items: [
      ['board', 'Papan roster'],
      ['leaves', 'Cuti, izin & sakit'],
      ['policies', 'Pola roster'],
    ],
  },
  '/training': {
    param: 'tab',
    items: [
      ['certificates', 'Sertifikat personel'],
      ['sessions', 'Jadwal & hasil training'],
      ['gaps', 'Kebutuhan kompetensi'],
      ['master', 'Master kompetensi'],
    ],
  },
  '/performance': {
    param: 'tab',
    items: [
      ['recap', 'Rekap & tren'],
      ['input', 'Input harian'],
      ['activities', 'Aktivitas HSE'],
      ['indicators', 'Indikator & target'],
    ],
  },
  '/fit-to-work': {
    param: 'tab',
    items: [
      ['screening', 'Skrining Fit to Work'],
      ['sessions', 'Berkas P5M / Safety Talk'],
      ['alcohol', 'Tes alkohol'],
    ],
  },
  '/users': {
    param: 'tab',
    root: true,
    nested: ['isian', 'baju'],
    items: [
      ['isian', 'Data & Akun HSE'],
      ['baju', 'Ukuran Baju'],
    ],
  },
  '/inspections': {
    param: 'tab',
    items: [
      ['list', 'Riwayat inspeksi'],
      ['units', 'Status unit (P2H)'],
      ['templates', 'Template inspeksi', ['HO_HSE']],
    ],
  },
};

export function tabsFor(path, role) {
  const items = MODULE_TABS[path]?.items ?? [];
  return role ? items.filter(([, , roles]) => !roles || roles.includes(role)) : items;
}

/** Kunci sub-menu yang valid dari nilai query; jatuh ke sub-menu pertama. */
export function currentTab(path, value, role) {
  const items = tabsFor(path, role);
  return items.some(([key]) => key === value) ? value : MODULE_TABS[path]?.root ? null : items[0]?.[0];
}

export function tabLabel(path, key) {
  return tabsFor(path).find(([k]) => k === key)?.[1] ?? '';
}

/**
 * Tautan satu menu sidebar sesuai hak akses: tiap halaman, atau sub-menunya bila ada.
 */
export function navLinks(group, user) {
  return group.items.filter((item) => menuVisible(user, item.href)).flatMap((item) => {
    const config = MODULE_TABS[item.href];
    const tabs = tabsFor(item.href, user.role);
    const page = { href: item.href, path: item.href, tab: null, label: item.label };
    const subs = tabs.map(([key, label]) => ({ href: `${item.href}?${config.param}=${key}`, path: item.href, tab: key, label, nested: Boolean(config.nested?.includes(key)) }));
    return subs.length && !config.root ? subs : [page, ...subs];
  });
}
