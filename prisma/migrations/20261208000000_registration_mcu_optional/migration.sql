-- Tanggal MCU pada pendaftaran pegawai baru menjadi opsional (dipilih pegawai bila tahu,
-- selain itu ditetapkan verifikator saat menyetujui).
ALTER TABLE "Registration" ALTER COLUMN "mcuDate" DROP NOT NULL;
