-- Add terms, assessments, submissions and term grades.

-- CreateEnum
CREATE TYPE "Term" AS ENUM ('PRELIM', 'MIDTERM', 'FINALS');

-- CreateEnum
CREATE TYPE "AssessmentScope" AS ENUM ('LESSON', 'MODULE', 'TERM');

-- CreateEnum
CREATE TYPE "AssessmentType" AS ENUM ('ACTIVITY', 'QUIZ', 'ASSIGNMENT', 'EXAM');

-- CreateEnum
CREATE TYPE "StoredSubmissionStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'GRADED');

-- AlterTable: existing modules belong to the preliminary term.
ALTER TABLE "Module" ADD COLUMN "term" "Term" NOT NULL DEFAULT 'PRELIM';

-- DropIndex
DROP INDEX "Module_subjectId_position_key";

-- CreateIndex
CREATE UNIQUE INDEX "Module_subjectId_term_position_key" ON "Module"("subjectId", "term", "position");

-- CreateTable
CREATE TABLE "SubjectTerm" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "term" "Term" NOT NULL,
    "activitiesWeight" INTEGER NOT NULL DEFAULT 20,
    "quizzesWeight" INTEGER NOT NULL DEFAULT 20,
    "assignmentsWeight" INTEGER NOT NULL DEFAULT 30,
    "examWeight" INTEGER NOT NULL DEFAULT 30,
    "finalizedAt" TIMESTAMP(3),
    "finalizedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubjectTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" TEXT NOT NULL,
    "subjectTermId" TEXT NOT NULL,
    "moduleId" TEXT,
    "lessonId" TEXT,
    "scope" "AssessmentScope" NOT NULL,
    "type" "AssessmentType" NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "dueAt" TIMESTAMP(3),
    "maxScore" DECIMAL(6,2) NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "content" TEXT,
    "linkUrl" TEXT,
    "status" "StoredSubmissionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "submittedAt" TIMESTAMP(3),
    "score" DECIMAL(6,2),
    "feedback" TEXT,
    "gradedAt" TIMESTAMP(3),
    "gradedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TermGrade" (
    "id" TEXT NOT NULL,
    "subjectTermId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "activitiesPct" DECIMAL(5,2),
    "quizzesPct" DECIMAL(5,2),
    "assignmentsPct" DECIMAL(5,2),
    "examPct" DECIMAL(5,2),
    "finalGrade" DECIMAL(5,2) NOT NULL,
    "weights" JSONB NOT NULL,
    "finalizedAt" TIMESTAMP(3) NOT NULL,
    "finalizedById" TEXT,

    CONSTRAINT "TermGrade_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubjectTerm_subjectId_idx" ON "SubjectTerm"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "SubjectTerm_subjectId_term_key" ON "SubjectTerm"("subjectId", "term");

-- CreateIndex
CREATE INDEX "Assessment_subjectTermId_idx" ON "Assessment"("subjectTermId");

-- CreateIndex
CREATE INDEX "Assessment_moduleId_idx" ON "Assessment"("moduleId");

-- CreateIndex
CREATE INDEX "Assessment_lessonId_idx" ON "Assessment"("lessonId");

-- CreateIndex
CREATE INDEX "Submission_studentId_idx" ON "Submission"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_assessmentId_studentId_key" ON "Submission"("assessmentId", "studentId");

-- CreateIndex
CREATE INDEX "TermGrade_studentId_idx" ON "TermGrade"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "TermGrade_subjectTermId_studentId_key" ON "TermGrade"("subjectTermId", "studentId");

-- AddForeignKey
ALTER TABLE "SubjectTerm" ADD CONSTRAINT "SubjectTerm_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectTerm" ADD CONSTRAINT "SubjectTerm_finalizedById_fkey" FOREIGN KEY ("finalizedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_subjectTermId_fkey" FOREIGN KEY ("subjectTermId") REFERENCES "SubjectTerm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "Module"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_gradedById_fkey" FOREIGN KEY ("gradedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermGrade" ADD CONSTRAINT "TermGrade_subjectTermId_fkey" FOREIGN KEY ("subjectTermId") REFERENCES "SubjectTerm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermGrade" ADD CONSTRAINT "TermGrade_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Weights must be non-negative and total 100.
ALTER TABLE "SubjectTerm"
  ADD CONSTRAINT "SubjectTerm_weights_check"
  CHECK (
    "activitiesWeight" >= 0 AND
    "quizzesWeight" >= 0 AND
    "assignmentsWeight" >= 0 AND
    "examWeight" >= 0 AND
    ("activitiesWeight" + "quizzesWeight" + "assignmentsWeight" + "examWeight") = 100
  );

-- Scores are valid only within the assessment maximum.
ALTER TABLE "Assessment"
  ADD CONSTRAINT "Assessment_max_score_check"
  CHECK ("maxScore" > 0);

-- The upper bound (score <= assessment.maxScore) needs the parent row, so it
-- is validated in the server action. Keep the database check to the cheap part.
ALTER TABLE "Submission"
  ADD CONSTRAINT "Submission_score_check"
  CHECK ("score" IS NULL OR "score" >= 0);

-- Scope/parent consistency and the scope/type rule:
-- LESSON/MODULE use ACTIVITY, QUIZ or ASSIGNMENT; only TERM uses EXAM.
ALTER TABLE "Assessment"
  ADD CONSTRAINT "Assessment_scope_parent_check"
  CHECK (
    ("scope" = 'LESSON' AND "lessonId" IS NOT NULL AND "moduleId" IS NOT NULL AND "type" <> 'EXAM') OR
    ("scope" = 'MODULE' AND "lessonId" IS NULL AND "moduleId" IS NOT NULL AND "type" <> 'EXAM') OR
    ("scope" = 'TERM' AND "lessonId" IS NULL AND "moduleId" IS NULL AND "type" = 'EXAM')
  );

-- At most one term examination per subject-term.
CREATE UNIQUE INDEX "Assessment_one_term_exam"
  ON "Assessment" ("subjectTermId")
  WHERE "scope" = 'TERM';
