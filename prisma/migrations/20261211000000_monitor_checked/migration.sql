-- Kapan dan oleh siapa data pantauan terakhir dicocokkan dengan dashboard AMM / pantauan induksi.
ALTER TABLE "PermitMonitor"
  ADD COLUMN "checkedAt" TIMESTAMP(3),
  ADD COLUMN "checkedBy" TEXT;
