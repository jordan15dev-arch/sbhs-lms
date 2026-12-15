import { prisma } from "@/server/db/prisma";
import { academicRoles } from "@/lib/roles";
import { Prisma } from "@/generated/prisma/client";

/** The subject-term has been finalized; nothing may change any more. */
export class TermFinalizedError extends Error {
  constructor() {
    super("This term has been finalized and is read-only.");
    this.name = "TermFinalizedError";
  }
}

/** The subject-term row does not exist. */
export class NotFoundError extends Error {
  constructor(message = "That item could not be found.") {
    super(message);
    this.name = "NotFoundError";
  }
}

type Tx = Prisma.TransactionClient;
type Actor = { id: string; kind: "manager" | "student"; impersonated?: boolean };
export class SubjectAccessError extends Error {}

export async function lockSubjectAccess(tx: Tx, subjectId: string, actor: Actor) {
  // Academic writes are blocked during impersonation on both actor kinds
  // (Option C); read callers simply do not set the flag.
  if (actor.impersonated) {
    throw new SubjectAccessError("Academic writes are disabled while impersonating another account.");
  }
  const [subject] = await tx.$queryRaw<{ teacherId: string }[]>`
    SELECT "teacherId" FROM "Subject" WHERE id = ${subjectId} FOR SHARE`;
  const [user] = await tx.$queryRaw<Parameters<typeof academicRoles>[0][]>`
    SELECT role, "emailVerified", "teacherReview", banned, "banExpires"
    FROM "User" WHERE id = ${actor.id} FOR SHARE`;
  const roles = user ? academicRoles(user) : [];
  if (!subject || !(actor.kind === "student" ? roles.includes("student") :
    subject.teacherId === actor.id && roles.includes("teacher"))) {
    throw new SubjectAccessError("You do not have access to this subject.");
  }
}

export async function lockApprovedEnrollment(tx: Tx, studentId: string, subjectId: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Enrollment" WHERE "studentId" = ${studentId}
      AND "subjectId" = ${subjectId} AND "reviewStatus" = 'APPROVED' FOR SHARE`;
  return row;
}

/** Legacy lessons may predate their SubjectTerm. Lock the subject instead of
 * creating a term from a student action; finalization holds FOR SHARE on it. */
export async function recordLessonRead(studentId: string, lessonId: string, subjectId: string, impersonated = false) {
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Subject" WHERE id = ${subjectId} FOR NO KEY UPDATE`;
    await lockSubjectAccess(tx, subjectId, { id: studentId, kind: "student", impersonated });
    const enrollment = await lockApprovedEnrollment(tx, studentId, subjectId);
    if (!enrollment) return;
    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, module: { subjectId } }, select: { module: { select: { term: true } } }
    });
    if (!lesson) return;
    const term = await tx.subjectTerm.findUnique({
      where: { subjectId_term: { subjectId, term: lesson.module.term } }, select: { finalizedAt: true }
    });
    if (term?.finalizedAt) return;
    await tx.lessonProgress.upsert({
      where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } },
      create: { enrollmentId: enrollment.id, lessonId }, update: {}
    });
  });
}

/** Undo a mistaken "Mark as read" under the same locks and finalization guard. */
export async function removeLessonRead(studentId: string, lessonId: string, subjectId: string, impersonated = false) {
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Subject" WHERE id = ${subjectId} FOR NO KEY UPDATE`;
    await lockSubjectAccess(tx, subjectId, { id: studentId, kind: "student", impersonated });
    const enrollment = await lockApprovedEnrollment(tx, studentId, subjectId);
    if (!enrollment) return;
    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, module: { subjectId } }, select: { module: { select: { term: true } } }
    });
    if (!lesson) return;
    const term = await tx.subjectTerm.findUnique({
      where: { subjectId_term: { subjectId, term: lesson.module.term } }, select: { finalizedAt: true }
    });
    if (term?.finalizedAt) return;
    await tx.lessonProgress.deleteMany({
      where: { enrollmentId: enrollment.id, lessonId }
    });
  });
}

export async function withWritableTerm<T>(
  subjectTermId: string,
  managerId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  impersonated = false
): Promise<T> {
  return withTermTransaction(subjectTermId, { id: managerId, kind: "manager", impersonated }, (tx, finalized) => {
    if (finalized) throw new TermFinalizedError();
    return fn(tx);
  });
}

/** Lock order: term, subject, actor, then academic rows. READ COMMITTED gives
 * subsequent reads a fresh snapshot after waiting for the preceding writer. */
export async function withTermTransaction<T>(
  subjectTermId: string,
  actor: Actor,
  fn: (tx: Prisma.TransactionClient, finalized: boolean, subjectId: string) => Promise<T>
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const [term] = await tx.$queryRaw<{subjectId: string; finalizedAt: Date | null}[]>`
            SELECT "subjectId", "finalizedAt" FROM "SubjectTerm"
            WHERE id = ${subjectTermId} FOR NO KEY UPDATE`;

          if (!term) {
            throw new NotFoundError("That subject term could not be found.");
          }

          await lockSubjectAccess(tx, term.subjectId, actor);
          return fn(tx, term.finalizedAt !== null, term.subjectId);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
      );
    } catch (error) {
      if (attempt < 3 && error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" || (error.code === "P2010" && /40001|40P01/.test(error.message)))) {
        continue;
      }

      throw error;
    }
  }

}
