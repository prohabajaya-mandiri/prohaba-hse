-- NRP & jenis borongan (khusus site Tabang)
-- AlterTable
ALTER TABLE "Personnel" ADD COLUMN     "boronganType" TEXT,
ADD COLUMN     "nrp" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Personnel_nrp_key" ON "Personnel"("nrp");
