BEGIN;
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
ALTER TABLE "User" ADD COLUMN "teacherReview" "ReviewStatus";
UPDATE "User" SET "teacherReview" = 'PENDING'
WHERE 'teacher' = ANY(regexp_split_to_array(trim("role"), '\s*,\s*'));
ALTER TABLE "Enrollment" ADD COLUMN "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING';
CREATE INDEX "Enrollment_reviewStatus_enrolledAt_idx" ON "Enrollment" ("reviewStatus", "enrolledAt");
CREATE TABLE "AccessDecision" (
  "id" TEXT PRIMARY KEY,
  "reviewerId" TEXT NOT NULL,
  "reviewer" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "target" TEXT NOT NULL,
  "subjectId" TEXT,
  "subject" TEXT,
  "decision" "ReviewStatus" NOT NULL CHECK ("decision" <> 'PENDING'),
  "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AccessDecision_decidedAt_idx" ON "AccessDecision" ("decidedAt");
COMMIT;
