import { connection } from "next/server";

import { SubjectStateBadge } from "@/components/lms/admin/status-badge";
import { Badge } from "@/components/ui/badge";
import {
  Empty, EmptyDescription, EmptyHeader, EmptyTitle,
} from "@/components/ui/empty";
import {
  CreateSubjectForm, PublishSubjectForm, ReassignTeacherForm,
} from "@/components/lms/admin/subject-forms";
import { gradeLevelLabel } from "@/lib/lms/grade-level";
import { academicPageSession } from "@/lib/lms/access";
import { adminSubjects, approvedTeachers } from "@/lib/lms/admin-queries";

export const metadata = { title: "Subjects" };

export const instant = false;

export default async function AdminSubjectsPage() {
  await connection();
  await academicPageSession(["admin"]);
  const [subjects, teachers] = await Promise.all([adminSubjects(), approvedTeachers()]);

  return (
    <main id="main-content" className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-xl font-medium">Subjects</h1>
        <p className="text-sm text-muted-foreground">
          Create a subject and assign its teacher. New subjects start as drafts; students can only
          request published subjects. Publishing makes a subject available in the student catalogue
          for enrollment requests; unpublishing stops new requests and removes it from the catalogue
          without affecting existing enrollments. Reassigning a subject transfers its management to
          the chosen teacher immediately.
        </p>
      </header>

      <section aria-label="Create a subject" className="space-y-3">
        <h2 className="text-sm font-medium">New subject</h2>
        <CreateSubjectForm teachers={teachers} />
      </section>

      <section aria-label="All subjects" className="space-y-2">
        <h2 className="text-sm font-medium">All subjects</h2>
        {subjects.length ? (
          <ul>
            {subjects.map(subject => (
              <li key={subject.id} className="space-y-2 border-b py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{subject.title}</p>
                  <Badge variant="outline">{gradeLevelLabel(subject.gradeLevel)}</Badge>
                  <SubjectStateBadge published={subject.published}>Draft</SubjectStateBadge>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {subject.enrollmentCount} enrollment{subject.enrollmentCount === 1 ? "" : "s"}
                  </span>
                </div>
                {subject.description ? (
                  <p className="text-sm text-muted-foreground">{subject.description}</p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  Teacher: {subject.teacherName} ({subject.teacherEmail})
                </p>
                <div className="flex flex-wrap items-start gap-2">
                  <ReassignTeacherForm
                    subjectId={subject.id}
                    teacherId={subject.teacherId ?? ""}
                    teachers={teachers}
                    subjectTitle={subject.title}
                    currentTeacher={{ id: subject.teacherId ?? "", name: subject.teacherName, email: subject.teacherEmail }}
                  />
                  <PublishSubjectForm subjectId={subject.id} published={subject.published} subjectTitle={subject.title} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No subjects yet</EmptyTitle>
              <EmptyDescription>Create the first subject above and assign its teacher.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
    </main>
  );
}
