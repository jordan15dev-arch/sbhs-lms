BEGIN;
CREATE TYPE "GradeLevel" AS ENUM ('GRADE_7', 'GRADE_8', 'GRADE_9', 'GRADE_10');
ALTER TABLE "Subject" ADD COLUMN "gradeLevel" "GradeLevel" NOT NULL DEFAULT 'GRADE_10';
DROP INDEX "Subject_published_idx";
CREATE INDEX "Subject_published_gradeLevel_idx" ON "Subject"("published", "gradeLevel");
COMMIT;
