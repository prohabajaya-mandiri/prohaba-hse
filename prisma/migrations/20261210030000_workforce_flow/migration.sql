-- Tanggal tahapan, riwayat permit, dan arsip karyawan site Tabang.
ALTER TABLE "PermitMonitor"
  ADD COLUMN "far92Date" TIMESTAMP(3),
  ADD COLUMN "sksDate" TIMESTAMP(3),
  ADD COLUMN "releasedDate" TIMESTAMP(3),
  ADD COLUMN "renewalAt" TIMESTAMP(3),
  ADD COLUMN "history" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "archiveReason" TEXT,
  ADD COLUMN "archivedAt" TIMESTAMP(3),
  ADD COLUMN "archiveNote" TEXT;
