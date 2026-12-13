-- ADR 0001 OPEN-3: unified audit event. AccessDecision rows are copied once
-- (snapshots preserved verbatim); the legacy table stays frozen/read-only.
BEGIN;
CREATE TYPE "AuditAction" AS ENUM (
  'TEACHER_APPROVED',
  'TEACHER_REJECTED',
  'ENROLLMENT_APPROVED',
  'ENROLLMENT_REJECTED',
  'ROLE_CHANGED',
  'USER_CREATED',
  'USER_UPDATED',
  'USER_BANNED',
  'USER_UNBANNED',
  'USER_DELETED',
  'SESSION_REVOKED',
  'SESSIONS_REVOKED',
  'PASSWORD_SET',
  'IMPERSONATED',
  'IMPERSONATION_STOPPED',
  'SUBJECT_CREATED',
  'SUBJECT_TEACHER_REASSIGNED',
  'SUBJECT_PUBLISHED'
);
CREATE TABLE "AuditEvent" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT NOT NULL,
  "actor" TEXT NOT NULL,
  "action" "AuditAction" NOT NULL,
  "targetId" TEXT,
  "target" TEXT,
  "subjectId" TEXT,
  "subject" TEXT,
  "reason" TEXT,
  "before" JSONB,
  "after" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent" ("createdAt");
CREATE INDEX "AuditEvent_targetId_idx" ON "AuditEvent" ("targetId");
CREATE INDEX "AuditEvent_actorId_idx" ON "AuditEvent" ("actorId");
INSERT INTO "AuditEvent" (
  "id", "actorId", "actor", "action", "targetId", "target",
  "subjectId", "subject", "reason", "before", "after", "createdAt"
)
SELECT
  gen_random_uuid()::text,
  "reviewerId",
  "reviewer",
  (CASE
    WHEN "subjectId" IS NULL THEN
      CASE "decision" WHEN 'APPROVED' THEN 'TEACHER_APPROVED' ELSE 'TEACHER_REJECTED' END
    ELSE
      CASE "decision" WHEN 'APPROVED' THEN 'ENROLLMENT_APPROVED' ELSE 'ENROLLMENT_REJECTED' END
  END)::"AuditAction",
  "targetId",
  "target",
  "subjectId",
  "subject",
  NULL,
  NULL,
  jsonb_build_object('decision', "decision"),
  "decidedAt"
FROM "AccessDecision";
COMMIT;
