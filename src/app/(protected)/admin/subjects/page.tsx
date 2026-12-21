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
import { adminSubjects, approvedTeachers } from "@/lib/lms/admin-queries";

export const metadata = { title: "Subjects" };

export const instant = false;

export default async function AdminSubjectsPage({ searchParams }: PageProps<"/admin/subjects">) {
  await connection();
  await academicPageSession(["admin"]);
  const [all, teachers, grades, definitions, params] = await Promise.all([
    adminSubjects(), approvedTeachers(), listGradeLevels(prisma), listSubjectDefinitions(prisma), searchParams
  ]);
  const subjects = all.filter(s => (!params.section || s.section?.id === params.section)
    && (!params.grade || s.gradeLevel === params.grade) && (!params.year || (s.section?.academicYear ?? s.year) === params.year));
  const years = [...new Set(all.map(s => s.section?.academicYear ?? s.year).filter((y): y is string => !!y))].sort().reverse();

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
        <select aria-label="Grade" className="rounded-md border bg-background p-2" name="grade" defaultValue={params.grade}>
          <option value="">All grades</option>{grades.map(g => <option key={g.id} value={g.code}>{g.name}</option>)}
        </select>
        <select aria-label="Year" className="rounded-md border bg-background p-2" name="year" defaultValue={params.year}>
          <option value="">All years</option>{years.map(y => <option key={y}>{y}</option>)}
        </select>
        <Button type="submit" variant="outline">Filter</Button>
        <Link href="/admin/subjects" className="underline">Show all offerings</Link>
      </form>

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
    </main>
  );
}
