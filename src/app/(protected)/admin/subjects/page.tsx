import { connection } from "next/server";

import { SubjectStateBadge } from "@/components/lms/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import {
  Empty, EmptyDescription, EmptyHeader, EmptyTitle,
} from "@/components/ui/empty";
import {
  CreateSubjectForm, PublishSubjectForm, ReassignTeacherForm,
} from "@/components/lms/admin/subject-forms";
import Link from "next/link";
import { listGradeLevels, listSubjectDefinitions } from "@/lib/lms/section-queries";
import { prisma } from "@/server/db/prisma";
import { Picker, SectionForm } from "@/components/lms/admin/section-form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { academicPageSession } from "@/lib/lms/access";
import { adminSubjectsPage, approvedTeachers, parsePage } from "@/lib/lms/admin-queries";

export const metadata = { title: "Subjects" };

export const instant = false;

export default async function AdminSubjectsPage({ searchParams }: PageProps<"/admin/subjects">) {
  await connection();
  await academicPageSession(["admin"]);
  const params = await searchParams;
  const str = (v: string | string[] | undefined) => typeof v === "string" && v ? v : undefined;
  const [paged, teachers, grades, definitions, sectionYears, offeringYears] = await Promise.all([
    adminSubjectsPage({
      grade: str(params.grade), year: str(params.year),
      sectionId: str(params.section), q: str(params.q),
      page: parsePage(str(params.page))
    }),
    approvedTeachers(), listGradeLevels(prisma), listSubjectDefinitions(prisma),
    prisma.section.findMany({ select: { academicYear: true }, distinct: ["academicYear"] }),
    prisma.subject.findMany({
      where: { academicYear: { not: null } },
      select: { academicYear: true }, distinct: ["academicYear"]
    })
  ]);
  const { rows: subjects, total, page, pageCount } = paged;
  const years = [...new Set([
    ...sectionYears.map(s => s.academicYear),
    ...offeringYears.map(s => s.academicYear).filter((y): y is string => !!y)
  ])].sort().reverse();
  const pageHref = (target: number) => {
    const qs = new URLSearchParams();
    if (params.grade) qs.set("grade", String(params.grade));
    if (params.year) qs.set("year", String(params.year));
    if (params.section) qs.set("section", String(params.section));
    if (params.q) qs.set("q", String(params.q));
    qs.set("page", String(target));
    return `/admin/subjects?${qs.toString()}`;
  };
  const pageWindow = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter(n => n >= 1 && n <= pageCount).sort((a, b) => a - b);

  return (
    <main id="main-content" className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-xl font-medium">Subjects</h1>
        <p className="text-sm text-muted-foreground">
          Define each subject once. Each section has its own offering, teacher and academic records.
          Publishing enrolls current section members. Unpublishing keeps existing enrollments.
          Reassigning a subject transfers its management to the chosen teacher immediately.
          {" "}<Link className="underline" href="/admin/sections">Manage sections and templates</Link>
        </p>
      </header>

      <details className="text-sm"><summary className="cursor-pointer font-medium">Subject definitions ({definitions.length})</summary>
        <div className="mt-3 flex flex-col gap-3">
          <SectionForm operation="definition" label="Add definition">
            <label>Subject title<Input name="title" maxLength={200} required /></label>
            <Picker name="gradeLevelId" label="Grade" rows={grades} />
            <label>Description<Input name="description" /></label>
          </SectionForm>
          <p>Edits apply to future offerings. Existing offerings keep their titles and descriptions.</p>
          {definitions.map(d => <details key={d.id}><summary className="cursor-pointer">{d.gradeLevel.name} · {d.title} ({d._count.offerings} offerings)</summary>
            <SectionForm operation="editDefinition" label="Save definition" fields={{ subjectDefinitionId: d.id }}>
              <label>Title<Input name="title" maxLength={200} required defaultValue={d.title} /></label>
              <Picker name="gradeLevelId" label="Grade" rows={d._count.offerings ? [d.gradeLevel] : grades} value={d.gradeLevelId} />
              <label>Description<Input name="description" defaultValue={d.description ?? ""} /></label>
            </SectionForm>
          </details>)}
        </div>
      </details>
      <details className="text-sm"><summary className="mb-3 cursor-pointer font-medium">New offering without a section</summary>
        <CreateSubjectForm teachers={teachers} definitions={definitions.map(d => ({ id: d.id, name: `${d.gradeLevel.name} · ${d.title}` }))} />
      </details>
      <form className="flex flex-wrap items-center gap-3 text-sm">
        {params.section && <input type="hidden" name="section" value={String(params.section)} />}
        <select aria-label="Grade" className="rounded-md border bg-background p-2" name="grade" defaultValue={params.grade}>
          <option value="">All grades</option>{grades.map(g => <option key={g.id} value={g.code}>{g.name}</option>)}
        </select>
        <select aria-label="Year" className="rounded-md border bg-background p-2" name="year" defaultValue={params.year}>
          <option value="">All years</option>{years.map(y => <option key={y}>{y}</option>)}
        </select>
        <label>Search<Input name="q" defaultValue={typeof params.q === "string" ? params.q : ""} placeholder="Subject title" /></label>
        <Button type="submit" variant="outline">Filter</Button>
        <Link href="/admin/subjects" className="underline">Show all offerings</Link>
      </form>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {total} subject{total === 1 ? "" : "s"} · Page {page} of {pageCount}
      </p>

      <section aria-label="All subjects" className="space-y-2">
        <h2 className="text-sm font-medium">All subjects</h2>
        {subjects.length ? (
          <ul>
            {definitions.map(d => subjects.some(s => s.definitionId === d.id) && <li key={d.id}>
              <h3 className="mt-5 font-medium">{d.gradeLevel.name} · {d.title}</h3>
              {subjects.filter(s => s.definitionId === d.id).map(subject => (
              <article key={subject.id} className="flex min-w-0 flex-col gap-2 border-b py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{subject.title}</p>
                  <Badge variant="outline">{subject.gradeName}</Badge>
                  <span>{subject.section?.name ?? "Unassigned"} · {subject.section?.academicYear ?? subject.year ?? "Year unspecified"}</span>
                  <SubjectStateBadge published={subject.published}>Draft</SubjectStateBadge>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {subject.enrollmentCount} enrollment{subject.enrollmentCount === 1 ? "" : "s"}
                  </span>
                </div>
                {subject.description ? (
                  <p className="text-sm text-muted-foreground">{subject.description}</p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  Teacher: {subject.teacherName} {subject.teacherEmail && `(${subject.teacherEmail})`}
                </p>
                <div className="flex flex-wrap items-start gap-2">
                  <ReassignTeacherForm
                    subjectId={subject.id}
                    teacherId={subject.teacherId ?? ""}
                    teachers={teachers}
                    subjectTitle={subject.title}
                    currentTeacher={subject.teacherId ? { id: subject.teacherId, name: subject.teacherName, email: subject.teacherEmail } : undefined}
                  />
                  {subject.teacherId && <PublishSubjectForm subjectId={subject.id} published={subject.published} subjectTitle={subject.title} />}
                </div>
              </article>
            ))}</li>)}
          </ul>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No matching offerings</EmptyTitle>
              <EmptyDescription>Check filters or create a subject definition and an offering.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
      {pageCount > 1 && <nav aria-label="Subjects pagination" className="flex flex-wrap items-center gap-2 text-sm">
        {page > 1
          ? <Link className="inline-flex min-h-6 items-center px-2 underline" href={pageHref(page - 1)} aria-label="Previous page">Previous</Link>
          : <span aria-disabled="true" className="inline-flex min-h-6 items-center px-2 text-muted-foreground">Previous</span>}
        {pageWindow.map((n, i) => <span key={n} className="inline-flex items-center gap-2">
          {i > 0 && pageWindow[i - 1] < n - 1 && <span aria-hidden="true" className="text-muted-foreground">…</span>}
          {n === page
            ? <span aria-current="page" className="inline-flex min-h-6 items-center px-2 font-medium">{n}</span>
            : <Link className="inline-flex min-h-6 items-center px-2 underline" href={pageHref(n)} aria-label={`Page ${n}`}>{n}</Link>}
        </span>)}
        {page < pageCount
          ? <Link className="inline-flex min-h-6 items-center px-2 underline" href={pageHref(page + 1)} aria-label="Next page">Next</Link>
          : <span aria-disabled="true" className="inline-flex min-h-6 items-center px-2 text-muted-foreground">Next</span>}
      </nav>}
    </main>
  );
}
