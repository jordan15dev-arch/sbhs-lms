-- ADR 0001 OPEN-1: single role per person. Legacy comma-separated role
-- strings normalize by highest privilege: admin > teacher (only when
-- teacherReview = 'APPROVED') > student > first known role in stored order.
-- teacherReview survives only when the surviving role is teacher.
BEGIN;
DO $$
DECLARE
  r RECORD;
  known text[];
  chosen text;
BEGIN
  FOR r IN SELECT "id", "role", "teacherReview" FROM "User" WHERE "role" IS NOT NULL LOOP
    SELECT array_agg(x ORDER BY ord) INTO known
    FROM unnest(regexp_split_to_array(trim(r."role"), '\s*,\s*')) WITH ORDINALITY AS t(x, ord)
    WHERE x IN ('teacher', 'student', 'admin');
    IF known IS NULL THEN
      chosen := NULL;
    ELSIF 'admin' = ANY (known) THEN
      chosen := 'admin';
    ELSIF 'teacher' = ANY (known) AND r."teacherReview" = 'APPROVED' THEN
      chosen := 'teacher';
    ELSIF 'student' = ANY (known) THEN
      chosen := 'student';
    ELSE
      chosen := known[1];
    END IF;
    UPDATE "User"
    SET "role" = chosen,
        "teacherReview" = CASE WHEN chosen = 'teacher' THEN r."teacherReview" ELSE NULL END
    WHERE "id" = r."id";
  END LOOP;
END $$;
COMMIT;
