BEGIN;
ALTER TABLE "Subject" ADD COLUMN "grade10Workflow" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SubjectTerm" ADD COLUMN "curriculumReadyAt" TIMESTAMP(3),
  ADD COLUMN "curriculumRevision" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "examStartedAt" TIMESTAMP(3),
  ADD COLUMN "examOpensAt" TIMESTAMP(3);
-- Preserve legacy positions. Validate new module numbering on insert or
-- renumber, without preventing unrelated edits to a legacy outlier.
CREATE FUNCTION check_module_position() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.position NOT BETWEEN 1 AND 18 THEN
    RAISE check_violation USING MESSAGE = 'Module positions must be 1 through 18';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER module_position_bounds BEFORE INSERT OR UPDATE OF position ON "Module"
  FOR EACH ROW EXECUTE FUNCTION check_module_position();
CREATE UNIQUE INDEX "Lesson_id_moduleId_key" ON "Lesson"(id,"moduleId");
CREATE UNIQUE INDEX "Assessment_id_moduleId_type_key" ON "Assessment"(id,"moduleId",type);
CREATE TYPE "ComponentKind" AS ENUM ('TERM_ACTIVITY','LEARNING_MATERIAL','ANALYSIS_APPLICATION','GENERALIZATION','EVALUATION','ASSIGNMENT');
CREATE TABLE "CurriculumSlot" (
  "moduleId" TEXT NOT NULL REFERENCES "Module"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  kind "ComponentKind" NOT NULL, published BOOLEAN NOT NULL DEFAULT false,
  required BOOLEAN NOT NULL DEFAULT true, "lessonId" TEXT UNIQUE, "assessmentId" TEXT UNIQUE,
  "assessmentType" "AssessmentType",
  PRIMARY KEY ("moduleId",kind),
  FOREIGN KEY ("lessonId","moduleId") REFERENCES "Lesson"(id,"moduleId") ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY ("assessmentId","moduleId","assessmentType") REFERENCES "Assessment"(id,"moduleId",type) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK (
    ("lessonId" IS NOT NULL AND "assessmentId" IS NULL AND "assessmentType" IS NULL
      AND kind IN ('LEARNING_MATERIAL','ANALYSIS_APPLICATION','GENERALIZATION')) OR
    ("lessonId" IS NULL AND "assessmentId" IS NOT NULL AND "assessmentType" IS NOT NULL AND
      ((kind IN ('TERM_ACTIVITY','ANALYSIS_APPLICATION','GENERALIZATION') AND "assessmentType"='ACTIVITY') OR
       (kind='EVALUATION' AND "assessmentType"='QUIZ') OR (kind='ASSIGNMENT' AND "assessmentType"='ASSIGNMENT')))
  )
);
COMMIT;
