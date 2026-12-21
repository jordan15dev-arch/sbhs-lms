import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  lockAdminGuard,
  lockUser,
  requireAdminActor,
  requireEffectiveTeacher,
  seedOfferingTerms,
  MAX_AUDIT_REASON_LENGTH
} from "@/lib/lms/admin-domain";
import { writeAuditEvent } from "@/lib/lms/audit-write";
import {
  emptyGrantOutcome,
  grantOffering,
  grantOutcomeCounts,
  revokeAttributedEnrollments,
  type GrantOutcome
} from "@/lib/lms/enrollment-grants";
import { academicRoles } from "@/lib/roles";

type Tx = Prisma.TransactionClient;

export type SectionOutcome = GrantOutcome;

function validateAcademicYear(value: string): string {
  const year = value.trim();
  const match = /^(\d{4})-(\d{4})$/.exec(year);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) {
    throw new Error("Academic year must look like 2026-2027.");
  }
  return year;
}

function validateSectionName(value: string): string {
  const name = value.trim();
  if (!name) throw new Error("Section name is required.");
  if (name.length > 60) throw new Error("Section name is too long.");
  return name;
}

function validateReason(reason: string | null | undefined): string | null {
  const trimmed = reason?.trim() || null;
  if (trimmed && trimmed.length > MAX_AUDIT_REASON_LENGTH) throw new Error("Reason is too long.");
  return trimmed;
}

async function lockGrade(tx: Tx, gradeLevelId: string) {
  await tx.$queryRaw`SELECT id FROM "GradeLevel" WHERE id = ${gradeLevelId} FOR SHARE`;
  return tx.gradeLevel.findUniqueOrThrow({ where: { id: gradeLevelId } });
}

async function lockSection(tx: Tx, sectionId: string) {
  await tx.$queryRaw`SELECT id FROM "Section" WHERE id = ${sectionId} FOR SHARE`;
  return tx.section.findUniqueOrThrow({ where: { id: sectionId }, include: { gradeLevel: true } });
}

async function lockSubjectsNoKeyUpdate(tx: Tx, subjectIds: string[]) {
  for (const subjectId of [...new Set(subjectIds)].sort()) {
    await tx.$queryRaw`SELECT id FROM "Subject" WHERE id = ${subjectId} FOR NO KEY UPDATE`;
  }
}

// ---------------------------------------------------------------------------
// Grade levels (SEC-18)
// ---------------------------------------------------------------------------

export async function createGradeLevel(
  db: PrismaClient,
  actorId: string,
  input: { code: string; name: string; sortOrder?: number }
) {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  if (!/^[A-Z][A-Z0-9_]*$/.test(code)) throw new Error("Grade code must be letters, digits, or underscores.");
  if (!name) throw new Error("Grade name is required.");
  if (name.length > 60) throw new Error("Grade name is too long.");
  const sortOrder = Number.isInteger(input.sortOrder) ? (input.sortOrder as number) : 0;
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    if (await tx.gradeLevel.findUnique({ where: { code } })) {
      throw new Error("A grade level with that code already exists.");
    }
    const grade = await tx.gradeLevel.create({ data: { code, name, sortOrder } });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "GRADE_LEVEL_CREATED",
      targetId: grade.id,
      after: { title: grade.name, gradeLevel: grade.code, sortOrder: grade.sortOrder }
    });
    return grade;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function updateGradeLevel(
  db: PrismaClient,
  actorId: string,
  gradeLevelId: string,
  input: { name?: string; sortOrder?: number }
) {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    await tx.$queryRaw`SELECT id FROM "GradeLevel" WHERE id = ${gradeLevelId} FOR UPDATE`;
    const grade = await tx.gradeLevel.findUniqueOrThrow({ where: { id: gradeLevelId } });
    const before = { title: grade.name, sortOrder: grade.sortOrder };
    const data: { name?: string; sortOrder?: number } = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name || name.length > 60) throw new Error("Grade name is required.");
      data.name = name;
    }
    if (input.sortOrder !== undefined) {
      if (!Number.isInteger(input.sortOrder)) throw new Error("Grade order must be a whole number.");
      data.sortOrder = input.sortOrder;
    }
    if (!Object.keys(data).length) return grade;
    const updated = await tx.gradeLevel.update({ where: { id: grade.id }, data });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "GRADE_LEVEL_UPDATED",
      targetId: grade.id, before,
      after: { title: updated.name, sortOrder: updated.sortOrder }
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function archiveGradeLevel(db: PrismaClient, actorId: string, gradeLevelId: string) {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    await tx.$queryRaw`SELECT id FROM "GradeLevel" WHERE id = ${gradeLevelId} FOR UPDATE`;
    const grade = await tx.gradeLevel.findUniqueOrThrow({ where: { id: gradeLevelId } });
    if (grade.archivedAt) return grade;
    const [sections, definitions] = await Promise.all([
      tx.section.count({ where: { gradeLevelId, archivedAt: null } }),
      tx.subjectDefinition.count({ where: { gradeLevelId } })
    ]);
    if (sections || definitions) {
      throw new Error("Archive or reassign its sections and subjects first: this grade level is still in use.");
    }
    const updated = await tx.gradeLevel.update({ where: { id: grade.id }, data: { archivedAt: new Date() } });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "GRADE_LEVEL_ARCHIVED",
      targetId: grade.id,
      before: { title: grade.name, gradeLevel: grade.code },
      after: { title: updated.name, gradeLevel: updated.code, archivedAt: updated.archivedAt?.toISOString() ?? null }
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

// ---------------------------------------------------------------------------
// Subject definitions (SEC-20) and grade templates (SEC-19)
// ---------------------------------------------------------------------------

export async function createSubjectDefinition(
  db: PrismaClient,
  actorId: string,
  input: { title: string; description?: string | null; gradeLevelId: string }
) {
  const title = input.title.trim();
  if (!title) throw new Error("Subject title is required.");
  if (title.length > 200) throw new Error("Subject title is too long.");
  const description = input.description?.trim() || null;
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const grade = await lockGrade(tx, input.gradeLevelId);
    if (grade.archivedAt) throw new Error("That grade level is archived.");
    const definition = await tx.subjectDefinition.create({
      data: { title, description, gradeLevelId: grade.id, createdById: actor.id }
    });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SUBJECT_DEFINITION_CREATED",
      targetId: definition.id,
      after: { title, gradeLevel: grade.code, gradeLevelId: grade.id }
    });
    return definition;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function updateSubjectDefinition(
  db: PrismaClient,
  actorId: string,
  definitionId: string,
  input: { title?: string; description?: string | null; gradeLevelId?: string }
) {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    await tx.$queryRaw`SELECT id FROM "SubjectDefinition" WHERE id = ${definitionId} FOR UPDATE`;
    const definition = await tx.subjectDefinition.findUniqueOrThrow({
      where: { id: definitionId }, include: { gradeLevel: true }
    });
    const data: { title?: string; description?: string | null; gradeLevelId?: string } = {};
    let gradeCode = definition.gradeLevel.code;
    if (input.title !== undefined) {
      const title = input.title.trim();
      if (!title || title.length > 200) throw new Error("Subject title is required.");
      data.title = title;
    }
    if (input.description !== undefined) data.description = input.description?.trim() || null;
    if (input.gradeLevelId !== undefined && input.gradeLevelId !== definition.gradeLevelId) {
      const offerings = await tx.subject.count({ where: { subjectDefinitionId: definitionId } });
      if (offerings) throw new Error("This subject already has offerings; its grade level cannot change.");
      if (await tx.gradeSubjectTemplate.findFirst({ where: { subjectDefinitionId: definitionId, endedAt: null } })) {
        throw new Error("Remove this subject from its grade template before changing grades.");
      }
      const grade = await lockGrade(tx, input.gradeLevelId);
      if (grade.archivedAt) throw new Error("That grade level is archived.");
      data.gradeLevelId = grade.id;
      gradeCode = grade.code;
    }
    if (!Object.keys(data).length) return definition;
    const updated = await tx.subjectDefinition.update({ where: { id: definitionId }, data });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SUBJECT_DEFINITION_UPDATED",
      targetId: definitionId,
      before: { title: definition.title, gradeLevel: definition.gradeLevel.code },
      after: { title: updated.title, gradeLevel: gradeCode }
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/**
 * Replace a grade's default-subject template (SEC-19). Affects future
 * section provisioning only — existing sections are never modified.
 */
export async function setGradeTemplate(
  db: PrismaClient,
  actorId: string,
  gradeLevelId: string,
  definitionIds: string[]
) {
  const wanted = [...new Set(definitionIds)];
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const grade = await lockGrade(tx, gradeLevelId);
    if (grade.archivedAt) throw new Error("That grade level is archived.");
    const definitions = wanted.length
      ? await tx.subjectDefinition.findMany({ where: { id: { in: wanted } }, select: { id: true, title: true, gradeLevelId: true } })
      : [];
    if (definitions.length !== wanted.length) throw new Error("Unknown subject in the template.");
    const mismatched = definitions.find(row => row.gradeLevelId !== gradeLevelId);
    if (mismatched) throw new Error(`"${mismatched.title}" belongs to another grade level.`);
    const active = await tx.gradeSubjectTemplate.findMany({
      where: { gradeLevelId, endedAt: null }, select: { id: true, subjectDefinitionId: true }
    });
    const activeIds = new Set(active.map(row => row.subjectDefinitionId));
    const removed = active.filter(row => !wanted.includes(row.subjectDefinitionId));
    const added = wanted.filter(id => !activeIds.has(id));
    const now = new Date();
    if (removed.length) {
      await tx.gradeSubjectTemplate.updateMany({
        where: { id: { in: removed.map(row => row.id) }, endedAt: null },
        data: { endedAt: now }
      });
    }
    for (const definitionId of added) {
      await tx.gradeSubjectTemplate.create({
        data: { gradeLevelId, subjectDefinitionId: definitionId, assignedById: actor.id }
      });
    }
    if (added.length || removed.length) {
      await writeAuditEvent(tx, {
        actorId, actorEmail: actor.email, action: "GRADE_TEMPLATE_UPDATED",
        targetId: gradeLevelId,
        before: { gradeLevel: grade.code, addedCount: 0, removedCount: 0 },
        after: {
          gradeLevel: grade.code, gradeLevelId,
          addedCount: added.length, removedCount: removed.length,
          addedIds: added, removedIds: removed.map(row => row.subjectDefinitionId)
        }
      });
    }
    return { added, removed: removed.map(row => row.subjectDefinitionId) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

// ---------------------------------------------------------------------------
// Sections + provisioning (SEC-01/02/19)
// ---------------------------------------------------------------------------

async function assertSectionNameFree(
  tx: Tx,
  gradeLevelId: string,
  academicYear: string,
  name: string,
  excludeId?: string
) {
  const clash = await tx.section.findFirst({
    where: {
      gradeLevelId, academicYear, archivedAt: null,
      name: { equals: name, mode: "insensitive" },
      ...(excludeId ? { id: { not: excludeId } } : {})
    },
    select: { id: true }
  });
  if (clash) throw new Error("A section with that name already exists for this grade and year.");
}

export async function createSection(
  db: PrismaClient,
  actorId: string,
  input: { name: string; gradeLevelId: string; academicYear: string }
) {
  const name = validateSectionName(input.name);
  const academicYear = validateAcademicYear(input.academicYear);
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const grade = await lockGrade(tx, input.gradeLevelId);
    if (grade.archivedAt) throw new Error("That grade level is archived.");
    await assertSectionNameFree(tx, grade.id, academicYear, name);
    const section = await tx.section.create({
      data: { name, gradeLevelId: grade.id, academicYear, createdById: actor.id }
    });
    // SEC-19 provisioning: snapshot the grade template as draft offerings.
    const template = await tx.gradeSubjectTemplate.findMany({
      where: { gradeLevelId: grade.id, endedAt: null },
      include: { subjectDefinition: true },
      orderBy: { subjectDefinitionId: "asc" }
    });
    const provisionedSubjectIds: string[] = [];
    for (const row of template) {
      const definition = row.subjectDefinition;
      const subject = await tx.subject.create({
        data: {
          title: definition.title,
          description: definition.description,
          subjectDefinitionId: definition.id,
          teacherId: null,
          published: false,
          academicYear
        }
      });
      await seedOfferingTerms(tx, subject.id);
      await tx.sectionSubject.create({
        data: {
          sectionId: section.id,
          subjectId: subject.id,
          subjectDefinitionId: definition.id,
          assignedById: actor.id
        }
      });
      provisionedSubjectIds.push(subject.id);
      await writeAuditEvent(tx, {
        actorId, actorEmail: actor.email, action: "SUBJECT_CREATED",
        targetId: null, subjectId: subject.id, subjectTitle: subject.title,
        after: {
          title: subject.title, gradeLevel: grade.code, subjectDefinitionId: definition.id,
          teacherId: null, published: false, academicYear, sectionId: section.id
        }
      });
    }
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_CREATED",
      targetId: section.id,
      after: {
        title: name, gradeLevel: grade.code, gradeLevelId: grade.id, academicYear,
        provisionedCount: provisionedSubjectIds.length,
        provisionedDefinitionIds: template.map(row => row.subjectDefinitionId)
      }
    });
    return { section, provisionedSubjectIds };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function updateSection(
  db: PrismaClient,
  actorId: string,
  sectionId: string,
  input: { name?: string; gradeLevelId?: string; academicYear?: string }
) {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    await tx.$queryRaw`SELECT id FROM "Section" WHERE id = ${sectionId} FOR UPDATE`;
    const section = await tx.section.findUniqueOrThrow({
      where: { id: sectionId }, include: { gradeLevel: true }
    });
    const identityChange = (input.gradeLevelId !== undefined && input.gradeLevelId !== section.gradeLevelId)
      || (input.academicYear !== undefined && validateAcademicYear(input.academicYear) !== section.academicYear);
    if (identityChange) {
      const [members, assignments] = await Promise.all([
        tx.studentSectionMembership.count({ where: { sectionId } }),
        tx.sectionSubject.count({ where: { sectionId, endedAt: null } })
      ]);
      if (members || assignments) {
        throw new Error("Grade and academic year can only change before members or subjects are assigned.");
      }
    }
    const data: { name?: string; gradeLevelId?: string; academicYear?: string } = {};
    let gradeCode = section.gradeLevel.code;
    if (input.name !== undefined) data.name = validateSectionName(input.name);
    if (input.gradeLevelId !== undefined && input.gradeLevelId !== section.gradeLevelId) {
      const grade = await lockGrade(tx, input.gradeLevelId);
      if (grade.archivedAt) throw new Error("That grade level is archived.");
      data.gradeLevelId = grade.id;
      gradeCode = grade.code;
    }
    if (input.academicYear !== undefined) data.academicYear = validateAcademicYear(input.academicYear);
    if (data.name !== undefined || data.gradeLevelId !== undefined || data.academicYear !== undefined) {
      await assertSectionNameFree(
        tx, data.gradeLevelId ?? section.gradeLevelId, data.academicYear ?? section.academicYear,
        data.name ?? section.name, sectionId
      );
    }
    if (!Object.keys(data).length) return section;
    const updated = await tx.section.update({ where: { id: sectionId }, data });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_UPDATED",
      targetId: sectionId,
      before: { title: section.name, gradeLevel: section.gradeLevel.code, academicYear: section.academicYear },
      after: { title: updated.name, gradeLevel: gradeCode, academicYear: updated.academicYear }
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function archiveSection(db: PrismaClient, actorId: string, sectionId: string) {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    await tx.$queryRaw`SELECT id FROM "Section" WHERE id = ${sectionId} FOR UPDATE`;
    const section = await tx.section.findUniqueOrThrow({
      where: { id: sectionId }, include: { gradeLevel: true }
    });
    if (section.archivedAt) return section;
    const members = await tx.studentSectionMembership.count({ where: { sectionId, endedAt: null } });
    if (members) throw new Error("Transfer or unassign members before archiving this section.");
    if (await tx.sectionEnrollmentRequest.findFirst({ where: { sectionId, reviewStatus: "PENDING" } })) {
      throw new Error("Review pending section requests before archiving this section.");
    }
    const updated = await tx.section.update({ where: { id: sectionId }, data: { archivedAt: new Date() } });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_ARCHIVED",
      targetId: sectionId,
      before: { title: section.name, gradeLevel: section.gradeLevel.code, academicYear: section.academicYear },
      after: { title: updated.name, gradeLevel: section.gradeLevel.code, academicYear: updated.academicYear }
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

// ---------------------------------------------------------------------------
// Section offerings (SEC-11)
// ---------------------------------------------------------------------------

export async function assignOfferingToSection(
  db: PrismaClient,
  actorId: string,
  input: { sectionId: string; subjectId: string }
): Promise<SectionOutcome> {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const members = await tx.studentSectionMembership.findMany({
      where: { sectionId: input.sectionId, endedAt: null },
      select: { studentId: true, sourceRequestId: true },
      orderBy: { studentId: "asc" }
    });
    for (const member of members) await lockUser(tx, member.studentId);
    const section = await lockSection(tx, input.sectionId);
    if (section.archivedAt) throw new Error("That section is archived.");
    await lockSubjectsNoKeyUpdate(tx, [input.subjectId]);
    const subject = await tx.subject.findUniqueOrThrow({
      where: { id: input.subjectId }, include: { subjectDefinition: true, teacher: { select: { name: true } } }
    });
    if (!subject.published) throw new Error("Publish the subject before assigning it to a section.");
    if (subject.subjectDefinition.gradeLevelId !== section.gradeLevelId) {
      throw new Error("That subject belongs to another grade level.");
    }
    const [activeForSubject, activeForDefinition] = await Promise.all([
      tx.sectionSubject.findFirst({ where: { subjectId: subject.id, endedAt: null }, select: { id: true } }),
      tx.sectionSubject.findFirst({
        where: { sectionId: section.id, subjectDefinitionId: subject.subjectDefinitionId, endedAt: null },
        select: { id: true }
      })
    ]);
    if (activeForSubject) throw new Error("That subject offering already belongs to a section.");
    if (activeForDefinition) throw new Error("This section already has an offering of that subject.");
    await tx.sectionSubject.create({
      data: {
        sectionId: section.id,
        subjectId: subject.id,
        subjectDefinitionId: subject.subjectDefinitionId,
        assignedById: actor.id
      }
    });
    const outcome = emptyGrantOutcome();
    for (const member of members) {
      await grantOffering(
        tx, actor, member.studentId,
        { id: subject.id, title: subject.title, published: subject.published, teacherName: subject.teacher?.name },
        member.sourceRequestId, outcome
      );
    }
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_SUBJECT_ASSIGNED",
      subjectId: subject.id, subjectTitle: subject.title,
      after: {
        sectionId: section.id, sectionName: section.name, gradeLevel: section.gradeLevel.code,
        ...grantOutcomeCounts(outcome),
        skippedRejectedTitles: outcome.skippedRejected.map(row => row.title),
        skippedUnpublishedTitles: outcome.skippedUnpublished.map(row => row.title)
      }
    });
    return outcome;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function removeOfferingFromSection(
  db: PrismaClient,
  actorId: string,
  input: { sectionId: string; subjectId: string }
) {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const section = await lockSection(tx, input.sectionId);
    await lockSubjectsNoKeyUpdate(tx, [input.subjectId]);
    const assignment = await tx.sectionSubject.findFirst({
      where: { sectionId: input.sectionId, subjectId: input.subjectId, endedAt: null }
    });
    if (!assignment) throw new Error("That subject is not assigned to this section.");
    const subject = await tx.subject.findUniqueOrThrow({ where: { id: input.subjectId } });
    const changed = await tx.sectionSubject.updateMany({
      where: { id: assignment.id, endedAt: null }, data: { endedAt: new Date() }
    });
    if (!changed.count) throw new Error("That assignment changed. Refresh and try again.");
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_SUBJECT_REMOVED",
      subjectId: subject.id, subjectTitle: subject.title,
      before: { sectionId: section.id, sectionName: section.name },
      after: { sectionId: null }
    });
    return subject;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/** Create a draft offering directly for a section (SEC-11 manual path). */
export async function createOfferingForSection(
  db: PrismaClient,
  actorId: string,
  input: { sectionId: string; subjectDefinitionId: string; teacherId?: string | null }
) {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const section = await lockSection(tx, input.sectionId);
    if (section.archivedAt) throw new Error("That section is archived.");
    const definition = await tx.subjectDefinition.findUniqueOrThrow({
      where: { id: input.subjectDefinitionId }, include: { gradeLevel: true }
    });
    if (definition.gradeLevelId !== section.gradeLevelId) {
      throw new Error("That subject belongs to another grade level.");
    }
    const dupe = await tx.sectionSubject.findFirst({
      where: { sectionId: section.id, subjectDefinitionId: definition.id, endedAt: null },
      select: { id: true }
    });
    if (dupe) throw new Error("This section already has an offering of that subject.");
    const teacher = input.teacherId ? await requireEffectiveTeacher(tx, input.teacherId) : null;
    const subject = await tx.subject.create({
      data: {
        title: definition.title,
        description: definition.description,
        subjectDefinitionId: definition.id,
        teacherId: teacher?.id ?? null,
        published: false,
        academicYear: section.academicYear
      }
    });
    await seedOfferingTerms(tx, subject.id);
    await tx.sectionSubject.create({
      data: {
        sectionId: section.id,
        subjectId: subject.id,
        subjectDefinitionId: definition.id,
        assignedById: actor.id
      }
    });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SUBJECT_CREATED",
      targetId: teacher?.id ?? null, targetEmail: teacher?.email ?? null,
      subjectId: subject.id, subjectTitle: subject.title,
      after: {
        title: subject.title, gradeLevel: definition.gradeLevel.code,
        subjectDefinitionId: definition.id, teacherId: teacher?.id ?? null,
        published: false, academicYear: section.academicYear, sectionId: section.id
      }
    });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_SUBJECT_ASSIGNED",
      subjectId: subject.id, subjectTitle: subject.title,
      after: { sectionId: section.id, sectionName: section.name, gradeLevel: section.gradeLevel.code, ...grantOutcomeCounts(emptyGrantOutcome()) }
    });
    return subject;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

// ---------------------------------------------------------------------------
// Student requests + administrator decisions (SEC-12/13/14/16, SEC-05)
// ---------------------------------------------------------------------------

export async function requestSectionEnrollment(db: PrismaClient, studentId: string, sectionId: string) {
  return db.$transaction(async tx => {
    const student = await lockUser(tx, studentId);
    if (student.role !== "student" || !academicRoles(student).includes("student")) {
      throw new Error("Only student accounts can request a section.");
    }
    const section = await lockSection(tx, sectionId);
    if (section.archivedAt) throw new Error("That section is archived.");
    const active = await tx.studentSectionMembership.findFirst({
      where: { studentId, endedAt: null }
    });
    if (active && active.sectionId === sectionId) {
      return { kind: "already-member" as const, membership: active };
    }
    const pending = await tx.sectionEnrollmentRequest.findFirst({
      where: { studentId, reviewStatus: "PENDING" }
    });
    if (pending) {
      throw new Error("You already have a pending section request. Wait for a decision first.");
    }
    const rejected = await tx.sectionEnrollmentRequest.findFirst({
      where: { studentId, sectionId, reviewStatus: "REJECTED" },
      orderBy: { requestedAt: "desc" }
    });
    if (rejected) {
      const requestedAt = new Date(Math.max(Date.now(), rejected.requestedAt.getTime() + 1));
      const changed = await tx.sectionEnrollmentRequest.updateMany({
        where: { id: rejected.id, reviewStatus: "REJECTED" },
        data: { reviewStatus: "PENDING", requestedAt, decidedAt: null }
      });
      if (!changed.count) throw new Error("That request changed. Refresh and try again.");
      return { kind: "re-requested" as const, requestId: rejected.id, requestedAt };
    }
    const request = await tx.sectionEnrollmentRequest.create({
      data: { studentId, sectionId }
    });
    return { kind: "requested" as const, requestId: request.id, requestedAt: request.requestedAt };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function decideSectionRequest(
  db: PrismaClient,
  actorId: string,
  input: { requestId: string; requestedAt: Date; decision: "APPROVED" | "REJECTED"; reason?: string | null }
): Promise<SectionOutcome> {
  if (!(input.requestedAt instanceof Date) || !Number.isFinite(input.requestedAt.getTime()) ||
      (input.decision !== "APPROVED" && input.decision !== "REJECTED")) {
    throw new Error("Invalid section decision.");
  }
  const reason = validateReason(input.reason);
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const discovered = await tx.sectionEnrollmentRequest.findUniqueOrThrow({
      where: { id: input.requestId }, select: { studentId: true, sectionId: true }
    });
    const student = await lockUser(tx, discovered.studentId);
    if (input.decision === "APPROVED" && (student.role !== "student" || !academicRoles(student).includes("student"))) {
      throw new Error("That account is no longer an active student account.");
    }
    const section = await lockSection(tx, discovered.sectionId);
    if (section.archivedAt) throw new Error("That section is archived.");
    const actor = await requireAdminActor(tx, actorId);

    if (input.decision === "REJECTED") {
      const changed = await tx.sectionEnrollmentRequest.updateMany({
        where: { id: input.requestId, requestedAt: input.requestedAt, reviewStatus: "PENDING" },
        data: { reviewStatus: "REJECTED", decidedAt: new Date() }
      });
      if (!changed.count) throw new Error("This request changed. Refresh before reviewing it again.");
      await writeAuditEvent(tx, {
        actorId, actorEmail: actor.email, action: "SECTION_ENROLLMENT_REJECTED",
        targetId: student.id, targetEmail: student.email, reason,
        before: { reviewStatus: "PENDING", sectionId: section.id },
        after: {
          reviewStatus: "REJECTED", sectionId: section.id, sectionName: section.name,
          gradeLevel: section.gradeLevel.code, academicYear: section.academicYear
        }
      });
      return emptyGrantOutcome();
    }

    const oldMembership = await tx.studentSectionMembership.findFirst({
      where: { studentId: student.id, endedAt: null }
    });
    const newAssignments = await tx.sectionSubject.findMany({
      where: { sectionId: section.id, endedAt: null },
      select: { subjectId: true }, orderBy: { subjectId: "asc" }
    });
    const newSubjectIds = newAssignments.map(row => row.subjectId);
    const oldSubjectIds = oldMembership
      ? (await tx.enrollment.findMany({
          where: { studentId: student.id, source: "SECTION_APPROVAL", sectionRequestId: oldMembership.sourceRequestId, reviewStatus: "APPROVED" },
          select: { subjectId: true }
        })).map(row => row.subjectId)
      : [];
    await lockSubjectsNoKeyUpdate(tx, [...oldSubjectIds, ...newSubjectIds]);
    const offerings = await tx.subject.findMany({
      where: { id: { in: newSubjectIds } },
      select: { id: true, title: true, published: true, teacher: { select: { name: true } } },
      orderBy: { id: "asc" }
    });
    const changed = await tx.sectionEnrollmentRequest.updateMany({
      where: { id: input.requestId, requestedAt: input.requestedAt, reviewStatus: "PENDING" },
      data: { reviewStatus: "APPROVED", decidedAt: new Date() }
    });
    if (!changed.count) throw new Error("This request changed. Refresh before reviewing it again.");

    const outcome = emptyGrantOutcome();
    const sharedFrom = oldMembership ? oldMembership.sourceRequestId : null;
    if (oldMembership) {
      const ended = await tx.studentSectionMembership.updateMany({
        where: { id: oldMembership.id, endedAt: null }, data: { endedAt: new Date() }
      });
      if (!ended.count) throw new Error("This membership changed. Refresh before trying again.");
    }
    for (const offering of offerings) {
      await grantOffering(tx, actor, student.id, { ...offering, teacherName: offering.teacher?.name }, input.requestId, outcome, sharedFrom);
    }
    if (oldMembership) {
      await revokeAttributedEnrollments(tx, actor, student.id, oldMembership.sourceRequestId, outcome);
    }
    await tx.studentSectionMembership.create({
      data: {
        studentId: student.id,
        sectionId: section.id,
        sourceRequestId: input.requestId,
        assignedById: actor.id
      }
    });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_ENROLLMENT_APPROVED",
      targetId: student.id, targetEmail: student.email, reason,
      before: {
        reviewStatus: "PENDING", sectionId: section.id,
        previousSectionId: oldMembership?.sectionId ?? null
      },
      after: {
        reviewStatus: "APPROVED", sectionId: section.id, sectionName: section.name,
        gradeLevel: section.gradeLevel.code, academicYear: section.academicYear,
        ...grantOutcomeCounts(outcome),
        skippedRejectedTitles: outcome.skippedRejected.map(row => row.title),
        skippedUnpublishedTitles: outcome.skippedUnpublished.map(row => row.title)
      }
    });
    return outcome;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function reverseSectionEnrollment(
  db: PrismaClient,
  actorId: string,
  input: { requestId: string; reason: string }
): Promise<SectionOutcome> {
  const reason = validateReason(input.reason);
  if (!reason) throw new Error("A reason is required to reverse a section enrollment.");
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const discovered = await tx.sectionEnrollmentRequest.findUniqueOrThrow({
      where: { id: input.requestId }, select: { studentId: true, sectionId: true }
    });
    const student = await lockUser(tx, discovered.studentId);
    const section = await lockSection(tx, discovered.sectionId);
    const actor = await requireAdminActor(tx, actorId);
    const attributed = await tx.enrollment.findMany({
      where: { studentId: student.id, source: "SECTION_APPROVAL", sectionRequestId: input.requestId, reviewStatus: "APPROVED" },
      select: { subjectId: true }
    });
    await lockSubjectsNoKeyUpdate(tx, attributed.map(row => row.subjectId));
    const changed = await tx.sectionEnrollmentRequest.updateMany({
      where: { id: input.requestId, reviewStatus: "APPROVED" },
      data: { reviewStatus: "REVOKED", decidedAt: new Date() }
    });
    if (!changed.count) throw new Error("This request changed. Refresh before reversing it again.");
    const membership = await tx.studentSectionMembership.findFirst({
      where: { studentId: student.id, sourceRequestId: input.requestId, endedAt: null }
    });
    if (!membership) {
      throw new Error("This section enrollment was already superseded. Use the per-subject enrollment review instead.");
    }
    const ended = await tx.studentSectionMembership.updateMany({
      where: { id: membership.id, endedAt: null }, data: { endedAt: new Date() }
    });
    if (!ended.count) throw new Error("This membership changed. Refresh before trying again.");
    const outcome = emptyGrantOutcome();
    await revokeAttributedEnrollments(tx, actor, student.id, input.requestId, outcome);
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_ENROLLMENT_REVERSED",
      targetId: student.id, targetEmail: student.email, reason,
      before: { reviewStatus: "APPROVED", sectionId: section.id },
      after: {
        reviewStatus: "REVOKED", sectionId: section.id, sectionName: section.name,
        gradeLevel: section.gradeLevel.code, academicYear: section.academicYear,
        ...grantOutcomeCounts(outcome)
      }
    });
    return outcome;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function unassignSectionStudent(
  db: PrismaClient,
  actorId: string,
  input: { studentId: string; membershipId: string; reason?: string | null }
): Promise<SectionOutcome> {
  const reason = validateReason(input.reason);
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const student = await lockUser(tx, input.studentId);
    const actor = await requireAdminActor(tx, actorId);
    const membership = await tx.studentSectionMembership.findFirst({
      where: { studentId: student.id, endedAt: null }
    });
    if (!membership || membership.id !== input.membershipId) throw new Error("Membership changed. Refresh the roster.");
    const section = await lockSection(tx, membership.sectionId);
    const attributed = await tx.enrollment.findMany({
      where: { studentId: student.id, source: "SECTION_APPROVAL", sectionRequestId: membership.sourceRequestId, reviewStatus: "APPROVED" },
      select: { subjectId: true }
    });
    await lockSubjectsNoKeyUpdate(tx, attributed.map(row => row.subjectId));
    const ended = await tx.studentSectionMembership.updateMany({
      where: { id: membership.id, endedAt: null }, data: { endedAt: new Date() }
    });
    if (!ended.count) throw new Error("This membership changed. Refresh before trying again.");
    const outcome = emptyGrantOutcome();
    await revokeAttributedEnrollments(tx, actor, student.id, membership.sourceRequestId, outcome);
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "STUDENT_SECTION_UNASSIGNED",
      targetId: student.id, targetEmail: student.email, reason,
      before: { sectionId: section.id, sectionName: section.name, gradeLevel: section.gradeLevel.code, academicYear: section.academicYear },
      after: { sectionId: null, ...grantOutcomeCounts(outcome) }
    });
    return outcome;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
