-- Optional hard submission cutoff. NULL preserves the existing behavior:
-- late work stays accepted until the term is finalized.
ALTER TABLE "Assessment" ADD COLUMN "acceptUntil" TIMESTAMP(3);
