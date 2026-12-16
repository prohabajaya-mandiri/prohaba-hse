-- Akun login ditautkan ke data karyawan.
ALTER TABLE "User" ADD COLUMN "personnelId" TEXT;
CREATE UNIQUE INDEX "User_personnelId_key" ON "User"("personnelId");
ALTER TABLE "User" ADD CONSTRAINT "User_personnelId_fkey" FOREIGN KEY ("personnelId") REFERENCES "Personnel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Isian data & permintaan akun HSE lewat formulir umum; dicocokkan ke karyawan oleh HO HSE.
CREATE TABLE "HseAccountRequest" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "personnelId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'TERISI',
    "email" TEXT NOT NULL,
    "dataEnc" TEXT,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "decidedAt" TIMESTAMP(3),
    "decidedByName" TEXT,
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HseAccountRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "HseAccountRequest_status_idx" ON "HseAccountRequest"("status");
-- Satu email hanya boleh punya satu isian yang menunggu diperiksa.
CREATE UNIQUE INDEX "HseAccountRequest_email_pending_key" ON "HseAccountRequest"("email") WHERE "status" = 'TERISI';
ALTER TABLE "HseAccountRequest" ADD CONSTRAINT "HseAccountRequest_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HseAccountRequest" ADD CONSTRAINT "HseAccountRequest_personnelId_fkey" FOREIGN KEY ("personnelId") REFERENCES "Personnel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hak runtime & RLS untuk tabel baru (setara "setup-db.mjs grants"); dilewati bila role tidak ada (lokal).
DO $$
DECLARE
  rt text := CASE current_schema() WHEN 'public' THEN 'hse_runtime' ELSE 'hse_runtime_dev' END;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rt) THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO %I', 'HseAccountRequest', rt);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', 'HseAccountRequest');
    EXECUTE format('CREATE POLICY %I ON %I TO %I USING (true) WITH CHECK (true)', rt || '_access', 'HseAccountRequest', rt);
  END IF;
END $$;
