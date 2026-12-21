import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { writeAuditEvent } from "@/lib/lms/audit-write";

export { writeAuditEvent, type AuditEventInput } from "@/lib/lms/audit-write";
import { academicRoles, hasActiveAccount, type AppRole } from "@/lib/roles";
import { emptyGrantOutcome, grantOffering, grantOutcomeCounts, type GrantOutcome } from "@/lib/lms/enrollment-grants";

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

export async function requireAdminActor(tx: Tx, actorId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actorId} FOR SHARE`;
  const actor = await tx.user.findUnique({ where: { id: actorId } });
  if (!actor || !academicRoles(actor).includes("admin")) throw new Error("Administrator access required.");
  return actor;
}

export async function lockUser(tx: Tx, id: string) {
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

export async function requireEffectiveTeacher(tx: Tx, teacherId: string) {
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

/** Seed all three terms for a new offering (owner Option C decision). */
export async function seedOfferingTerms(tx: Tx, subjectId: string) {
  await tx.subjectTerm.createMany({
    data: (["PRELIM", "MIDTERM", "FINALS"] as const).map(term => ({ subjectId, term }))
  });
}

/**
 * Admin offering creation from a reusable definition (SEC-20): draft, one
 * effective teacher, title/description snapshotted from the definition.
 */
export async function createAdminSubject(
  db: PrismaClient,
  actorId: string,
  input: { subjectDefinitionId: string; teacherId: string; academicYear?: string | null }
) {
  if (!input.subjectDefinitionId) throw new Error("Choose a subject.");
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const teacher = await requireEffectiveTeacher(tx, input.teacherId);
    const definition = await tx.subjectDefinition.findUniqueOrThrow({
      where: { id: input.subjectDefinitionId }, include: { gradeLevel: true }
    });
    if (definition.gradeLevel.archivedAt) throw new Error("That grade level is archived.");
    const academicYear = input.academicYear?.trim() || null;
    if (academicYear && (!/^\d{4}-\d{4}$/.test(academicYear) ||
        Number(academicYear.slice(5)) !== Number(academicYear.slice(0, 4)) + 1)) {
      throw new Error("Academic year must look like 2026-2027.");
    }
    const subject = await tx.subject.create({
      data: {
        title: definition.title,
        description: definition.description,
        subjectDefinitionId: definition.id,
        teacherId: teacher.id,
        academicYear
      }
    });
    await seedOfferingTerms(tx, subject.id);
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SUBJECT_CREATED",
      targetId: teacher.id, targetEmail: teacher.email,
      subjectId: subject.id, subjectTitle: subject.title,
      after: {
        title: subject.title, gradeLevel: definition.gradeLevel.code,
        subjectDefinitionId: definition.id, teacherId: teacher.id,
        published: false, academicYear
      }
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

async function withSerializationRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt < 3 && error instanceof Prisma.PrismaClientKnownRequestError
        && (error.code === "P2034" || (error.code === "P2010" && /40001|40P01/.test(error.message)))) {
        continue;
      }
      throw error;
    }
  }
}

/**
 * Publish/unpublish an offering. No-op (and no audit) when already in that
 * state. Publishing requires an effective teacher and, for section-assigned
 * offerings, atomically enrolls the section's current members (SEC-21
 * enroll-on-publish) in the same transaction.
 */
export async function setSubjectPublished(
  db: PrismaClient,
  actorId: string,
  input: { subjectId: string; published: boolean }
): Promise<{ subject: Awaited<ReturnType<PrismaClient["subject"]["findUniqueOrThrow"]>>; sync: GrantOutcome | null }> {
  return withSerializationRetry(() => db.$transaction(async tx => {
    // Serialize roster discovery with assignment and membership changes.
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    // SEC-21 discovery before row locks so the global order stays
    // students (id order) -> section -> offering (SEC-10).
    let sectionId: string | null = null;
    if (input.published) {
      const join = await tx.sectionSubject.findFirst({
        where: { subjectId: input.subjectId, endedAt: null }, select: { sectionId: true }
      });
      if (join) {
        sectionId = join.sectionId;
        const members = await tx.studentSectionMembership.findMany({
          where: { sectionId: join.sectionId, endedAt: null },
          select: { studentId: true }, orderBy: { studentId: "asc" }
        });
        for (const member of members) await lockUser(tx, member.studentId);
        await tx.$queryRaw`SELECT id FROM "Section" WHERE id = ${join.sectionId} FOR SHARE`;
      }
    }
    await tx.$queryRaw`SELECT id FROM "Subject" WHERE id = ${input.subjectId} FOR UPDATE`;
    const subject = await tx.subject.findUniqueOrThrow({ where: { id: input.subjectId } });
    if (subject.published === input.published) return { subject, sync: null };
    let teacherNameForSync: string | undefined;
    // Publishing revalidates the assigned teacher is still effective (#11);
    // unpublishing is always allowed so a subject can be pulled from the catalogue.
    if (input.published) {
      if (!subject.teacherId) throw new Error("Assign a teacher before publishing this subject.");
      teacherNameForSync = (await requireEffectiveTeacher(tx, subject.teacherId)).name;
    }
    const updated = await tx.subject.update({
      where: { id: subject.id }, data: { published: input.published }
    });
    let sync: GrantOutcome | null = null;
    if (input.published && sectionId) {
      sync = emptyGrantOutcome();
      const memberships = await tx.studentSectionMembership.findMany({
        where: { sectionId, endedAt: null },
        select: { studentId: true, sourceRequestId: true },
        orderBy: { studentId: "asc" }
      });
      for (const membership of memberships) {
        await grantOffering(
          tx, actor, membership.studentId,
          { id: updated.id, title: updated.title, published: true, teacherName: teacherNameForSync },
          membership.sourceRequestId, sync
        );
      }
    }
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SUBJECT_PUBLISHED",
      subjectId: subject.id, subjectTitle: subject.title,
      before: { published: subject.published },
      after: { published: input.published, ...(sync ? grantOutcomeCounts(sync) : {}) }
    });
    return { subject: updated, sync };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }));
}

/**
 * Guarded-delete blockers (ADR 0001 §4, OPEN-4): any academic history blocks
 * deletion so cascades can never erase subjects, submissions, or grade
 * snapshots. Bare PENDING/REJECTED enrollments without progress do not block.
 */
export async function deleteBlockers(db: Db, targetId: string): Promise<string[]> {
  const [subjects, asStudent, asGrader, grades, finalized, progress, memberships] = await Promise.all([
    db.subject.count({ where: { teacherId: targetId } }),
    db.submission.count({ where: { studentId: targetId } }),
    db.submission.count({ where: { gradedById: targetId } }),
    db.termGrade.count({ where: { studentId: targetId } }),
    db.subjectTerm.count({ where: { finalizedById: targetId } }),
    db.enrollment.count({ where: { studentId: targetId, lessonProgress: { some: {} } } }),
    db.studentSectionMembership.count({ where: { studentId: targetId } })
  ]);
  const blockers: string[] = [];
  if (memberships) blockers.push("has section membership history");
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
