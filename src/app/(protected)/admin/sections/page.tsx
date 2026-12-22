import Link from "next/link";
import { connection } from "next/server";
import { prisma } from "@/server/db/prisma";
import { academicPageSession } from "@/lib/lms/access";
import { listGradeLevels, listSections, listSubjectDefinitions, getSectionDetail, getGradeTemplate } from "@/lib/lms/section-queries";
import { previewAcademicYearSetup, suggestSectionNumber } from "@/lib/lms/section-domain";
import { approvedTeachers } from "@/lib/lms/admin-queries";
import { Picker, SectionForm } from "@/components/lms/admin/section-form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/lms/format";

export const metadata = { title: "Sections" };
export const instant = false;

type Grades = Awaited<ReturnType<typeof listGradeLevels>>;

type TeacherRow = { id: string; name: string; email: string };

type ManualPreview = { error: string } | {
  gradeRow: Grades[number]; yr: string; number: number; name: string;
  adviser: TeacherRow | null; subjects: string[]; warnings: string[];
  templateEntries: { id: string; title: string }[];
};

function SectionFields({ grades, teachers, section }: {
  grades: Grades; teachers: TeacherRow[];
  section?: { name: string; number: number | null; adviserId: string | null; academicYear: string; gradeLevelId: string };
}) {
  return <>
    <label>Academic year<Input name="academicYear" placeholder="2026-2027" pattern="[0-9]{4}-[0-9]{4}" defaultValue={section?.academicYear} required /></label>
    <Picker name="gradeLevelId" label="Grade" rows={grades} value={section?.gradeLevelId} />
    <label>Section number<Input name="number" type="number" min={1} step={1} inputMode="numeric"
      placeholder={section ? "" : "Suggested on preview"} defaultValue={section?.number ?? ""} /></label>
    <label>Section name<Input name="name" defaultValue={section?.name} maxLength={60}
      placeholder={section ? "" : "Defaults to Section N"} /></label>
    <Picker name="adviserId" label="Section adviser" optional
      rows={teachers.map(t => ({ id: t.id, name: `${t.name} (${t.email})` }))}
      value={section?.adviserId ?? ""} />
  </>;
}

function nextAcademicYear(years: string[]): string {
  let latest: number | null = null;
  for (const year of years) {
    const start = Number(/^(\d{4})-/.exec(year)?.[1]);
    if (Number.isInteger(start) && (latest === null || start > latest)) latest = start;
  }
  const next = (latest ?? new Date().getUTCFullYear() - 1) + 1;
  return `${next}-${next + 1}`;
}

async function GradeSettings({ grades }: { grades: Grades }) {
  const [definitions, template] = await Promise.all([
    listSubjectDefinitions(prisma), prisma.gradeSubjectTemplate.findMany({ where: { endedAt: null } })
  ]);
  const defaults = new Set(template.map(row => row.subjectDefinitionId));
  return <details className="border-b pb-4">
    <summary className="cursor-pointer font-medium">Grade levels and subject templates</summary>
    <div className="mt-4 flex flex-col gap-4">
      <SectionForm operation="grade" label="Add grade">
        <label>Grade name<Input name="name" required maxLength={60} /></label>
        <label>Permanent code<Input name="code" required placeholder="GRADE_11" /></label>
        <label>Order<Input name="sortOrder" type="number" required /></label>
      </SectionForm>
      <p>Choose the subjects each new section starts with. Changes leave existing sections unchanged. <Link className="underline" href="/admin/subjects">Manage subject definitions</Link></p>
      {grades.map(grade => {
        const options = definitions.filter(row => row.gradeLevelId === grade.id);
        const fields = { gradeLevelId: grade.id };
        return <details key={grade.id}>
          <summary className="cursor-pointer">{grade.name} · {options.filter(row => defaults.has(row.id)).length} defaults</summary>
          <div className="mt-3 flex flex-col gap-4 pl-3">
            {options.length > 0 && <SectionForm key={options.filter(d => defaults.has(d.id)).map(d => d.id).join(",")} operation="template" fields={fields} label="Save template">
              <fieldset className="flex flex-wrap gap-4"><legend className="sr-only">{grade.name} subjects</legend>
                {options.map(row => <label key={row.id} className="flex items-center gap-2">
                  <input type="checkbox" name="definitions" value={row.id} defaultChecked={defaults.has(row.id)} />{row.title}
                </label>)}
              </fieldset>
            </SectionForm>}
            <SectionForm operation="editGrade" fields={fields} label="Save grade">
              <label>Name<Input name="name" required maxLength={60} defaultValue={grade.name} /></label>
              <label>Order<Input name="sortOrder" required type="number" defaultValue={grade.sortOrder} /></label>
            </SectionForm>
            <SectionForm operation="archiveGrade" fields={fields} label="Archive grade" confirmation={`Archive ${grade.name}?`} />
          </div>
        </details>;
      })}
    </div>
  </details>;
}

async function SectionDetail({ id, grades }: { id: string; grades: Grades }) {
  const detail = await getSectionDetail(prisma, id);
  if (!detail) return <p>Section unavailable.</p>;
  const { section, roster } = detail;
  const fields = { sectionId: id };
  const existing = new Set(section.assignments.map(row => row.subjectDefinitionId));
  const [definitions, teachers, offerings] = await Promise.all([
    listSubjectDefinitions(prisma, section.gradeLevelId), approvedTeachers(),
    prisma.subject.findMany({
      where: { published: true, subjectDefinition: { gradeLevelId: section.gradeLevelId }, sectionAssignments: { none: { endedAt: null } } },
      include: { teacher: { select: { name: true } } }
    })
  ]);
  const available = definitions.filter(row => !existing.has(row.id));
  const unassigned = offerings.filter(row => !existing.has(row.subjectDefinitionId));
  return <section id="roster" className="flex min-w-0 flex-col gap-4">
    <h2 className="text-lg font-medium">{section.name} · {section.gradeLevel.name} · {section.academicYear}</h2>
    <p>Section number: {section.number ?? "—"} · Adviser: {section.adviser?.name ?? "None"}</p>
    {!section.archivedAt && <details>
      <summary className="cursor-pointer">Edit or archive section</summary>
      <div className="mt-3 flex flex-col gap-3">
        <SectionForm operation="edit" fields={fields} label="Save section"><SectionFields grades={grades} teachers={teachers} section={section} /></SectionForm>
        <SectionForm operation="archive" fields={fields} label="Archive section" confirmation={`Archive ${section.name}? It will leave student browsing.`} />
      </div>
    </details>}
    <h3 className="font-medium">Subject offerings</h3>
    <p>Assign teachers and publish in <Link className="underline" href={`/admin/subjects?section=${id}`}>Subjects for {section.name}</Link>. Publishing enrolls current members.</p>
    {!section.assignments.length && <p>No offerings assigned.</p>}
    {section.assignments.map(({ subject }) => <div key={subject.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
      <span>{subject.title} · {subject.teacher?.name ?? "Unassigned"} · {subject.published ? "Published" : "Draft"}</span>
      {!section.archivedAt && <SectionForm operation="remove" fields={{ ...fields, subjectId: subject.id }} label="Remove"
        confirmation={`Remove ${subject.title} from this section? Current enrollments and records will remain.`} />}
    </div>)}
    {!section.archivedAt && available.length > 0 && <SectionForm operation="offer" fields={fields} label="Create draft offering">
      <Picker name="subjectDefinitionId" label="Subject definition" rows={available.map(d => ({ id: d.id, name: d.title }))} />
      <Picker name="teacherId" label="Teacher" optional rows={teachers.map(t => ({ id: t.id, name: `${t.name} (${t.email})` }))} />
    </SectionForm>}
    {!section.archivedAt && unassigned.length > 0 && <SectionForm operation="assign" fields={fields} label="Assign and enroll members"
      confirmation="Enroll current members in this published offering? Rejected enrollments will be skipped.">
      <Picker name="subjectId" label="Published offering" rows={unassigned.map(s => ({ id: s.id, name: `${s.title} · ${s.teacher?.name} · ${s.academicYear ?? "Year unspecified"}` }))} />
    </SectionForm>}
    <h3 className="font-medium">Roster ({roster.filter(m => !m.endedAt).length} active)</h3>
    {roster.filter(m => !m.endedAt).map(m => <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
      <span>{m.student.name} · {m.student.email}</span>
      <SectionForm operation="unassign" fields={{ studentId: m.studentId, membershipId: m.id }} label="Unassign"
        confirmation={`End ${m.student.name}’s membership and revoke access granted by this section? Records will remain.`} />
    </div>)}
    <details><summary className="cursor-pointer">Membership history</summary>
      {roster.map(m => <p key={m.id}>{m.student.name}: {formatDateTime(m.assignedAt)} – {m.endedAt ? formatDateTime(m.endedAt) : "Present"}</p>)}
    </details>
  </section>;
}

export default async function Sections({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await academicPageSession(["admin"]);
  const { section, grade, year, view, q, setupYear, setupPreview, preview,
    gradeLevelId: previewGradeId, academicYear: previewYear, number: previewNumberRaw,
    name: previewNameRaw, adviserId: previewAdviserId } = await searchParams;
  const grades = await listGradeLevels(prisma);
  const sections = await listSections(prisma, { includeArchived: true });
  const teachers = await approvedTeachers();
  const query = typeof q === "string" ? q.trim() : "";
  const sectionQuery = query.toLowerCase();
  const rows = sections
    .filter(s => (!grade || s.gradeLevelId === grade) && (!year || year === s.academicYear)
      && Boolean(s.archivedAt) === (view === "archived"))
    .filter(s => !sectionQuery
      || s.name.toLowerCase().includes(sectionQuery)
      || (s.number !== null && String(s.number).includes(sectionQuery))
      || (s.adviser?.name.toLowerCase().includes(sectionQuery) ?? false));
  const shownStudents = rows.reduce((sum, s) => sum + s._count.memberships, 0);
  const students = view === "unassigned" ? await prisma.user.findMany({
    where: { role: "student", sectionMemberships: { none: { endedAt: null } },
      OR: [{ name: { contains: query, mode: "insensitive" } }, { email: { contains: query, mode: "insensitive" } }] },
    orderBy: { name: "asc" }, select: { id: true, name: true, email: true }
  }) : [];

  // Read-only academic-year setup preview (SEC-23): never writes.
  let setupData: Awaited<ReturnType<typeof previewAcademicYearSetup>> | null = null;
  let setupError = "";
  if (setupPreview !== undefined) {
    try {
      setupData = await previewAcademicYearSetup(
        prisma, typeof setupYear === "string" ? setupYear : "");
    } catch (error) {
      setupError = error instanceof Error ? error.message : "Enter a valid academic year.";
    }
  }
  const suggestedSetupYear = typeof setupYear === "string" && setupYear
    ? setupYear : nextAcademicYear(sections.map(s => s.academicYear));

  // Read-only manual-create preview (SEC-23/24): resolves the suggested
  // number/name and inherited subjects; the confirm POST re-validates all.
  let manual: ManualPreview | null = null;
  if (preview !== undefined) {
    const gradeId = typeof previewGradeId === "string" ? previewGradeId : "";
    const yr = typeof previewYear === "string" ? previewYear : "";
    const gradeRow = grades.find(g => g.id === gradeId);
    const rawNumber = typeof previewNumberRaw === "string" && previewNumberRaw.trim() !== ""
      ? Number(previewNumberRaw) : null;
    const yearValid = /^\d{4}-\d{4}$/.test(yr) && Number(yr.slice(5)) === Number(yr.slice(0, 4)) + 1;
    if (!gradeRow) manual = { error: "Choose a grade level first." };
    else if (!yearValid) manual = { error: "Academic year must look like 2026-2027." };
    else if (rawNumber !== null && (!Number.isSafeInteger(rawNumber) || rawNumber < 1)) {
      manual = { error: "Section number must be a positive whole number." };
    } else {
      const number = rawNumber ?? await suggestSectionNumber(prisma, gradeId, yr);
      const name = typeof previewNameRaw === "string" && previewNameRaw.trim()
        ? previewNameRaw.trim() : `Section ${number}`;
      const adviser = teachers.find(t => t.id === previewAdviserId) ?? null;
      const templates = await getGradeTemplate(prisma, gradeId);
      const scoped = sections.filter(s => s.gradeLevelId === gradeId && s.academicYear === yr);
      const warnings: string[] = [];
      if (scoped.some(s => s.number === number)) {
        warnings.push(`Section number ${number} is already used for this grade and year, including archived sections.`);
      }
      if (scoped.some(s => !s.archivedAt && s.name.trim().toLowerCase() === name.toLowerCase())) {
        warnings.push(`An active section named "${name}" already exists.`);
      }
      manual = {
        gradeRow, yr, number, name, adviser, warnings,
        subjects: templates.map(t => t.subjectDefinition.title),
        templateEntries: templates.map(t => ({ id: t.subjectDefinition.id, title: t.subjectDefinition.title }))
      };
    }
  }

  return <main id="main-content" className="flex min-w-0 flex-col gap-5 text-sm [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-medium">Sections</h1>
      <Link href="/admin/reviews?queue=sections" className="underline">Review section requests</Link>
    </header>
    <GradeSettings grades={grades} />
    <details className="border-b pb-4" {...(setupData || setupError ? { open: true } : {})}>
      <summary className="cursor-pointer font-medium">Set up academic year</summary>
      <p className="my-3">Generates Sections 1–20 for every grade level with draft subjects from each grade template.
        Previewing changes nothing; generation runs only when you confirm, grade by grade.
        If setup is interrupted, re-run it — completed grades are skipped safely.</p>
      <form method="get" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="setupPreview" value="1" />
        <label>Academic year<Input name="setupYear" placeholder="2026-2027" pattern="[0-9]{4}-[0-9]{4}"
          defaultValue={suggestedSetupYear} required /></label>
        <Button type="submit" variant="outline">Preview setup</Button>
      </form>
      {setupError && <p role="alert" className="mt-3 text-destructive">{setupError}</p>}
      {setupData && <section aria-label="Academic year setup preview" className="mt-3 flex flex-col gap-2">
        <p className="font-medium">{setupData.totalSectionsToCreate} sections · {setupData.totalOfferingsToCreate} draft subjects
          to create for {setupData.academicYear}.</p>
        {setupData.grades.map(g => <p key={g.gradeLevelId}>
          {g.gradeName}: {g.initializationWouldRun ? "default subjects will be initialized"
            : g.templatesPreserved ? "customized templates preserved" : "no template yet"}
          {" "}· {g.effectiveTemplates} subjects per section · {g.existingSections} existing · {g.sectionsToCreate.length} to create
          {g.conflicts.length > 0 && <> · conflicts: {g.conflicts.map(c =>
            `Section ${c.number} (${c.reason === "number_taken" ? "number taken" : "name taken"})`).join(", ")}</>}
        </p>)}
        <SectionForm operation="provisionYear" label="Generate sections"
          fields={{
            academicYear: setupData.academicYear,
            expectedTemplateTitles: JSON.stringify(
              Object.fromEntries(setupData.grades.map(g => [g.gradeLevelId, g.templateTitles])))
          }}
          confirmation={`Generate the missing sections for ${setupData.academicYear}? Completed grades are skipped safely on re-run.`} />
      </section>}
    </details>
    <details className="border-b pb-4" {...(manual ? { open: true } : {})}>
      <summary className="cursor-pointer font-medium">New section</summary>
      <p className="my-3">The grade template creates draft offerings without teachers. Preview the inherited subjects before confirming.</p>
      <form method="get" className="flex min-w-0 flex-wrap items-center gap-3 text-sm">
        <input type="hidden" name="preview" value="1" />
        <SectionFields grades={grades} teachers={teachers} />
        <Button type="submit" variant="outline">Preview section</Button>
      </form>
      {manual && ("error" in manual
        ? <p role="alert" className="mt-3 text-destructive">{manual.error}</p>
        : <section aria-label="Section creation preview" className="mt-3 flex flex-col gap-2 border p-3">
            <p className="font-medium">Preview — {manual.name} · {manual.gradeRow.name} · {manual.yr}</p>
            <p>Section number: {manual.number} · Adviser: {manual.adviser?.name ?? "None"}</p>
            <p>{manual.subjects.length} default subject(s) will be created as drafts:</p>
            {manual.subjects.length > 0
              ? <ul className="list-disc pl-5">{manual.subjects.map(title => <li key={title}>{title}</li>)}</ul>
              : <p>No subjects in this grade&apos;s template yet.</p>}
            {manual.warnings.map(warning => <p key={warning} role="alert" className="text-destructive">{warning}</p>)}
            <SectionForm operation="create" label="Confirm creation"
              fields={{
                gradeLevelId: manual.gradeRow.id, academicYear: manual.yr,
                number: String(manual.number), name: manual.name,
                adviserId: manual.adviser?.id ?? "",
                expectedTemplate: JSON.stringify(manual.templateEntries)
              }}
              confirmation={`Create ${manual.name} with ${manual.subjects.length} draft subjects? No students will be enrolled.`} />
          </section>)}
    </details>
    <nav className="flex flex-wrap gap-4" aria-label="Section views">
      {["active", "archived", "unassigned"].map(key => <Link key={key} className="capitalize aria-[current=page]:font-medium aria-[current=page]:underline"
        href={`/admin/sections?view=${key}`} aria-current={(view ?? "active") === key ? "page" : undefined}>{key}</Link>)}
    </nav>
    {view === "unassigned" ? <>
      <form className="flex gap-2"><input type="hidden" name="view" value="unassigned" /><Input name="q" aria-label="Student name or email" defaultValue={query} /><Button type="submit">Search</Button></form>
      <p>{students.length} students without an active section. Membership starts with an approved request.</p>
      {students.map(s => <p key={s.id}>{s.name} · {s.email}</p>)}
    </> : <>
      <form className="flex flex-wrap items-end gap-3">
        {view === "archived" && <input type="hidden" name="view" value="archived" />}
        <label>Grade<select name="grade" defaultValue={grade} className="block rounded-md border bg-background p-2"><option value="">All grades</option>
          {grades.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <label>Year<select name="year" defaultValue={year} className="block rounded-md border bg-background p-2"><option value="">All years</option>
          {[...new Set(sections.map(s => s.academicYear))].map(y => <option key={y}>{y}</option>)}</select></label>
        <label>Search<Input name="q" defaultValue={query} placeholder="Name, number, or adviser" /></label>
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      <p>{rows.length} section{rows.length === 1 ? "" : "s"} shown · {shownStudents} student{shownStudents === 1 ? "" : "s"} in shown sections.</p>
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(12rem,1fr)_2fr]">
        <div>{!rows.length && <p>No matching sections.</p>}
          {rows.map((s,i) => <div key={s.id}>
            {(rows[i-1]?.academicYear !== s.academicYear || rows[i-1]?.gradeLevelId !== s.gradeLevelId) &&
              <h2 className="mt-3 font-medium">{s.academicYear} · {s.gradeLevel.name}</h2>}
            <Link href={`?view=${s.archivedAt ? "archived" : "active"}&section=${s.id}&grade=${encodeURIComponent(String(grade ?? ""))}&year=${encodeURIComponent(String(year ?? ""))}#roster`}
              aria-current={section === s.id ? "page" : undefined} className="flex justify-between gap-2 border-b py-3 hover:underline aria-[current=page]:bg-muted">
              <span>{s.number !== null ? `${s.number} · ` : ""}{s.name}</span><span>{s._count.memberships} students</span>
            </Link>
          </div>)}
        </div>
        {typeof section === "string" && rows.some(s => s.id === section) ? <SectionDetail id={section} grades={grades} /> : <p>Select a section to view its roster and offerings.</p>}
      </div>
    </>}
  </main>;
}
