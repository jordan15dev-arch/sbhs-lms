import { Prisma } from "@/generated/prisma/client";
import { isSubmissionWindowClosed } from "./deadline";
import { CurriculumError, examEligibility } from "./curriculum";
import { lockApprovedEnrollment, NotFoundError, TermFinalizedError, withTermTransaction } from "./term-write";

export class SubmissionClosedError extends Error {}
export class SubmissionConfirmedError extends Error {}
export class SubmissionUnavailableError extends Error {}

export type SubmissionWriteInput = {
  assessmentId: string;
  subjectTermId: string;
  studentId: string;
  content: string | null;
  linkUrl: string | null;
  impersonated?: boolean;
};

export type SubmissionOutcome = "submitted" | "already-submitted";

function writeSubmission(input: SubmissionWriteInput, confirm: true, now?: Date): Promise<SubmissionOutcome>;
function writeSubmission(input: SubmissionWriteInput, confirm: false, now?: Date, startOnly?: boolean): Promise<undefined>;
async function writeSubmission(
  input: SubmissionWriteInput,
  confirm: boolean,
  at?: Date,
  startOnly = false
) {
  const { assessmentId, studentId, subjectTermId, content, linkUrl } = input;
  const key = { assessmentId, studentId };
  for (let attempt = 1; ; attempt++) {
    try {
      return await withTermTransaction(subjectTermId, { id: studentId, kind: "student", impersonated: input.impersonated ?? false }, async (tx, finalized, subjectId) => {
        const assessment = await tx.assessment.findUnique({
          where: { id: assessmentId, subjectTermId },
          select: {
            subjectTermId: true, scope: true, dueAt: true, acceptUntil: true
          }
        });
        if (!assessment) throw new NotFoundError("That assessment could not be found.");

        // SHARE conflicts with approval updates/deletions and lasts until commit.
        const enrollment = await lockApprovedEnrollment(tx, studentId, subjectId);
        if (!enrollment) {
          throw new SubmissionUnavailableError("You do not have access to this assessment.");
        }

        const existing = await tx.submission.findUnique({
          where: { assessmentId_studentId: key },
          select: { id: true, status: true }
        });
        if (existing && existing.status !== "IN_PROGRESS") {
          if (confirm) return "already-submitted" as const;
          throw new SubmissionConfirmedError("This work has already been turned in.");
        }
        if (finalized) throw new TermFinalizedError();
        const now = at ?? new Date();
        const eligibility = await examEligibility(tx, assessment, { id: enrollment.id, studentId }, false, now);
        if (eligibility?.reason) throw new CurriculumError(eligibility.reason);
        if (startOnly && !eligibility) throw new CurriculumError("This is not a Junior High examination.");
        if (isSubmissionWindowClosed(assessment, now)) {
          throw new SubmissionClosedError("The submission window for this assessment has closed.");
        }

        // Durable lock: deleting or resetting the draft must not reopen the
        // curriculum. The term row is already locked FOR NO KEY UPDATE.
        if (startOnly) {
          await tx.subjectTerm.updateMany({
            where: { id: subjectTermId, examStartedAt: null },
            data: { examStartedAt: now }
          });
        }
        if (startOnly && existing) return;
        const data = {
          content, linkUrl,
          ...(confirm && { status: "SUBMITTED" as const, submittedAt: now })
        };
        if (existing) {
          await tx.submission.update({
            where: { id: existing.id, status: "IN_PROGRESS" }, data
          });
        } else {
          await tx.submission.create({ data: { ...key, status: "IN_PROGRESS", ...data } });
        }
        if (confirm) return "submitted" as const;
      });
    } catch (error) {
      // A conflicting insert aborts the transaction. Re-read the winner only
      // after rollback, in a fresh transaction with fresh authorization.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
      if (attempt >= 3 || error.code !== "P2002") throw error;
    }
  }
}

export async function saveSubmissionDraft(input: SubmissionWriteInput, now?: Date) {
  await writeSubmission(input, false, now);
}

export async function confirmSubmission(input: SubmissionWriteInput, now?: Date) {
  return writeSubmission(input, true, now);
}

export async function startExam(input: SubmissionWriteInput, now?: Date) {
  await writeSubmission({ ...input, content: null, linkUrl: null }, false, now, true);
}
