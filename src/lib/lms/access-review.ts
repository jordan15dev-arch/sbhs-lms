import { academicRoles, parseRoles } from "@/lib/roles";
import { Prisma, type AuditAction, type PrismaClient, type ReviewStatus } from "@/generated/prisma/client";
import { MAX_AUDIT_REASON_LENGTH, lockActiveAdmins, lockAdminGuard, writeAuditEvent } from "@/lib/lms/admin-domain";

export type AccessReview = {
  kind: "teacher" | "enrollment";
  id: string;
  expected: ReviewStatus | null;
  decision: "APPROVED" | "REJECTED";
  /** Internal-only reason (ADR 0001 §3); required when reversing a decision. */
  reason: string | null;
};

export function parseReview(form: FormData): AccessReview | null {
  const kind = form.get("kind");
  const id = form.get("id");
  const expected = form.get("expected");
  const decision = form.get("decision");
  const reason = form.get("reason");
  if ((kind !== "teacher" && kind !== "enrollment") || typeof id !== "string" || !id ||
      (expected !== "" && expected !== "PENDING" && expected !== "APPROVED" && expected !== "REJECTED" && expected !== "REVOKED") ||
      (decision !== "APPROVED" && decision !== "REJECTED") || expected === decision) return null;
  // REVOKED enrollments (section-lifecycle withdrawal) may only be
  // individually restored to APPROVED, with a reason (SEC-15).
  if (expected === "REVOKED" && decision !== "APPROVED") return null;
  const trimmedReason = typeof reason === "string" ? reason.trim() : "";
  const reversal = expected === "APPROVED" || expected === "REJECTED" || expected === "REVOKED";
  if (trimmedReason.length > MAX_AUDIT_REASON_LENGTH) return null;
  if (reversal && !trimmedReason) return null;
  return { kind, id, expected: expected || null, decision, reason: trimmedReason || null };
}

/** Read the reviewer from the database inside the same transaction as the decision. */
export async function reviewAccess(db: PrismaClient, reviewerId: string, review: AccessReview) {
  const reason = review.reason?.trim() || null;
  if ((review.expected === "APPROVED" || review.expected === "REJECTED" || review.expected === "REVOKED") && !reason) {
    throw new Error("A reason is required to reverse a decision.");
  }
  if (reason && reason.length > MAX_AUDIT_REASON_LENGTH) throw new Error("Reason is too long.");
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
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
    let action: AuditAction;
    let before: Prisma.InputJsonValue;
    let after: Prisma.InputJsonValue;
    if (review.kind === "teacher") {
      target = await tx.user.findUniqueOrThrow({ where: { id } });
      const roles = parseRoles(target.role);
      if (!target.teacherReview && !roles.includes("teacher")) throw new Error("No teacher request.");
      if (decision === "APPROVED" && academicRoles(target).includes("admin")) {
        // Approval assigns the single teacher role — never demote the last
        // active administrator out of the system (ADR 0001 §6).
        const activeAdmins = await lockActiveAdmins(tx);
        if (activeAdmins <= 1) {
          throw new Error("Cannot approve a teacher request for the last active administrator.");
        }
        if (actor.id === target.id) throw new Error("You cannot change your own role.");
      }
      if (decision === "REJECTED" && expected === "APPROVED") {
        const owned = await tx.subject.count({ where: { teacherId: target.id } });
        if (owned) {
          throw new Error(
            `Reassign subjects first: this teacher still owns ${owned} subject${owned === 1 ? "" : "s"}.`);
        }
      }
      // Single role (ADR 0001 §2): approval assigns `teacher`, never appends.
      const role = decision === "APPROVED" ? "teacher" : target.role;
      changed = await tx.user.updateMany({
        where: { id, role: target.role, teacherReview: expected },
        data: { role, teacherReview: decision }
      });
      action = decision === "APPROVED" ? "TEACHER_APPROVED" : "TEACHER_REJECTED";
      before = { role: target.role, teacherReview: expected };
      after = { role, teacherReview: decision };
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
      action = decision === "APPROVED" ? "ENROLLMENT_APPROVED" : "ENROLLMENT_REJECTED";
      before = { reviewStatus: expected };
      after = { reviewStatus: decision };
    }
    if (!changed.count) throw new Error("This request changed. Refresh before reviewing it again.");
    await writeAuditEvent(tx, {
      actorId: reviewerId, actorEmail: actor.email, action,
      targetId: target.id, targetEmail: target.email,
      subjectId: subject?.id, subjectTitle: subject?.title, reason, before, after
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
