-- Nama karyawan diseragamkan menjadi huruf besar (lihat personName di domain/personnel.js).
-- Nama lama dicatat di AuditLog. updatedAt ikut berubah agar nama baru terbawa umpan sinkronisasi ERP.
INSERT INTO "AuditLog" ("id", "actorName", "action", "module", "recordId", "siteId", "before", "after", "note", "createdAt")
SELECT replace(gen_random_uuid()::text, '-', ''), 'Sistem', 'UPDATE', 'personnel', "id", "currentSiteId",
  jsonb_build_object('name', "name"), jsonb_build_object('name', upper(regexp_replace(btrim("name"), '\s+', ' ', 'g'))),
  'Nama diseragamkan menjadi huruf besar', timezone('UTC', now())
FROM "Personnel"
WHERE "name" <> upper(regexp_replace(btrim("name"), '\s+', ' ', 'g'));

UPDATE "Personnel"
SET "name" = upper(regexp_replace(btrim("name"), '\s+', ' ', 'g')), "updatedAt" = timezone('UTC', now())
WHERE "name" <> upper(regexp_replace(btrim("name"), '\s+', ' ', 'g'));

UPDATE "Registration"
SET "name" = upper(regexp_replace(btrim("name"), '\s+', ' ', 'g'))
WHERE "name" <> upper(regexp_replace(btrim("name"), '\s+', ' ', 'g'));
