"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WorkflowForm } from "@/components/lms/workflow-form";
import {
  createSubjectState, reassignSubjectState, setPublishedState,
} from "@/app/(protected)/admin/actions";
import type { ActionResult } from "@/lib/lms/action-result";
import { GRADE_LEVELS, gradeLevelLabel } from "@/lib/lms/grade-level";

const selectClass =
  "h-8 min-w-0 rounded-none border border-input bg-transparent px-2.5 py-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";

export type TeacherOption = { id: string; name: string; email: string };

/** Admin subject creation (OPEN-2): draft minimal fields, approved teacher. */
export function CreateSubjectForm({ teachers }: { teachers: TeacherOption[] }) {
  const [result, submit, pending] = useActionState<ActionResult, FormData>(
    async (prev, formData) => {
      const committed = await createSubjectState(prev, formData);
      if (committed.ok) {
        const title = String(formData.get("title") ?? "").trim();
        toast.success(
          title ? `Draft subject "${title}" created.` : "Draft subject created.",
          { id: "subject-created" }
        );
      }
      return committed;
    },
    { ok: true }
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (result.ok) formRef.current?.reset();
  }, [result]);

  return (
    <form ref={formRef} action={submit} className="grid gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="subject-title">Title</Label>
        <Input id="subject-title" name="title" required placeholder="e.g. Science 8" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="subject-grade">Grade level</Label>
        <select id="subject-grade" name="gradeLevel" defaultValue="GRADE_10" className={`${selectClass} w-full`}>
          {GRADE_LEVELS.map(level => (
            <option key={level} value={level}>{gradeLevelLabel(level)}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="subject-teacher">Teacher</Label>
        <select id="subject-teacher" name="teacherId" required defaultValue="" className={`${selectClass} w-full`}>
          <option value="" disabled>Choose an approved teacher</option>
          {teachers.map(teacher => (
            <option key={teacher.id} value={teacher.id}>{teacher.name} ({teacher.email})</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor="subject-description">Description (optional)</Label>
        <Textarea id="subject-description" name="description" rows={2} />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button
          type="submit"
          disabled={pending || !teachers.length}
          aria-describedby={!teachers.length ? "subject-no-teachers" : undefined}
        >
          {pending ? "Creating…" : "Create draft subject"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Starts as a draft. The assigned teacher builds the curriculum in their workspace;
          publish here when it is ready.
        </p>
      </div>
      {!result.ok && (
        <p role="alert" className="text-xs text-destructive sm:col-span-2">{result.error}</p>
      )}
      {!teachers.length && (
        <p id="subject-no-teachers" className="text-xs text-muted-foreground sm:col-span-2">
          No approved teachers yet. Approve a teacher request first; subjects can only be assigned to them.
        </p>
      )}
    </form>
  );
}

/** Inline teacher reassignment for one subject row. */
export function ReassignTeacherForm({ subjectId, teacherId, teachers, subjectTitle }: {
  subjectId: string;
  teacherId: string;
  teachers: TeacherOption[];
  subjectTitle: string;
}) {
  return (
    <WorkflowForm
      action={reassignSubjectState}
      fields={{ subjectId }}
      label="Reassign"
      successMessage={`Teacher reassigned for ${subjectTitle}.`}
    >
      <label className="sr-only" htmlFor={`reassign-${subjectId}`}>Teacher for {subjectTitle}</label>
      <select
        id={`reassign-${subjectId}`}
        name="teacherId"
        defaultValue={teacherId}
        className={`${selectClass} w-auto min-w-44`}
      >
        {teachers.map(teacher => (
          <option key={teacher.id} value={teacher.id}>{teacher.name}</option>
        ))}
      </select>
    </WorkflowForm>
  );
}

/** Publish/unpublish one subject row. */
export function PublishSubjectForm({ subjectId, published, subjectTitle }: {
  subjectId: string;
  published: boolean;
  subjectTitle: string;
}) {
  return (
    <WorkflowForm
      action={setPublishedState}
      fields={{ subjectId, published: String(!published) }}
      label={published ? "Unpublish" : "Publish"}
      successMessage={published
        ? `${subjectTitle} unpublished.`
        : `${subjectTitle} published. Students can now request enrollment.`}
    />
  );
}
