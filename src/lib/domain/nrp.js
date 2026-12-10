// NRP (Nomor Registrasi Personel) hanya dipakai site Tabang.
// Pola: 1 (staff) atau 2 (selain staff) + tanggal datang DDMMYY + nomor urut harian mulai 00, mis. 210122600.
export const NRP_SITES = ['TBG'];
export const usesNrp = (siteCode) => NRP_SITES.includes(siteCode);

export function nrpPrefix(category, arrival) {
  const [y, m, d] = new Date(arrival).toISOString().slice(0, 10).split('-');
  return (category === 'STAFF' ? '1' : '2') + d + m + y.slice(2);
}
