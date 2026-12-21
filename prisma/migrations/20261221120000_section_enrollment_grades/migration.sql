-- Section-based enrollment + multi-grade structure (Phase 2 backend).
-- Additive except the Subject grade-enum replacement (section spec SEC-18..20,
-- migration plan SS2.2-2.6): backfill one definition per existing Subject,
-- drop the enum column/type, seed GradeLevel rows, make the offering
-- teacher nullable. Existing row ids and every downstream FK are preserved.
-- Order matters: the enum type "GradeLevel" must be dropped before the
-- "GradeLevel" table can be created (same-name relation/type collision).

CREATE TYPE "EnrollmentSource" AS ENUM ('SECTION_APPROVAL', 'LEGACY_INDIVIDUAL');

ALTER TYPE "ReviewStatus" ADD VALUE 'REVOKED';

ALTER TYPE "AuditAction" ADD VALUE 'SECTION_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'SECTION_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'SECTION_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'SECTION_SUBJECT_ASSIGNED';
ALTER TYPE "AuditAction" ADD VALUE 'SECTION_SUBJECT_REMOVED';
ALTER TYPE "AuditAction" ADD VALUE 'SECTION_ENROLLMENT_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE 'SECTION_ENROLLMENT_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'SECTION_ENROLLMENT_REVERSED';
ALTER TYPE "AuditAction" ADD VALUE 'STUDENT_SECTION_UNASSIGNED';
ALTER TYPE "AuditAction" ADD VALUE 'ENROLLMENT_REVOKED';
ALTER TYPE "AuditAction" ADD VALUE 'GRADE_LEVEL_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'GRADE_LEVEL_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'GRADE_LEVEL_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'SUBJECT_DEFINITION_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'SUBJECT_DEFINITION_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'GRADE_TEMPLATE_UPDATED';

ALTER TABLE "Subject" ADD COLUMN "subjectDefinitionId" TEXT;
ALTER TABLE "Subject" ADD COLUMN "academicYear" TEXT;

CREATE TABLE "SubjectDefinition" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "gradeLevelId" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SubjectDefinition_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SubjectDefinition_gradeLevelId_idx" ON "SubjectDefinition"("gradeLevelId");
ALTER TABLE "SubjectDefinition" ADD CONSTRAINT "SubjectDefinition_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One definition per existing offering (OD-GRD-6a), grade mapped by enum code.
INSERT INTO "SubjectDefinition" ("id", "title", "description", "gradeLevelId", "createdAt", "updatedAt")
SELECT 'def_' || s."id", s."title", s."description",
       CASE s."gradeLevel"::text
         WHEN 'GRADE_7' THEN 'grade_7'
         WHEN 'GRADE_8' THEN 'grade_8'
         WHEN 'GRADE_9' THEN 'grade_9'
         ELSE 'grade_10'
       END,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Subject" s;
UPDATE "Subject" SET "subjectDefinitionId" = 'def_' || "id";
ALTER TABLE "Subject" ALTER COLUMN "subjectDefinitionId" SET NOT NULL;

DROP INDEX "Subject_published_gradeLevel_idx";
ALTER TABLE "Subject" DROP COLUMN "gradeLevel";
DROP TYPE "GradeLevel";

CREATE TABLE "GradeLevel" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GradeLevel_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GradeLevel_code_key" ON "GradeLevel"("code");
CREATE INDEX "GradeLevel_archivedAt_sortOrder_idx" ON "GradeLevel"("archivedAt", "sortOrder");
INSERT INTO "GradeLevel" ("id", "code", "name", "sortOrder", "updatedAt") VALUES
    ('grade_7', 'GRADE_7', 'Grade 7', 7, CURRENT_TIMESTAMP),
    ('grade_8', 'GRADE_8', 'Grade 8', 8, CURRENT_TIMESTAMP),
    ('grade_9', 'GRADE_9', 'Grade 9', 9, CURRENT_TIMESTAMP),
    ('grade_10', 'GRADE_10', 'Grade 10', 10, CURRENT_TIMESTAMP);

ALTER TABLE "SubjectDefinition" ADD CONSTRAINT "SubjectDefinition_gradeLevelId_fkey"
    FOREIGN KEY ("gradeLevelId") REFERENCES "GradeLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_subjectDefinitionId_fkey"
    FOREIGN KEY ("subjectDefinitionId") REFERENCES "SubjectDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Offering teacher becomes nullable (provisioned offerings start teacher-less).
ALTER TABLE "Subject" DROP CONSTRAINT "Subject_teacherId_fkey";
ALTER TABLE "Subject" ALTER COLUMN "teacherId" DROP NOT NULL;
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_teacherId_fkey"
    FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Subject_published_subjectDefinitionId_idx" ON "Subject"("published", "subjectDefinitionId");
CREATE INDEX "Subject_subjectDefinitionId_idx" ON "Subject"("subjectDefinitionId");

CREATE TABLE "Section" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gradeLevelId" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Section_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Section_gradeLevelId_academicYear_idx" ON "Section"("gradeLevelId", "academicYear");
CREATE INDEX "Section_archivedAt_idx" ON "Section"("archivedAt");
ALTER TABLE "Section" ADD CONSTRAINT "Section_gradeLevelId_fkey"
    FOREIGN KEY ("gradeLevelId") REFERENCES "GradeLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Section" ADD CONSTRAINT "Section_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "GradeSubjectTemplate" (
    "id" TEXT NOT NULL,
    "gradeLevelId" TEXT NOT NULL,
    "subjectDefinitionId" TEXT NOT NULL,
    "assignedById" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    CONSTRAINT "GradeSubjectTemplate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "GradeSubjectTemplate_gradeLevelId_idx" ON "GradeSubjectTemplate"("gradeLevelId");
ALTER TABLE "GradeSubjectTemplate" ADD CONSTRAINT "GradeSubjectTemplate_gradeLevelId_fkey"
    FOREIGN KEY ("gradeLevelId") REFERENCES "GradeLevel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GradeSubjectTemplate" ADD CONSTRAINT "GradeSubjectTemplate_subjectDefinitionId_fkey"
    FOREIGN KEY ("subjectDefinitionId") REFERENCES "SubjectDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "SectionEnrollmentRequest" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    CONSTRAINT "SectionEnrollmentRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SectionEnrollmentRequest_studentId_idx" ON "SectionEnrollmentRequest"("studentId");
CREATE INDEX "SectionEnrollmentRequest_sectionId_idx" ON "SectionEnrollmentRequest"("sectionId");
CREATE INDEX "SectionEnrollmentRequest_reviewStatus_requestedAt_idx" ON "SectionEnrollmentRequest"("reviewStatus", "requestedAt");
ALTER TABLE "SectionEnrollmentRequest" ADD CONSTRAINT "SectionEnrollmentRequest_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SectionEnrollmentRequest" ADD CONSTRAINT "SectionEnrollmentRequest_sectionId_fkey"
    FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "StudentSectionMembership" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "sourceRequestId" TEXT NOT NULL,
    "assignedById" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    CONSTRAINT "StudentSectionMembership_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StudentSectionMembership_studentId_idx" ON "StudentSectionMembership"("studentId");
CREATE INDEX "StudentSectionMembership_sectionId_idx" ON "StudentSectionMembership"("sectionId");
CREATE INDEX "StudentSectionMembership_endedAt_idx" ON "StudentSectionMembership"("endedAt");
ALTER TABLE "StudentSectionMembership" ADD CONSTRAINT "StudentSectionMembership_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentSectionMembership" ADD CONSTRAINT "StudentSectionMembership_sectionId_fkey"
    FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StudentSectionMembership" ADD CONSTRAINT "StudentSectionMembership_sourceRequestId_fkey"
    FOREIGN KEY ("sourceRequestId") REFERENCES "SectionEnrollmentRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StudentSectionMembership" ADD CONSTRAINT "StudentSectionMembership_assignedById_fkey"
    FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "SectionSubject" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "subjectDefinitionId" TEXT NOT NULL,
    "assignedById" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    CONSTRAINT "SectionSubject_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SectionSubject_sectionId_idx" ON "SectionSubject"("sectionId");
CREATE INDEX "SectionSubject_subjectId_idx" ON "SectionSubject"("subjectId");
ALTER TABLE "SectionSubject" ADD CONSTRAINT "SectionSubject_sectionId_fkey"
    FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SectionSubject" ADD CONSTRAINT "SectionSubject_subjectId_fkey"
    FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SectionSubject" ADD CONSTRAINT "SectionSubject_subjectDefinitionId_fkey"
    FOREIGN KEY ("subjectDefinitionId") REFERENCES "SubjectDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SectionSubject" ADD CONSTRAINT "SectionSubject_assignedById_fkey"
    FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Enrollment" ADD COLUMN "source" "EnrollmentSource" NOT NULL DEFAULT 'LEGACY_INDIVIDUAL';
ALTER TABLE "Enrollment" ADD COLUMN "sectionRequestId" TEXT;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_sectionRequestId_fkey"
    FOREIGN KEY ("sectionRequestId") REFERENCES "SectionEnrollmentRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Enrollment_sectionRequestId_idx" ON "Enrollment"("sectionRequestId");

CREATE UNIQUE INDEX "Section_active_name_key"
    ON "Section" ("gradeLevelId", "academicYear", lower("name")) WHERE "archivedAt" IS NULL;
CREATE UNIQUE INDEX "Membership_one_active_per_student"
    ON "StudentSectionMembership" ("studentId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "SectionSubject_one_active_per_pair"
    ON "SectionSubject" ("sectionId", "subjectId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "SectionSubject_one_definition_per_section"
    ON "SectionSubject" ("sectionId", "subjectDefinitionId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "SectionSubject_one_active_section_per_offering"
    ON "SectionSubject" ("subjectId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "GradeTemplate_one_active_per_pair"
    ON "GradeSubjectTemplate" ("gradeLevelId", "subjectDefinitionId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "SectionRequest_one_pending_per_student"
    ON "SectionEnrollmentRequest" ("studentId") WHERE "reviewStatus" = 'PENDING';
