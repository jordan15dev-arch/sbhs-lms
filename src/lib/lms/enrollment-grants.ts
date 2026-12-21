import type { Prisma } from "@/generated/prisma/client";
import { writeAuditEvent } from "@/lib/lms/audit-write";

type Tx = Prisma.TransactionClient;
type Actor = { id: string; email: string };

export type GrantOutcome = {
  created: number;
  flippedPending: number;
  revivedRevoked: number;
  alreadyApproved: number;
  sharedPreserved: number;
  revokedSolelyPrevious: number;
  skippedRejected: { subjectId: string; title: string }[];
  skippedUnpublished: { subjectId: string; title: string }[];
};

export function emptyGrantOutcome(): GrantOutcome {
  return {
    created: 0,
    flippedPending: 0,
    revivedRevoked: 0,
    alreadyApproved: 0,
    sharedPreserved: 0,
    revokedSolelyPrevious: 0,
    skippedRejected: [],
    skippedUnpublished: []
  };
}

export function grantOutcomeCounts(outcome: GrantOutcome): Record<string, number> {
  return {
    createdCount: outcome.created,
    flippedPendingCount: outcome.flippedPending,
    revivedRevokedCount: outcome.revivedRevoked,
    alreadyApprovedCount: outcome.alreadyApproved,
    sharedPreservedCount: outcome.sharedPreserved,
    revokedSolelyPreviousCount: outcome.revokedSolelyPrevious,
    skippedRejectedCount: outcome.skippedRejected.length,
    skippedUnpublishedCount: outcome.skippedUnpublished.length
  };
}

type OfferingRef = { id: string; title: string; published: boolean; teacherName?: string };

export function grantNotice(outcome: GrantOutcome) {
  const enrolled = outcome.created + outcome.flippedPending + outcome.revivedRevoked;
  const names = (rows: GrantOutcome["skippedRejected"]) =>
    [...new Set(rows.map(row => row.title))].join(", ");
  return [
    `${enrolled} newly enrolled. ${outcome.revokedSolelyPrevious} revoked.`,
    outcome.skippedRejected.length && `Rejected (${outcome.skippedRejected.length}): ${names(outcome.skippedRejected)}.`,
    outcome.skippedUnpublished.length && `Unpublished: ${names(outcome.skippedUnpublished)}.`
  ].filter(Boolean).join(" ");
}

/**
 * Apply the SEC-13 row rules for one offering to one student inside the
 * caller's transaction (callers hold the student + offering locks):
 * create / flip PENDING / revive REVOKED / skip APPROVED (reattributing
 * transfer-shared rows) / preserve REJECTED / skip unpublished.
 * `sharedFromRequestId` is the previous membership's granting request on
 * transfers: APPROVED rows attributed to it for subjects in both sections
 * are reattributed to the new request instead of being created anew.
 */
export async function grantOffering(
  tx: Tx,
  actor: Actor,
  studentId: string,
  offering: OfferingRef,
  sourceRequestId: string,
  outcome: GrantOutcome,
  sharedFromRequestId?: string | null
) {
  const title = offering.teacherName ? `${offering.title} (${offering.teacherName})` : offering.title;
  const existing = await tx.enrollment.findUnique({
    where: { studentId_subjectId: { studentId, subjectId: offering.id } }
  });
  if (!existing) {
    if (!offering.published) {
      outcome.skippedUnpublished.push({ subjectId: offering.id, title });
      return;
    }
    await tx.enrollment.create({
      data: {
        studentId,
        subjectId: offering.id,
        reviewStatus: "APPROVED",
        source: "SECTION_APPROVAL",
        sectionRequestId: sourceRequestId
      }
    });
    outcome.created += 1;
    await writeAuditEvent(tx, {
      actorId: actor.id, actorEmail: actor.email, action: "ENROLLMENT_APPROVED",
      targetId: studentId, subjectId: offering.id, subjectTitle: offering.title,
      before: { reviewStatus: null },
      after: { reviewStatus: "APPROVED", source: "SECTION_APPROVAL" }
    });
    return;
  }

  if (existing.reviewStatus === "APPROVED") {
    if (
      sharedFromRequestId
      && existing.source === "SECTION_APPROVAL"
      && existing.sectionRequestId === sharedFromRequestId
      && existing.sectionRequestId !== sourceRequestId
    ) {
      await tx.enrollment.update({
        where: { id: existing.id },
        data: { sectionRequestId: sourceRequestId }
      });
      outcome.sharedPreserved += 1;
    } else {
      outcome.alreadyApproved += 1;
    }
    return;
  }

  if (existing.reviewStatus === "REJECTED") {
    outcome.skippedRejected.push({ subjectId: offering.id, title });
    return;
  }

  // PENDING or REVOKED: grant only while the offering is published.
  if (!offering.published) {
    outcome.skippedUnpublished.push({ subjectId: offering.id, title });
    return;
  }
  const changed = await tx.enrollment.updateMany({
    where: { id: existing.id, reviewStatus: existing.reviewStatus },
    data: { reviewStatus: "APPROVED", source: "SECTION_APPROVAL", sectionRequestId: sourceRequestId }
  });
  if (!changed.count) throw new Error("This enrollment changed. Refresh before trying again.");
  if (existing.reviewStatus === "PENDING") outcome.flippedPending += 1;
  else outcome.revivedRevoked += 1;
  await writeAuditEvent(tx, {
    actorId: actor.id, actorEmail: actor.email, action: "ENROLLMENT_APPROVED",
    targetId: studentId, subjectId: offering.id, subjectTitle: offering.title,
    before: { reviewStatus: existing.reviewStatus },
    after: { reviewStatus: "APPROVED", source: "SECTION_APPROVAL" }
  });
}

/**
 * Revoke (APPROVED → REVOKED) every enrollment granted solely by the ended
 * membership's request (SEC-14). Legacy rows and other attributions are
 * untouched; rows are never deleted.
 */
export async function revokeAttributedEnrollments(
  tx: Tx,
  actor: Actor,
  studentId: string,
  endedRequestId: string,
  outcome: GrantOutcome
) {
  const rows = await tx.enrollment.findMany({
    where: {
      studentId,
      source: "SECTION_APPROVAL",
      sectionRequestId: endedRequestId,
      reviewStatus: "APPROVED"
    },
    include: { subject: { select: { title: true } } },
    orderBy: { subjectId: "asc" }
  });
  for (const row of rows) {
    const changed = await tx.enrollment.updateMany({
      where: { id: row.id, reviewStatus: "APPROVED" },
      data: { reviewStatus: "REVOKED" }
    });
    if (!changed.count) continue;
    outcome.revokedSolelyPrevious += 1;
    await writeAuditEvent(tx, {
      actorId: actor.id, actorEmail: actor.email, action: "ENROLLMENT_REVOKED",
      targetId: studentId, subjectId: row.subjectId, subjectTitle: row.subject.title,
      before: { reviewStatus: "APPROVED" },
      after: { reviewStatus: "REVOKED", source: "SECTION_APPROVAL" }
    });
  }
}
