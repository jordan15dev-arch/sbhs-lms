import Link from "next/link";
import { connection } from "next/server";
import { prisma } from "@/server/db/prisma";
import { academicPageSession } from "@/lib/lms/access";
import { listGradeLevels, listSections, listSubjectDefinitions, getSectionDetail } from "@/lib/lms/section-queries";
import { approvedTeachers } from "@/lib/lms/admin-queries";
import { Picker, SectionForm } from "@/components/lms/admin/section-form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/lms/format";

export const metadata = { title: "Sections" };
export const instant = false;

type Grades = Awaited<ReturnType<typeof listGradeLevels>>;

function SectionFields({ grades, section }: {
  grades: Grades; section?: { name: string; academicYear: string; gradeLevelId: string };
}) {
  return <>
    <label>Section name<Input name="name" defaultValue={section?.name} maxLength={60} required /></label>
    <Picker name="gradeLevelId" label="Grade" rows={grades} value={section?.gradeLevelId} />
    <label>Academic year<Input name="academicYear" placeholder="2026-2027" pattern="[0-9]{4}-[0-9]{4}" defaultValue={section?.academicYear} required /></label>
  </>;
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
    {!section.archivedAt && <details>
      <summary className="cursor-pointer">Edit or archive section</summary>
      <div className="mt-3 flex flex-col gap-3">
        <SectionForm operation="edit" fields={fields} label="Save section"><SectionFields grades={grades} section={section} /></SectionForm>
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
  const { section, grade, year, view, q } = await searchParams;
  const grades = await listGradeLevels(prisma);
  const sections = await listSections(prisma, { includeArchived: true });
  const rows = sections.filter(s => (!grade || s.gradeLevelId === grade) && (!year || year === s.academicYear)
    && Boolean(s.archivedAt) === (view === "archived"));
  const query = typeof q === "string" ? q.trim() : "";
  const students = view === "unassigned" ? await prisma.user.findMany({
    where: { role: "student", sectionMemberships: { none: { endedAt: null } },
      OR: [{ name: { contains: query, mode: "insensitive" } }, { email: { contains: query, mode: "insensitive" } }] },
    orderBy: { name: "asc" }, select: { id: true, name: true, email: true }
  }) : [];
  return <main id="main-content" className="flex min-w-0 flex-col gap-5 text-sm [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-medium">Sections</h1>
      <Link href="/admin/reviews?queue=sections" className="underline">Review section requests</Link>
    </header>
    <GradeSettings grades={grades} />
    <details className="border-b pb-4">
      <summary className="cursor-pointer font-medium">New section</summary>
      <p className="my-3">The grade template creates draft offerings without teachers.</p>
      <SectionForm operation="create" label="Create section"><SectionFields grades={grades} /></SectionForm>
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
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(12rem,1fr)_2fr]">
        <div>{!rows.length && <p>No matching sections.</p>}
          {rows.map((s,i) => <div key={s.id}>
            {(rows[i-1]?.academicYear !== s.academicYear || rows[i-1]?.gradeLevelId !== s.gradeLevelId) &&
              <h2 className="mt-3 font-medium">{s.academicYear} · {s.gradeLevel.name}</h2>}
            <Link href={`?view=${s.archivedAt ? "archived" : "active"}&section=${s.id}&grade=${encodeURIComponent(String(grade ?? ""))}&year=${encodeURIComponent(String(year ?? ""))}#roster`}
              aria-current={section === s.id ? "page" : undefined} className="flex justify-between gap-2 border-b py-3 hover:underline aria-[current=page]:bg-muted">
              {s.name}<span>{s._count.memberships} students</span>
            </Link>
          </div>)}
        </div>
        {typeof section === "string" && rows.some(s => s.id === section) ? <SectionDetail id={section} grades={grades} /> : <p>Select a section to view its roster and offerings.</p>}
      </div>
    </>}
  </main>;
}
