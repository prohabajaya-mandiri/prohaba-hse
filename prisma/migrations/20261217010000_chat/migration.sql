-- Terakhir kali pengguna membuka aplikasi (daftar "siapa yang aktif" di Chat HSE).
ALTER TABLE "User" ADD COLUMN "lastSeenAt" TIMESTAMP(3);

-- Chat HSE: satu grup, dihapus otomatis tiap Senin. Foto disimpan di FileObject (entityType CHAT).
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ChatMessage_createdAt_idx" ON "ChatMessage"("createdAt");

-- Hak runtime & RLS untuk tabel baru (setara "setup-db.mjs grants"); dilewati bila role tidak ada (lokal).
DO $$
DECLARE
  rt text := CASE current_schema() WHEN 'public' THEN 'hse_runtime' ELSE 'hse_runtime_dev' END;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rt) THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO %I', 'ChatMessage', rt);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', 'ChatMessage');
    EXECUTE format('CREATE POLICY %I ON %I TO %I USING (true) WITH CHECK (true)', rt || '_access', 'ChatMessage', rt);
  END IF;
END $$;
