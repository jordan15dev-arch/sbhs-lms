import { Prisma, type AuditAction, type GradeLevel, type PrismaClient } from "@/generated/prisma/client";
import { academicRoles, hasActiveAccount, type AppRole } from "@/lib/roles";
import { isGradeLevelValue } from "@/lib/lms/grade-level";

export const MAX_AUDIT_REASON_LENGTH = 500;

/**
 * Serializes every administrator mutation that can remove the last active
 * administrator (domain transactions take it xact-scoped; the Better Auth
 * plugin bracket takes it session-scoped on a dedicated connection), so a
 * check-then-write guard cannot race a concurrent cross-demotion (ADR
 * 0001 §6). Finalization never takes this lock, so lock order against it
 * cannot deadlock.
 */
export const ADMIN_GUARD_LOCK_KEY = 918273645;

export async function lockAdminGuard(tx: Tx) {
  await tx.$executeRaw`SET LOCAL lock_timeout = '30s'`;
  await tx.$queryRaw`SELECT count(*)::int AS locked FROM (SELECT pg_advisory_xact_lock(${ADMIN_GUARD_LOCK_KEY}::bigint) AS locked) s`;
}

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;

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
export async function writeAuditEvent(tx: Db, event: AuditEventInput) {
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

/**
 * Lock every stored-admin row FOR SHARE and count those currently active
 * (verified, not banned). Locking closes the two-admins-demote-each-other
 * race a plain count cannot (ADR 0001 §6). Post-migration roles are single,
 * so the lock set is `role = 'admin'` exactly.
 */
export async function lockActiveAdmins(tx: Tx): Promise<number> {
  await tx.$queryRaw`SELECT id FROM "User" WHERE role = 'admin' FOR SHARE`;
  const admins = await tx.user.findMany({ where: { role: "admin" } });
  return admins.filter(user => academicRoles(user).includes("admin")).length;
}

async function requireAdminActor(tx: Tx, actorId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actorId} FOR SHARE`;
  const actor = await tx.user.findUnique({ where: { id: actorId } });
  if (!actor || !academicRoles(actor).includes("admin")) throw new Error("Administrator access required.");
  return actor;
}

async function lockUser(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
  return tx.user.findUniqueOrThrow({ where: { id } });
}

async function assertTeacherReassignable(tx: Tx, teacherId: string) {
  const owned = await tx.subject.count({ where: { teacherId } });
  if (owned) {
    throw new Error(
      `Reassign subjects first: this teacher still owns ${owned} subject${owned === 1 ? "" : "s"}.`);
  }
}

async function requireEffectiveTeacher(tx: Tx, teacherId: string) {
  // FOR SHARE serializes against a concurrent demotion/ban of this teacher
  // (finding #10): the eligibility read below then sees the committed state.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${teacherId} FOR SHARE`;
  const teacher = await tx.user.findUnique({ where: { id: teacherId } });
  if (!teacher || !academicRoles(teacher).includes("teacher")) {
    throw new Error("Subject teacher must be an approved teacher.");
  }
  return teacher;
}

type LockedUser = Awaited<ReturnType<typeof lockUser>>;

/** ADR 0001 §6: no actor exists to audit the first grant. */
export async function bootstrapFirstAdmin(db: PrismaClient, email: string) {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    if (await tx.user.count({ where: { role: "admin" } })) {
      throw new Error("An Administrator already exists. Use Administration → Users.");
    }
    const candidate = await tx.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const target = await lockUser(tx, candidate.id);
    if (target.email !== email || !hasActiveAccount(target)) {
      throw new Error("Bootstrap requires a verified account without an active ban.");
    }
    await assertTeacherReassignable(tx, target.id);
    await tx.user.update({ where: { id: target.id }, data: { role: "admin", teacherReview: null } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/**
 * Shared role transition inside an already-locked transaction. Caller must
 * hold the admin-guard advisory lock and the target row lock, and must have
 * resolved the actor first — lock order is load-bearing (ADR 0001 §6).
 * Granting `teacher` approves the review; any other role clears it.
 */
async function applyRoleTransition(
  tx: Tx,
  actor: Awaited<ReturnType<typeof requireAdminActor>>,
  target: LockedUser,
  input: { role: AppRole; expectedRole: string | null; reason: string | null }
) {
  const activeAdmins = await lockActiveAdmins(tx);
  if (academicRoles(target).includes("admin") && input.role !== "admin" && activeAdmins <= 1) {
    throw new Error("Cannot demote the last active administrator.");
  }
  if (actor.id === target.id) throw new Error("You cannot change your own role.");
  // Stored-state check (finding #3): academicRoles() is [] for banned/unverified
  // teachers, which must not skip the reassign-first block.
  if (input.role !== "teacher") {
    await assertTeacherReassignable(tx, target.id);
  }
  const teacherReview = input.role === "teacher" ? "APPROVED" : null;
  const changed = await tx.user.updateMany({
    where: { id: target.id, role: input.expectedRole },
    data: { role: input.role, teacherReview }
  });
  if (!changed.count) throw new Error("This account changed. Refresh before changing its role again.");
  await writeAuditEvent(tx, {
    actorId: actor.id, actorEmail: actor.email, action: "ROLE_CHANGED",
    targetId: target.id, targetEmail: target.email, reason: input.reason,
    before: { role: target.role, teacherReview: target.teacherReview },
    after: { role: input.role, teacherReview }
  });
  return teacherReview;
}

/**
 * The one audited path for role grants/changes (ADR 0001 §3), used by both
 * the Users screen and any future caller. Granting `teacher` also approves
 * the teacher review in the same transaction; any other role clears it.
 */
export async function changeUserRole(
  db: PrismaClient,
  actorId: string,
  input: { targetId: string; role: AppRole; expectedRole: string | null; reason?: string | null }
) {
  const reason = input.reason?.trim() || null;
  if (reason && reason.length > MAX_AUDIT_REASON_LENGTH) throw new Error("Reason is too long.");
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const target = await lockUser(tx, input.targetId);
    await applyRoleTransition(tx, actor, target, { ...input, reason });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/** Additional user fields an administrator may set through the combined save. */
export const PROFILE_ADDITIONAL_FIELDS = ["username", "displayUsername"] as const;

export function hasOnlyProfileFields(input: unknown) {
  const allowed = ["targetId", "expectedRole", "desiredRole", "name", "email", "emailVerified", "additionalFields", "reason"];
  return !!input && typeof input === "object" && !Array.isArray(input)
    && Object.keys(input).every(key => allowed.includes(key));
}

export type AdminUserProfileInput = {
  targetId: string;
  /** Stored role snapshot for the optimistic stale-form guard (role changes only). */
  expectedRole: string | null;
  /** Omit for a profile-only save; when present, routed through applyRoleTransition. */
  desiredRole?: AppRole;
  name?: string;
  email?: string;
  emailVerified?: boolean;
  additionalFields?: Partial<Record<(typeof PROFILE_ADDITIONAL_FIELDS)[number], string | null>>;
  reason?: string | null;
};

/**
 * Atomic profile (+ optional role) save for the Users inspector. Profile
 * fields, the role transition (same guards as changeUserRole), and their
 * audit records commit together or not at all — a refused role change can
 * no longer half-apply profile edits, and a failing profile write (e.g.
 * duplicate email) rolls the role change back too. A save that changes
 * nothing writes no audit event.
 */
export async function updateAdminUserProfile(
  db: PrismaClient,
  actorId: string,
  input: AdminUserProfileInput
) {
  if (!hasOnlyProfileFields(input)) throw new Error("Unknown profile field.");
  if (input.emailVerified !== undefined && typeof input.emailVerified !== "boolean") {
    throw new Error("Invalid verification setting.");
  }
  const reason = input.reason?.trim() || null;
  if (reason && reason.length > MAX_AUDIT_REASON_LENGTH) throw new Error("Reason is too long.");
  for (const key of Object.keys(input.additionalFields ?? {})) {
    if (!(PROFILE_ADDITIONAL_FIELDS as readonly string[]).includes(key)) {
      throw new Error("Unknown profile field.");
    }
  }
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const target = await lockUser(tx, input.targetId);

    let roleChanged = false;
    if (input.desiredRole !== undefined) {
      await applyRoleTransition(tx, actor, target, {
        role: input.desiredRole, expectedRole: input.expectedRole, reason,
      });
      roleChanged = true;
    }

    const data: Prisma.UserUpdateInput = {};
    const before: Record<string, string | boolean | null> = {};
    const after: Record<string, string | boolean | null> = {};
    const email = input.email?.trim().toLowerCase();
    if (input.name !== undefined && input.name !== target.name) {
      data.name = input.name; before.name = target.name; after.name = input.name;
    }
    if (email !== undefined && email !== target.email) {
      data.email = email; before.email = target.email; after.email = email;
    }
    if (input.emailVerified !== undefined && input.emailVerified !== target.emailVerified) {
      if (!input.emailVerified && (input.desiredRole ?? target.role) === "admin"
        && academicRoles(target).includes("admin") && await lockActiveAdmins(tx) <= 1) {
        throw new Error("Cannot deactivate the last active administrator.");
      }
      data.emailVerified = input.emailVerified;
      before.emailVerified = target.emailVerified; after.emailVerified = input.emailVerified;
    }
    for (const [key, value] of Object.entries(input.additionalFields ?? {})) {
      const field = key as (typeof PROFILE_ADDITIONAL_FIELDS)[number];
      const current = target[field] ?? null;
      if (value !== current) {
        data[field] = value; before[field] = current; after[field] = value;
      }
    }
    const profileChanged = Object.keys(before).length > 0;
    if (profileChanged) {
      await tx.user.update({ where: { id: target.id }, data });
      await writeAuditEvent(tx, {
        actorId, actorEmail: actor.email, action: "USER_UPDATED",
        targetId: target.id, targetEmail: email ?? target.email,
        ...(reason ? { reason } : {}), before, after,
      });
    }
    return { profileChanged, roleChanged };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/** Admin subject creation (ADR 0001 §1, OPEN-2): draft, one approved teacher. */
export async function createAdminSubject(
  db: PrismaClient,
  actorId: string,
  input: { title: string; description?: string | null; gradeLevel: string; teacherId: string }
) {
  const title = input.title.trim();
  if (!title) throw new Error("Subject title is required.");
  if (!isGradeLevelValue(input.gradeLevel)) throw new Error("Invalid grade level.");
  const description = input.description?.trim() || null;
  return db.$transaction(async tx => {
    const actor = await requireAdminActor(tx, actorId);
    const teacher = await requireEffectiveTeacher(tx, input.teacherId);
    const subject = await tx.subject.create({
      data: { title, description, gradeLevel: input.gradeLevel as GradeLevel, teacherId: teacher.id }
    });
    // Seed all three terms transactionally (owner Option C decision) so
    // oversight reads never need lazy backfill writes.
    await tx.subjectTerm.createMany({
      data: (["PRELIM", "MIDTERM", "FINALS"] as const).map(term => ({ subjectId: subject.id, term }))
    });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SUBJECT_CREATED",
      targetId: teacher.id, targetEmail: teacher.email,
      subjectId: subject.id, subjectTitle: subject.title,
      after: { title: subject.title, gradeLevel: subject.gradeLevel, teacherId: teacher.id, published: false }
    });
    return subject;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/** Reassign a subject to another approved teacher (enables reassign-first). */
export async function reassignSubjectTeacher(
  db: PrismaClient,
  actorId: string,
  input: { subjectId: string; teacherId: string }
) {
  return db.$transaction(async tx => {
    const actor = await requireAdminActor(tx, actorId);
    await tx.$queryRaw`SELECT id FROM "Subject" WHERE id = ${input.subjectId} FOR UPDATE`;
    const subject = await tx.subject.findUniqueOrThrow({ where: { id: input.subjectId } });
    const teacher = await requireEffectiveTeacher(tx, input.teacherId);
    if (subject.teacherId === teacher.id) return subject;
    const updated = await tx.subject.update({
      where: { id: subject.id }, data: { teacherId: teacher.id }
    });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SUBJECT_TEACHER_REASSIGNED",
      targetId: teacher.id, targetEmail: teacher.email,
      subjectId: subject.id, subjectTitle: subject.title,
      before: { teacherId: subject.teacherId }, after: { teacherId: teacher.id }
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/** Publish/unpublish a subject. No-op (and no audit) when already in that state. */
export async function setSubjectPublished(
  db: PrismaClient,
  actorId: string,
  input: { subjectId: string; published: boolean }
) {
  return db.$transaction(async tx => {
    const actor = await requireAdminActor(tx, actorId);
    await tx.$queryRaw`SELECT id FROM "Subject" WHERE id = ${input.subjectId} FOR UPDATE`;
    const subject = await tx.subject.findUniqueOrThrow({ where: { id: input.subjectId } });
    if (subject.published === input.published) return subject;
    // Publishing revalidates the assigned teacher is still effective (#11);
    // unpublishing is always allowed so a subject can be pulled from the catalogue.
    if (input.published) await requireEffectiveTeacher(tx, subject.teacherId);
    const updated = await tx.subject.update({
      where: { id: subject.id }, data: { published: input.published }
    });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SUBJECT_PUBLISHED",
      subjectId: subject.id, subjectTitle: subject.title,
      before: { published: subject.published }, after: { published: input.published }
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/**
 * Guarded-delete blockers (ADR 0001 §4, OPEN-4): any academic history blocks
 * deletion so cascades can never erase subjects, submissions, or grade
 * snapshots. Bare PENDING/REJECTED enrollments without progress do not block.
 */
export async function deleteBlockers(db: Db, targetId: string): Promise<string[]> {
  const [subjects, asStudent, asGrader, grades, finalized, progress] = await Promise.all([
    db.subject.count({ where: { teacherId: targetId } }),
    db.submission.count({ where: { studentId: targetId } }),
    db.submission.count({ where: { gradedById: targetId } }),
    db.termGrade.count({ where: { studentId: targetId } }),
    db.subjectTerm.count({ where: { finalizedById: targetId } }),
    db.enrollment.count({ where: { studentId: targetId, lessonProgress: { some: {} } } })
  ]);
  const blockers: string[] = [];
  if (subjects) blockers.push(`owns ${subjects} subject${subjects === 1 ? "" : "s"} as teacher`);
  if (asStudent) blockers.push(`has ${asStudent} submission${asStudent === 1 ? "" : "s"}`);
  if (asGrader) blockers.push(`graded ${asGrader} submission${asGrader === 1 ? "" : "s"}`);
  if (grades) blockers.push(`has ${grades} final grade snapshot${grades === 1 ? "" : "s"}`);
  if (finalized) blockers.push(`finalized ${finalized} term${finalized === 1 ? "" : "s"}`);
  if (progress) blockers.push(`has learning progress in ${progress} enrollment${progress === 1 ? "" : "s"}`);
  return blockers;
}

export async function assertDeletable(db: Db, targetId: string) {
  const blockers = await deleteBlockers(db, targetId);
  if (blockers.length) {
    throw new Error(
      `This account cannot be deleted yet: it ${blockers.join("; ")}. Ban the account instead.`);
  }
}
