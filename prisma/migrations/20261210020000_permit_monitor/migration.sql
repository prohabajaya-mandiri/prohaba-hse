-- CreateTable
CREATE TABLE "PermitMonitor" (
    "personnelId" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "sortOrder" INTEGER,
    "crew" TEXT,
    "formRow" TEXT,
    "inductionUrl" TEXT,
    "inductionDate" TIMESTAMP(3),
    "condition" TEXT,
    "permitState" TEXT,
    "far92" BOOLEAN NOT NULL DEFAULT false,
    "sks" BOOLEAN NOT NULL DEFAULT false,
    "induction" BOOLEAN NOT NULL DEFAULT false,
    "waiting" BOOLEAN NOT NULL DEFAULT false,
    "released" BOOLEAN NOT NULL DEFAULT false,
    "permitEnd" TIMESTAMP(3),
    "submission" TEXT,
    "location" TEXT,
    "mcuDone" BOOLEAN NOT NULL DEFAULT false,
    "mcuSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "mcuState" TEXT,
    "followUp" BOOLEAN NOT NULL DEFAULT false,
    "fuSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "remark" TEXT,
    "progressNoteEnc" TEXT,
    "checkNoteEnc" TEXT,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PermitMonitor_pkey" PRIMARY KEY ("personnelId")
);

-- CreateIndex
CREATE INDEX "PermitMonitor_group_sortOrder_idx" ON "PermitMonitor"("group", "sortOrder");

-- AddForeignKey
ALTER TABLE "PermitMonitor" ADD CONSTRAINT "PermitMonitor_personnelId_fkey" FOREIGN KEY ("personnelId") REFERENCES "Personnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hak runtime & RLS untuk tabel baru (setara "setup-db.mjs grants"); dilewati bila role tidak ada (lokal).
DO $$
DECLARE
  rt text := CASE current_schema() WHEN 'public' THEN 'hse_runtime' ELSE 'hse_runtime_dev' END;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rt) THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO %I', 'PermitMonitor', rt);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', 'PermitMonitor');
    EXECUTE format('CREATE POLICY %I ON %I TO %I USING (true) WITH CHECK (true)', rt || '_access', 'PermitMonitor', rt);
  END IF;
END $$;
