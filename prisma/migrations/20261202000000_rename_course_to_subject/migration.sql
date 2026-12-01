-- Rename Course → Subject and every courseId reference, preserving all rows.
--
-- Hand-written: Prisma's diffing treats renames as drop+create, which would
-- destroy the live `Course` table (4 rows), `Enrollment.courseId` (7 rows),
-- and `Module.courseId` (8 rows). Every object below is renamed to exactly
-- the name Prisma derives from the new schema, so `migrate dev` sees no drift.

-- Tables
ALTER TABLE "Course" RENAME TO "Subject";

-- Columns
ALTER TABLE "Module" RENAME COLUMN "courseId" TO "subjectId";
ALTER TABLE "Enrollment" RENAME COLUMN "courseId" TO "subjectId";

-- Constraints (constraint-backed indexes rename with their constraint)
ALTER TABLE "Subject" RENAME CONSTRAINT "Course_pkey" TO "Subject_pkey";
ALTER TABLE "Subject" RENAME CONSTRAINT "Course_teacherId_fkey" TO "Subject_teacherId_fkey";
ALTER TABLE "Module" RENAME CONSTRAINT "Module_courseId_fkey" TO "Module_subjectId_fkey";
ALTER TABLE "Enrollment" RENAME CONSTRAINT "Enrollment_courseId_fkey" TO "Enrollment_subjectId_fkey";

-- Indexes (Prisma creates @@unique as a unique index, not a table constraint)
ALTER INDEX "Course_published_idx" RENAME TO "Subject_published_idx";
ALTER INDEX "Course_teacherId_idx" RENAME TO "Subject_teacherId_idx";
ALTER INDEX "Module_courseId_position_key" RENAME TO "Module_subjectId_position_key";
ALTER INDEX "Enrollment_courseId_idx" RENAME TO "Enrollment_subjectId_idx";
ALTER INDEX "Enrollment_studentId_courseId_key" RENAME TO "Enrollment_studentId_subjectId_key";
