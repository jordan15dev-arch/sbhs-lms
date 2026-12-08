import { academicRoles, parseRoles } from "@/lib/roles";
import { Prisma, type PrismaClient, type ReviewStatus } from "@/src/generated/prisma/client";

export type AccessReview = {
  kind: "teacher" | "enrollment";
  id: string;
  expected: ReviewStatus | null;
  decision: "APPROVED" | "REJECTED";
};

export function parseReview(form: FormData): AccessReview | null {
  const kind = form.get("kind");
  const id = form.get("id");
  const expected = form.get("expected");
  const decision = form.get("decision");
  if ((kind !== "teacher" && kind !== "enrollment") || typeof id !== "string" || !id ||
      (expected !== "" && expected !== "PENDING" && expected !== "APPROVED" && expected !== "REJECTED") ||
      (decision !== "APPROVED" && decision !== "REJECTED") || expected === decision) return null;
  return { kind, id, expected: expected || null, decision };
}

/** Read the reviewer from the database inside the same transaction as the decision. */
export async function reviewAccess(db: PrismaClient, reviewerId: string, review: AccessReview) {
  return db.$transaction(async tx => {
    if (review.kind === "enrollment") {
      // Order roster changes against the subject SHARE lock held through
      // finalization, including approvals of previously ineligible students.
      await tx.$queryRaw`SELECT s.id FROM "Subject" s JOIN "Enrollment" e
        ON e."subjectId" = s.id WHERE e.id = ${review.id} FOR NO KEY UPDATE OF s`;
    }
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${reviewerId} FOR SHARE`;
    const actor = await tx.user.findUnique({ where: { id: reviewerId } });
    if (!actor || !academicRoles(actor).includes("admin")) throw new Error("Administrator access required.");
    const { id, decision, expected } = review;
    let target;
    let subject = null;
    let changed;
    if (review.kind === "teacher") {
      target = await tx.user.findUniqueOrThrow({ where: { id } });
      const roles = parseRoles(target.role);
      if (!target.teacherReview && !roles.includes("teacher")) throw new Error("No teacher request.");
      const role = decision === "APPROVED" && !roles.includes("teacher")
        ? [...roles, "teacher"].join(",") : target.role;
      changed = await tx.user.updateMany({
        where: { id, role: target.role, teacherReview: expected },
        data: { role, teacherReview: decision }
      });
    } else {
      if (!expected) throw new Error("Missing enrollment status.");
      const enrollment = await tx.enrollment.findUniqueOrThrow({
        where: { id }, include: { student: true, subject: true }
      });
      target = enrollment.student;
      subject = enrollment.subject;
      changed = await tx.enrollment.updateMany({
        where: { id, reviewStatus: expected }, data: { reviewStatus: decision }
      });
    }
    if (!changed.count) throw new Error("This request changed. Refresh before reviewing it again.");
    await tx.accessDecision.create({ data: {
      reviewerId, reviewer: actor.email, targetId: target.id, target: target.email,
      subjectId: subject?.id, subject: subject?.title, decision
    } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
