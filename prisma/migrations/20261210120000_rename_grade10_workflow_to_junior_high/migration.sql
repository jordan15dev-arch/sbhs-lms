BEGIN;
ALTER TABLE "Subject" RENAME COLUMN "grade10Workflow" TO "juniorHighWorkflow";
COMMIT;
