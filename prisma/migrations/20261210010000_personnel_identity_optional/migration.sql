-- NIK & alamat KTP boleh menyusul untuk import personel Tabang oleh HO HSE (aturan dicek di service).
-- AlterTable
ALTER TABLE "Personnel" ALTER COLUMN "nikHash" DROP NOT NULL,
ALTER COLUMN "nikEnc" DROP NOT NULL,
ALTER COLUMN "nikLast4" DROP NOT NULL,
ALTER COLUMN "ktpAddressEnc" DROP NOT NULL;
