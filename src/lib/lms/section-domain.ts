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

/** SEC-22 base titles; default definition titles append the grade number. */
export const DEFAULT_SUBJECT_BASE_TITLES = [
  "English", "Filipino", "Mathematics", "Science", "Araling Panlipunan (AP)",
  "Music, Arts, Physical Education and Health (MAPEH)",
  "Technology and Livelihood Education (TLE)", "Values Education (VE)"
] as const;

/** Normalized comparison key for definition-title dedupe (SEC-22). */
function titleKey(title: string): string {
  return title.trim().toLowerCase();
}

/** SEC-24: section numbers are positive safe integers when present. */
function validateSectionNumber(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error("Section number must be a positive whole number.");
  }
  return value;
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
    // SEC-22 duplicate guard: one definition per normalized title per grade.
    const duplicate = await tx.subjectDefinition.findFirst({
      where: { gradeLevelId: grade.id, title: { equals: title, mode: "insensitive" } },
      select: { id: true }
    });
    if (duplicate) throw new Error("A subject with that title already exists for this grade level.");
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

/**
 * SEC-24: numbers are unique per grade+year including archived sections
 * (DB backstop: Section_active_number_key). The name check above keeps
 * its archived exemption; this one deliberately does not.
 */
async function assertSectionNumberFree(
  tx: Tx,
  gradeLevelId: string,
  academicYear: string,
  number: number,
  excludeId?: string
) {
  const clash = await tx.section.findFirst({
    where: {
      gradeLevelId, academicYear, number,
      ...(excludeId ? { id: { not: excludeId } } : {})
    },
    select: { id: true }
  });
  if (clash) throw new Error("A section with that number already exists for this grade and year.");
}

/** Validate an adviser id as an effective approved teacher (SEC-24). */
async function resolveAdviser(tx: Tx, adviserId: string | null | undefined) {
  if (!adviserId) return null;
  try {
    return await requireEffectiveTeacher(tx, adviserId);
  } catch {
    throw new Error("Section adviser must be an approved teacher.");
  }
}

type Actor = Awaited<ReturnType<typeof requireAdminActor>>;
type GradeRow = Awaited<ReturnType<typeof lockGrade>>;

/**
 * Shared SEC-19 provisioning core (SEC-22…24): caller owns the admin
 * guard, actor re-read, and grade lock. Creates the section plus one
 * draft, teacher-less offering per active template definition of the
 * grade — never with `juniorHighWorkflow` inferred (SEC-25/CUR-04: the
 * column default false stands; designation is a separate manager action).
 */
async function provisionSectionTx(
  tx: Tx,
  actor: Actor,
  grade: GradeRow,
  input: {
    name: string; number: number | null; adviserId: string | null;
    academicYear: string; provisioning?: string;
  }
) {
  await assertSectionNameFree(tx, grade.id, input.academicYear, input.name);
  if (input.number !== null) {
    await assertSectionNumberFree(tx, grade.id, input.academicYear, input.number);
  }
  const section = await tx.section.create({
    data: {
      name: input.name, number: input.number, adviserId: input.adviserId,
      gradeLevelId: grade.id, academicYear: input.academicYear, createdById: actor.id
    }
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
        juniorHighWorkflow: false,
        academicYear: input.academicYear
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
      actorId: actor.id, actorEmail: actor.email, action: "SUBJECT_CREATED",
      targetId: null, subjectId: subject.id, subjectTitle: subject.title,
      after: {
        title: subject.title, gradeLevel: grade.code, subjectDefinitionId: definition.id,
        teacherId: null, published: false, academicYear: input.academicYear, sectionId: section.id
      }
    });
  }
  await writeAuditEvent(tx, {
    actorId: actor.id, actorEmail: actor.email, action: "SECTION_CREATED",
    targetId: section.id,
    after: {
      title: input.name, gradeLevel: grade.code, gradeLevelId: grade.id, academicYear: input.academicYear,
      number: input.number, adviserId: input.adviserId,
      ...(input.provisioning ? { provisioning: input.provisioning } : {}),
      provisionedCount: provisionedSubjectIds.length,
      provisionedDefinitionIds: template.map(row => row.subjectDefinitionId)
    }
  });
  return { section, provisionedSubjectIds };
}

/** Sorted id+title fingerprint of a template snapshot (preview guard). */
function templateFingerprint(entries: { id: string; title: string }[]): string {
  return entries.map(e => `${e.id}\n${e.title}`).sort().join("\n---\n");
}

/** Sorted-title fingerprint used by bulk setup previews (SEC-23). */
function templateTitleFingerprint(titles: string[]): string {
  return [...titles].sort().join("\n");
}

export const TEMPLATE_CHANGED_MESSAGE =
  "Subjects changed since preview. Review the updated preview and confirm again.";

export async function createSection(
  db: PrismaClient,
  actorId: string,
  input: {
    name?: string; number?: number | null; adviserId?: string | null;
    gradeLevelId: string; academicYear: string;
    expectedTemplate?: { id: string; title: string }[];
  }
) {
  const number = input.number === null || input.number === undefined
    ? null : validateSectionNumber(input.number);
  const name = validateSectionName(input.name?.trim() ? input.name : number !== null ? `Section ${number}` : "");
  const academicYear = validateAcademicYear(input.academicYear);
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const grade = await lockGrade(tx, input.gradeLevelId);
    if (grade.archivedAt) throw new Error("That grade level is archived.");
    if (input.expectedTemplate) {
      // Material-change guard (final-verification amendment): the template
      // snapshot confirmed against must still match the previewed one.
      const current = await tx.gradeSubjectTemplate.findMany({
        where: { gradeLevelId: grade.id, endedAt: null },
        include: { subjectDefinition: { select: { id: true, title: true } } }
      });
      const currentEntries = current.map(r => ({ id: r.subjectDefinition.id, title: r.subjectDefinition.title }));
      if (templateFingerprint(currentEntries) !== templateFingerprint(input.expectedTemplate)) {
        throw new Error(TEMPLATE_CHANGED_MESSAGE);
      }
    }
    const adviser = await resolveAdviser(tx, input.adviserId);
    return provisionSectionTx(tx, actor, grade, {
      name, number, adviserId: adviser?.id ?? null, academicYear
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/**
 * SEC-24 suggestion: max existing number (archived included) + 1; falls
 * back to trailing integers in `Section N` names; else 1. Read-only.
 */
export async function suggestSectionNumber(
  db: PrismaClient,
  gradeLevelId: string,
  academicYear: string
): Promise<number> {
  const year = validateAcademicYear(academicYear);
  const sections = await db.section.findMany({
    where: { gradeLevelId, academicYear: year },
    select: { name: true, number: true }
  });
  let max = 0;
  for (const section of sections) {
    if (section.number !== null && section.number > max) max = section.number;
    if (section.number === null) {
      const match = /^Section\s+(\d+)$/i.exec(section.name.trim());
      if (match) max = Math.max(max, Number(match[1]));
    }
  }
  return max + 1;
}

export async function updateSection(
  db: PrismaClient,
  actorId: string,
  sectionId: string,
  input: {
    name?: string; number?: number | null; adviserId?: string | null;
    gradeLevelId?: string; academicYear?: string;
  }
) {
  const validatedNumber = input.number === undefined || input.number === null
    ? input.number : validateSectionNumber(input.number);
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
    const data: {
      name?: string; number?: number | null; adviserId?: string | null;
      gradeLevelId?: string; academicYear?: string;
    } = {};
    let gradeCode = section.gradeLevel.code;
    if (input.name !== undefined) data.name = validateSectionName(input.name);
    if (validatedNumber !== undefined && validatedNumber !== section.number) data.number = validatedNumber;
    if (input.adviserId !== undefined) {
      const adviser = await resolveAdviser(tx, input.adviserId);
      if ((adviser?.id ?? null) !== section.adviserId) data.adviserId = adviser?.id ?? null;
    }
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
    if (data.number !== undefined && data.number !== null) {
      await assertSectionNumberFree(
        tx, data.gradeLevelId ?? section.gradeLevelId, data.academicYear ?? section.academicYear,
        data.number, sectionId
      );
    } else if (section.number !== null
      && (data.gradeLevelId !== undefined || data.academicYear !== undefined)) {
      // Identity moves carry the existing number into the new scope.
      await assertSectionNumberFree(
        tx, data.gradeLevelId ?? section.gradeLevelId, data.academicYear ?? section.academicYear,
        section.number, sectionId
      );
    }
    if (!Object.keys(data).length) return section;
    const updated = await tx.section.update({ where: { id: sectionId }, data });
    await writeAuditEvent(tx, {
      actorId, actorEmail: actor.email, action: "SECTION_UPDATED",
      targetId: sectionId,
      before: {
        title: section.name, gradeLevel: section.gradeLevel.code, academicYear: section.academicYear,
        number: section.number, adviserId: section.adviserId
      },
      after: {
        title: updated.name, gradeLevel: gradeCode, academicYear: updated.academicYear,
        number: updated.number, adviserId: updated.adviserId
      }
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export type DefaultInitializationOutcome = {
  gradeLevelId: string; gradeCode: string;
  initialized: boolean; preserved: boolean; unsupportedCode: boolean;
  createdDefinitionIds: string[]; reusedDefinitionIds: string[]; addedTemplateDefinitionIds: string[];
};

/**
 * SEC-22 one-time initialization: acts only when the grade has NO template
 * history (active or ended). Once history exists, customized templates are
 * preserved verbatim and the initializer is a no-op. Existing definitions
 * are reused by normalized title; titles append the GRADE_<digits> suffix.
 * Caller owns guard/actor/grade lock and the surrounding transaction.
 */
async function ensureDefaultSubjectTemplatesTx(
  tx: Tx,
  actor: Actor,
  grade: GradeRow
): Promise<DefaultInitializationOutcome> {
  const base = {
    gradeLevelId: grade.id, gradeCode: grade.code,
    initialized: false, preserved: false, unsupportedCode: false,
    createdDefinitionIds: [] as string[], reusedDefinitionIds: [] as string[],
    addedTemplateDefinitionIds: [] as string[]
  };
  const history = await tx.gradeSubjectTemplate.findFirst({
    where: { gradeLevelId: grade.id }, select: { id: true }
  });
  if (history) return { ...base, preserved: true };
  const suffix = /^GRADE_(\d+)$/.exec(grade.code.trim().toUpperCase())?.[1];
  if (!suffix) return { ...base, unsupportedCode: true };
  const titles = DEFAULT_SUBJECT_BASE_TITLES.map(title => `${title} ${suffix}`);
  const existing = await tx.subjectDefinition.findMany({
    where: { gradeLevelId: grade.id }, select: { id: true, title: true }
  });
  const byTitle = new Map(existing.map(row => [titleKey(row.title), row.id]));
  const definitionIds: string[] = [];
  for (const title of titles) {
    const found = byTitle.get(titleKey(title));
    if (found) {
      base.reusedDefinitionIds.push(found);
      definitionIds.push(found);
      continue;
    }
    const definition = await tx.subjectDefinition.create({
      data: { title, gradeLevelId: grade.id, createdById: actor.id }
    });
    base.createdDefinitionIds.push(definition.id);
    definitionIds.push(definition.id);
    await writeAuditEvent(tx, {
      actorId: actor.id, actorEmail: actor.email, action: "SUBJECT_DEFINITION_CREATED",
      targetId: definition.id,
      after: { title, gradeLevel: grade.code, gradeLevelId: grade.id }
    });
  }
  for (const definitionId of definitionIds) {
    await tx.gradeSubjectTemplate.create({
      data: { gradeLevelId: grade.id, subjectDefinitionId: definitionId, assignedById: actor.id }
    });
  }
  base.addedTemplateDefinitionIds = definitionIds;
  await writeAuditEvent(tx, {
    actorId: actor.id, actorEmail: actor.email, action: "GRADE_TEMPLATE_UPDATED",
    targetId: grade.id,
    before: { gradeLevel: grade.code, addedCount: 0, removedCount: 0 },
    after: {
      gradeLevel: grade.code, gradeLevelId: grade.id,
      addedCount: definitionIds.length, removedCount: 0,
      addedIds: definitionIds, removedIds: [], initialization: true
    }
  });
  return { ...base, initialized: true, preserved: false };
}

/** Standalone initializer (own transaction) for direct admin/test use. */
export async function ensureDefaultSubjectTemplates(
  db: PrismaClient,
  actorId: string,
  gradeLevelId: string
): Promise<DefaultInitializationOutcome> {
  return db.$transaction(async tx => {
    await lockAdminGuard(tx);
    const actor = await requireAdminActor(tx, actorId);
    const grade = await lockGrade(tx, gradeLevelId);
    if (grade.archivedAt) throw new Error("That grade level is archived.");
    return ensureDefaultSubjectTemplatesTx(tx, actor, grade);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export type SectionConflict = { number: number; reason: "number_taken" | "name_taken" };
export type GradeSetupPreview = {
  gradeLevelId: string; gradeCode: string; gradeName: string;
  initializationWouldRun: boolean; templatesPreserved: boolean;
  activeTemplates: number; effectiveTemplates: number;
  templateTitles: string[];
  existingSections: number; sectionsToCreate: number[];
  conflicts: SectionConflict[]; offeringsToCreate: number;
};
export type AcademicYearPreview = {
  academicYear: string; grades: GradeSetupPreview[];
  totalSectionsToCreate: number; totalOfferingsToCreate: number;
};

type ExistingSectionShape = { id: string; name: string; number: number | null };

function classifyTargets(existing: ExistingSectionShape[], wanted: number[]) {
  const byNumber = new Map(existing.filter(s => s.number !== null).map(s => [s.number as number, s]));
  const byName = new Map(existing.map(s => [titleKey(s.name), s]));
  const create: number[] = [];
  const conflicts: SectionConflict[] = [];
  let identical = 0;
  for (const n of wanted) {
    const name = `Section ${n}`;
    const numberHit = byNumber.get(n);
    const nameHit = byName.get(titleKey(name));
    if (numberHit && titleKey(numberHit.name) === titleKey(name)) identical++;
    else if (numberHit) conflicts.push({ number: n, reason: "number_taken" });
    else if (nameHit) conflicts.push({ number: n, reason: "name_taken" });
    else create.push(n);
  }
  return { create, conflicts, identical };
}

const DEFAULT_SECTION_COUNT = 20;
const DEFAULT_SECTION_NUMBERS = Array.from({ length: DEFAULT_SECTION_COUNT }, (_, i) => i + 1);

/** SEC-23 read-only preview: queries only — no writes, locks, or audit. */
export async function previewAcademicYearSetup(
  db: PrismaClient,
  academicYear: string
): Promise<AcademicYearPreview> {
  const year = validateAcademicYear(academicYear);
  const grades = await db.gradeLevel.findMany({
    where: { archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
  });
  const previews: GradeSetupPreview[] = [];
  for (const grade of grades) {
    const [historyCount, activeTemplates, existing] = await Promise.all([
      db.gradeSubjectTemplate.count({ where: { gradeLevelId: grade.id } }),
      db.gradeSubjectTemplate.count({ where: { gradeLevelId: grade.id, endedAt: null } }),
      db.section.findMany({
        where: { gradeLevelId: grade.id, academicYear: year },
        select: { id: true, name: true, number: true }
      })
    ]);
    const hasHistory = historyCount > 0;
    const initializationWouldRun = !hasHistory && /^GRADE_\d+$/i.test(grade.code.trim());
    const effectiveTemplates = initializationWouldRun
      ? DEFAULT_SUBJECT_BASE_TITLES.length : activeTemplates;
    let templateTitles: string[];
    if (initializationWouldRun) {
      const suffix = /^GRADE_(\d+)$/i.exec(grade.code.trim())?.[1];
      templateTitles = DEFAULT_SUBJECT_BASE_TITLES.map(t => `${t} ${suffix}`).sort();
    } else if (activeTemplates > 0) {
      const rows = await db.gradeSubjectTemplate.findMany({
        where: { gradeLevelId: grade.id, endedAt: null },
        include: { subjectDefinition: { select: { title: true } } }
      });
      templateTitles = rows.map(r => r.subjectDefinition.title).sort();
    } else {
      templateTitles = [];
    }
    const { create, conflicts } = classifyTargets(existing, DEFAULT_SECTION_NUMBERS);
    previews.push({
      gradeLevelId: grade.id, gradeCode: grade.code, gradeName: grade.name,
      initializationWouldRun, templatesPreserved: hasHistory,
      activeTemplates, effectiveTemplates, templateTitles,
      existingSections: existing.length,
      sectionsToCreate: create, conflicts,
      offeringsToCreate: create.length * effectiveTemplates
    });
  }
  return {
    academicYear: year, grades: previews,
    totalSectionsToCreate: previews.reduce((sum, g) => sum + g.sectionsToCreate.length, 0),
    totalOfferingsToCreate: previews.reduce((sum, g) => sum + g.offeringsToCreate, 0)
  };
}

export type ProvisionGradeOutcome = {
  gradeLevelId: string; gradeCode: string; gradeName: string;
  status: "completed" | "skipped" | "failed";
  reason?: string; message?: string;
  templatesInitialized: boolean; templatesPreserved: boolean;
  createdSections: number; createdOfferings: number; skippedSections: number;
  conflicts: SectionConflict[];
};
export type ProvisionAcademicYearResult = {
  academicYear: string; grades: ProvisionGradeOutcome[];
};

/**
 * SEC-23 apply: one transaction per grade (initialization + missing
 * Sections 1–20). A failed grade rolls back only itself; re-running is
 * idempotent and completes only the missing remainder. The admin guard
 * serializes setup against manual creation (SEC-23 concurrency); the DB
 * uniques backstop any residual race.
 */
const TEMPLATE_CHANGED_MARKER = "SBHS_TEMPLATE_CHANGED_SINCE_PREVIEW";

export async function provisionAcademicYear(
  db: PrismaClient,
  actorId: string,
  academicYear: string,
  expectedTemplateTitles?: Record<string, string[]>
): Promise<ProvisionAcademicYearResult> {
  const year = validateAcademicYear(academicYear);
  const grades = await db.gradeLevel.findMany({
    where: { archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, code: true, name: true }
  });
  const outcomes: ProvisionGradeOutcome[] = [];
  for (const gradeRow of grades) {
    const outcome: ProvisionGradeOutcome = {
      gradeLevelId: gradeRow.id, gradeCode: gradeRow.code, gradeName: gradeRow.name,
      status: "completed", templatesInitialized: false, templatesPreserved: false,
      createdSections: 0, createdOfferings: 0, skippedSections: 0, conflicts: []
    };
    try {
      await db.$transaction(async tx => {
        await lockAdminGuard(tx);
        const actor = await requireAdminActor(tx, actorId);
        const grade = await lockGrade(tx, gradeRow.id);
        if (grade.archivedAt) {
          outcome.status = "skipped";
          outcome.reason = "grade_archived";
          return;
        }
        const init = await ensureDefaultSubjectTemplatesTx(tx, actor, grade);
        outcome.templatesInitialized = init.initialized;
        outcome.templatesPreserved = init.preserved;
        const templates = await tx.gradeSubjectTemplate.count({
          where: { gradeLevelId: grade.id, endedAt: null }
        });
        const expectedTitles = expectedTemplateTitles?.[grade.id];
        if (expectedTitles && templates) {
          // Material-change guard: confirm only against the previewed
          // subject set; a mismatch rolls back this grade (incl. init).
          const currentRows = await tx.gradeSubjectTemplate.findMany({
            where: { gradeLevelId: grade.id, endedAt: null },
            include: { subjectDefinition: { select: { title: true } } }
          });
          const currentTitles = currentRows.map(r => r.subjectDefinition.title);
          if (templateTitleFingerprint(currentTitles) !== templateTitleFingerprint(expectedTitles)) {
            throw new Error(TEMPLATE_CHANGED_MARKER);
          }
        }
        if (!templates) {
          outcome.status = "skipped";
          outcome.reason = init.unsupportedCode ? "unsupported_grade_code" : "no_template";
          return;
        }
        const existing = await tx.section.findMany({
          where: { gradeLevelId: grade.id, academicYear: year },
          select: { id: true, name: true, number: true }
        });
        const { create, conflicts, identical } = classifyTargets(existing, DEFAULT_SECTION_NUMBERS);
        outcome.conflicts = conflicts;
        outcome.skippedSections = identical + conflicts.length;
        for (const n of create) {
          const { provisionedSubjectIds } = await provisionSectionTx(tx, actor, grade, {
            name: `Section ${n}`, number: n, adviserId: null,
            academicYear: year, provisioning: "academic_year_setup"
          });
          outcome.createdSections++;
          outcome.createdOfferings += provisionedSubjectIds.length;
        }
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 30_000, timeout: 180_000
      });
    } catch (error) {
      outcome.status = "failed";
      outcome.createdSections = 0;
      outcome.createdOfferings = 0;
      if (error instanceof Error && error.message === TEMPLATE_CHANGED_MARKER) {
        outcome.reason = "template_changed";
        outcome.message = TEMPLATE_CHANGED_MESSAGE;
      } else {
        outcome.message = error instanceof Error && !error.message.includes("\n")
          ? error.message : "Grade provisioning failed; safe to retry.";
      }
    }
    outcomes.push(outcome);
  }
  return { academicYear: year, grades: outcomes };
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
