-- Section number + adviser (2026-12-22 amendment, migration plan MIG-09 /
-- section spec SEC-24). Additive only: nullable columns, SET NULL adviser
-- FK, positive-number CHECK, and a partial unique index on
-- (gradeLevelId, academicYear, number) covering ALL sections including
-- archived (deliberately stricter than the archived-exempt
-- Section_active_name_key from migration 15). No rows are rewritten;
-- existing sections keep number = NULL / adviserId = NULL.

ALTER TABLE "Section" ADD COLUMN "number" INTEGER;
ALTER TABLE "Section" ADD COLUMN "adviserId" TEXT;

ALTER TABLE "Section" ADD CONSTRAINT "Section_adviserId_fkey"
  FOREIGN KEY ("adviserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Section_adviserId_idx" ON "Section"("adviserId");

ALTER TABLE "Section" ADD CONSTRAINT "Section_number_positive"
  CHECK ("number" IS NULL OR "number" > 0);

CREATE UNIQUE INDEX "Section_active_number_key"
  ON "Section" ("gradeLevelId", "academicYear", "number")
  WHERE "number" IS NOT NULL;
