# Blueprint Master Data Karyawan

Status: **final, menunggu persetujuan sebelum dikerjakan.** 10 Desember 2026.
Cakupan: site **Tabang** dulu. Site lain tetap memakai tampilan lama.

Tanda (usulan) = aturan yang ditambahkan saat penyusunan dan belum dibahas satu per satu.

## 1. Susunan menu

| Menu | Isi |
|---|---|
| Master Data Karyawan | Semua karyawan Tabang, tanpa calon dan tanpa arsip |
| ├ Staff | Karyawan staff |
| ├ Manpower | Tab Harian Kantor, Harian Mandor, Borongan (Baja dan Alumunium) |
| ├ Calon | Calon staff dan manpower, tombol **Tambah calon** dan **Migrasi** |
| └ Arsip Karyawan | UNFIT, resign, PHK, dan non aktif beserta alasannya; bisa dikembalikan |

## 2. Alur

| Tempat | Tahapan |
|---|---|
| Calon | Tambah calon → MCU → hasil MCU → FAR 92 → Migrasi |
| Staff / Manpower | FIT dan FAR 92 (terbawa) → SKS → Induksi → Permit rilis → Aktif bekerja |

Hasil MCU calon:

| Hasil | Yang terjadi |
|---|---|
| FIT | Lanjut ke FAR 92. "FIT WITH NOTE" di spreadsheet dihitung FIT (usulan) |
| Follow Up | Pilih dokter seperti di menu MCU. Setelah selesai, isi hasil akhirnya: FIT, Follow Up lagi, atau UNFIT (usulan) |
| UNFIT | Langsung masuk Arsip Karyawan |

**Migrasi:** MCU FIT dan FAR 92 keduanya wajib. Dilakukan oleh HSE Site atau HO HSE, dan tercatat siapa serta kapan.

**Perpanjangan permit:** karyawan tetap di Staff / Manpower dan mengulang dari MCU. Riwayat permit lama tersimpan.

**Tanggal:** ada di setiap tahap, tidak wajib diisi.

## 3. Status karyawan (dihitung otomatis)

| Status | Kapan muncul |
|---|---|
| Aktif Bekerja | Permit sudah rilis dan masih berlaku |
| Menunggu Permit | Permit belum rilis, atau perpanjangan sedang diproses setelah permit lama habis |
| Permit Habis | Tanggal permit sudah lewat dan perpanjangan belum dimulai |
| UNFIT | Hasil MCU terakhir UNFIT |
| Belum ada data permit | Karyawan lama yang belum punya catatan permit |

- Permit rilis tanpa tanggal berlaku tetap Aktif Bekerja, dengan tanda "tanggal belum diisi" (usulan).
- Karyawan yang **sudah bekerja** lalu UNFIT tidak langsung diarsipkan. Statusnya UNFIT sampai HSE menekan Arsipkan (usulan).
- Cuti, sakit, dan mutasi tetap dicatat terpisah supaya roster dan ERP tidak terganggu.

## 4. Isi halaman

| Halaman | Kolom |
|---|---|
| Semua, Staff | Nama + NRP, jabatan, status, permit berlaku s/d + sisa hari, hasil MCU |
| Manpower | Sama, ditambah mandor |
| Calon | Nama + NRP, posisi, calon staff / manpower, hasil MCU, FAR 92, tindak lanjut |
| Arsip | Nama + NRP, jabatan terakhir, alasan, tanggal |

Tahapan dan catatan dibuka dari rincian baris. Klik nama membuka profil seperti sekarang.

Form Tambah calon: yang wajib hanya nama, jabatan, dan calon staff / manpower. NIK dan data lain bisa menyusul (usulan).

## 5. Hubungan dengan menu lain

- **MCU** tetap menu sendiri. Hasil cukup diisi sekali di sana, lalu Calon dan Master Data ikut berubah. Tanggal yang sekarang wajib di menu MCU dibuat tidak wajib untuk Tabang.
- **Pendaftaran Baru:** pendaftar Tabang yang disetujui otomatis masuk Calon.
- **Permit to Work:** izin yang sudah tercatat ikut dibaca untuk menghitung status.
- **Catatan medis** hanya terlihat oleh HO HSE dan HSE Site.

## 6. Data

- Tidak ada karyawan yang dihapus. Spreadsheet hanya melengkapi.
- Import dan Export spreadsheet tetap ada. Kolom yang tidak ditampilkan tetap tersimpan.
- Isi spreadsheet saat disusun: 19 staff, 81 manpower, 12 calon.
- 1 calon UNFIT masuk Arsip. 11 calon lain masih Follow Up, jadi belum bisa dimigrasi sampai hasilnya FIT, termasuk yang FAR 92-nya sudah lengkap.
- 5 karyawan UNFIT (2 staff, 3 manpower) tampil dengan status UNFIT.

### Karyawan lama yang tidak ada di spreadsheet

40 orang, mengikuti keputusan yang sudah diisi di Excel pencocokan (nama tidak ditulis di sini):

| Keputusan | Jumlah | Diterapkan menjadi |
|---|---|---|
| TETAP | 5 | Tetap di daftar karyawan |
| CUTI | 2 | Tetap di daftar karyawan, bertanda Cuti; tanggal menyusul |
| NON AKTIF | 3 | Arsip, alasan Non Aktif |
| RESIGN | 6 | Arsip, alasan Resign per 01-12-2026 |
| OUT | 22 | Arsip, alasan Out; tanggal menyusul |
| UNFIT & OUT | 2 | Arsip, alasan UNFIT dan Out; tanggal menyusul |

"Out" menjadi alasan arsip tersendiri, jadi tidak perlu memilih resign atau PHK dulu. Excel keputusan diimpor sekali oleh HO HSE, dengan pratinjau sebelum disimpan.

## 7. Urutan pengerjaan

1. Submenu dan daftar ringkas Semua, Staff, Manpower
2. Calon: tambah, hasil MCU, FAR 92, Migrasi
3. Arsip Karyawan: arsipkan, kembalikan, dan import keputusan dari Excel
4. Sambungan dengan menu MCU dan Permit
5. Uji di lokal, lalu dicek pemilik aplikasi sebelum migrasi database dan push
