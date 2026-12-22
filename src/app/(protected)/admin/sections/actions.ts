"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db/prisma";
import { requireSession, isImpersonatedSession } from "@/lib/lms/access";
import { failure, optionalText, type ActionResult } from "@/lib/lms/action-result";
import * as sections from "@/lib/lms/section-domain";
import { grantNotice } from "@/lib/lms/enrollment-grants";

export async function manageSection(_: ActionResult, form: FormData): Promise<ActionResult> {
  const session = await requireSession(["admin"]);
  if (!session.ok || isImpersonatedSession(session.data)) return failure("Administrator access required.");
  const actor = session.data.user.id;
  const read = (key: string) => optionalText(form.get(key)) ?? "";
  const gradeLevelId = read("gradeLevelId");
  const name = read("name");
  const sectionId = read("sectionId");
  const subjectDefinitionId = read("subjectDefinitionId");
  const academicYear = read("academicYear");
  const definition = { gradeLevelId, title: read("title"), description: read("description") };
  const sortOrder = Number(read("sortOrder"));
  const requestId = read("requestId");
  const reason = read("reason");
  const assignment = { sectionId, subjectId: read("subjectId") };
  const operation = read("operation");
  const rawNumber = read("number");
  const number = rawNumber === "" ? null : Number(rawNumber);
  if (number !== null && (!Number.isSafeInteger(number) || number < 1)) {
    return failure("Section number must be a positive whole number.");
  }
  const adviserId = read("adviserId") || null;
  let message = "Changes saved.";
  try {
    switch (operation) {
      case "grade":
      case "editGrade":
        if (!Number.isSafeInteger(sortOrder)) return failure("Enter a whole number for grade order.");
        if (operation === "grade") await sections.createGradeLevel(prisma, actor, { name, code: read("code"), sortOrder });
        else await sections.updateGradeLevel(prisma, actor, gradeLevelId, { name, sortOrder });
        break;
      case "archiveGrade": await sections.archiveGradeLevel(prisma, actor, gradeLevelId); break;
      case "definition": await sections.createSubjectDefinition(prisma, actor, definition); break;
      case "editDefinition": await sections.updateSubjectDefinition(prisma, actor, subjectDefinitionId, definition); break;
      case "template":
        await sections.setGradeTemplate(prisma, actor, gradeLevelId, form.getAll("definitions").map(String));
        message = "Template saved for future sections.";
        break;
      case "create": {
        let expectedTemplate: { id: string; title: string }[] | undefined;
        const rawExpected = read("expectedTemplate");
        if (rawExpected) {
          try {
            const parsed: unknown = JSON.parse(rawExpected);
            if (!Array.isArray(parsed) || parsed.some(e =>
              typeof e !== "object" || e === null
              || typeof (e as { id?: unknown }).id !== "string"
              || typeof (e as { title?: unknown }).title !== "string")) throw new Error("bad");
            expectedTemplate = parsed as { id: string; title: string }[];
          } catch {
            return failure("Preview expired. Preview the section again and confirm.");
          }
        }
        const result = await sections.createSection(prisma, actor,
          { gradeLevelId, name: name || undefined, number, adviserId, academicYear, expectedTemplate });
        message = `${result.section.name} created with ${result.provisionedSubjectIds.length} draft offerings. No students were enrolled.`;
        break;
      }
      case "provisionYear": {
        let expectedTemplateTitles: Record<string, string[]> | undefined;
        const rawExpectedTitles = read("expectedTemplateTitles");
        if (rawExpectedTitles) {
          try {
            const parsed: unknown = JSON.parse(rawExpectedTitles);
            if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("bad");
            for (const value of Object.values(parsed)) {
              if (!Array.isArray(value) || value.some(v => typeof v !== "string")) throw new Error("bad");
            }
            expectedTemplateTitles = parsed as Record<string, string[]>;
          } catch {
            return failure("Preview expired. Preview the setup again and confirm.");
          }
        }
        const result = await sections.provisionAcademicYear(prisma, actor, academicYear, expectedTemplateTitles);
        const parts = result.grades.map(g => g.status === "failed"
          ? `${g.gradeName} failed (${g.message ?? "error"}) — safe to re-run`
          : g.status === "skipped"
            ? `${g.gradeName} skipped (${g.reason === "no_template" ? "no subjects configured" : g.reason})`
            : `${g.gradeName} completed: ${g.createdSections} created, ${g.skippedSections} skipped`
              + (g.conflicts.length
                ? `, conflicts on ${g.conflicts.map(c => `Section ${c.number}`).join(", ")}` : ""));
        message = `${result.academicYear} setup finished. ${parts.join("; ")}.`;
        break;
      }
      case "edit": await sections.updateSection(prisma, actor, sectionId,
        { gradeLevelId, name, number, adviserId, academicYear }); break;
      case "archive": await sections.archiveSection(prisma, actor, sectionId); break;
      case "offer":
        await sections.createOfferingForSection(prisma, actor, { sectionId, subjectDefinitionId, teacherId: read("teacherId") });
        break;
      case "assign": message = grantNotice(await sections.assignOfferingToSection(prisma, actor, assignment)); break;
      case "remove": await sections.removeOfferingFromSection(prisma, actor, assignment); break;
      case "APPROVED":
      case "REJECTED": {
        const result = await sections.decideSectionRequest(prisma, actor, {
          requestId, requestedAt: new Date(read("requestedAt")), decision: operation, reason
        });
        message = operation === "APPROVED" ? `Section approved. ${grantNotice(result)}` : "Request rejected.";
        break;
      }
      case "reverse":
        message = `Approval reversed. ${grantNotice(await sections.reverseSectionEnrollment(prisma, actor, { requestId, reason }))}`;
        break;
      case "unassign":
        message = `Student unassigned. ${grantNotice(await sections.unassignSectionStudent(prisma, actor, {
          studentId: read("studentId"), membershipId: read("membershipId"), reason
        }))}`;
        break;
      default: return failure("Unknown section operation.");
    }
  } catch (error) {
    return failure(error instanceof Error && error.constructor === Error && !error.message.includes("\n")
      ? error.message : "Could not save. Refresh the page and check your selections.");
  }
  for (const path of ["/admin", "/student", "/teacher"]) revalidatePath(path, "layout");
  return { ok: true, message };
}
