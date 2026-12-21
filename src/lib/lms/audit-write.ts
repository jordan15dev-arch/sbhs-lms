import { Prisma, type AuditAction } from "@/generated/prisma/client";

export type AuditEventInput = {
  actorId: string;
  actorEmail: string;
  action: AuditAction;
  targetId?: string | null;
  targetEmail?: string | null;
  subjectId?: string | null;
  subjectTitle?: string | null;
  reason?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

/** Append the unified audit record inside the caller's transaction (ADR 0001 §5). */
export async function writeAuditEvent(tx: Prisma.TransactionClient, event: AuditEventInput) {
  await tx.auditEvent.create({
    data: {
      actorId: event.actorId,
      actor: event.actorEmail,
      action: event.action,
      targetId: event.targetId ?? null,
      target: event.targetEmail ?? null,
      subjectId: event.subjectId ?? null,
      subject: event.subjectTitle ?? null,
      reason: event.reason ?? null,
      ...(event.before !== undefined ? { before: event.before } : {}),
      ...(event.after !== undefined ? { after: event.after } : {})
    }
  });
}
