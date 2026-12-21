"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { nativeSelectClass } from "@/components/lms/admin/select-class";
import { WorkflowForm } from "@/components/lms/workflow-form";
import {
  createSubjectState, reassignSubjectState, setPublishedState,
} from "@/app/(protected)/admin/actions";
import type { ActionResult } from "@/lib/lms/action-result";

export type TeacherOption = { id: string; name: string; email: string };

/** Admin subject creation (OPEN-2): draft minimal fields, approved teacher. */
export function CreateSubjectForm({ teachers, definitions }: {
  teachers: TeacherOption[]; definitions: {id: string; name: string}[];
}) {
  const [result, submit, pending] = useActionState<ActionResult, FormData>(
    async (prev, formData) => {
      const committed = await createSubjectState(prev, formData);
      if (committed.ok) {
        const title = definitions.find(d => d.id === formData.get("subjectDefinitionId"))?.name;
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
        <Label htmlFor="subject-definition">Subject definition</Label>
        <select id="subject-definition" name="subjectDefinitionId" required defaultValue="" className={`${nativeSelectClass} w-full`}>
          <option value="" disabled>Choose a definition</option>
          {definitions.map(level => (
            <option key={level.id} value={level.id}>{level.name}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="subject-teacher">Teacher</Label>
        <select id="subject-teacher" name="teacherId" required defaultValue="" className={`${nativeSelectClass} w-full`}>
          <option value="" disabled>Choose an approved teacher</option>
          {teachers.map(teacher => (
            <option key={teacher.id} value={teacher.id}>{teacher.name} ({teacher.email})</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label htmlFor="subject-year">Academic year (optional)</Label>
        <Input id="subject-year" name="academicYear" placeholder="2026-2027" />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button
          type="submit"
          disabled={pending || !teachers.length || !definitions.length}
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

/**
 * Teacher reassignment for one subject row (outline: row utility). Choosing
 * a teacher arms a confirmation dialog because reassignment transfers
 * subject management immediately (F15/D3). The server action stays the
 * authority: a selection that went stale while the dialog was open (e.g.
 * the teacher became ineligible) fails there, the dialog stays open with
 * the selection and error preserved, duplicate submits are blocked while
 * pending, and success is toasted only on a server-confirmed commit.
 */
export function ReassignTeacherForm({ subjectId, teacherId, teachers, subjectTitle, currentTeacher }: {
  subjectId: string;
  teacherId: string;
  teachers: TeacherOption[];
  subjectTitle: string;
  /** Current assigned teacher when no longer in the approved list (name/email from the subject row). */
  currentTeacher?: TeacherOption;
}) {
  const [selectedTeacherId, setSelectedTeacherId] = useState(teacherId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [failedForTeacherId, setFailedForTeacherId] = useState<string | null>(null);
  const [result, submit, pending] = useActionState<ActionResult, FormData>(
    async (prev, formData) => {
      const committed = await reassignSubjectState(prev, formData);
      if (committed.ok) {
        toast.success(`Teacher ${teacherId ? "reassigned" : "assigned"} for ${subjectTitle}.`, { id: `reassign-${subjectId}` });
        setConfirmOpen(false);
        setFailedForTeacherId(null);
      } else {
        setFailedForTeacherId(String(formData.get("teacherId") ?? ""));
      }
      return committed;
    },
    { ok: true }
  );
  const currentInList = teachers.find(teacher => teacher.id === teacherId);
  const currentOption = currentInList
    ?? (currentTeacher ? { ...currentTeacher, id: teacherId } : undefined);
  const selectedTeacher = teachers.find(teacher => teacher.id === selectedTeacherId)
    ?? (selectedTeacherId === teacherId ? currentOption : undefined);
  const teacherLabel = (teacher: TeacherOption | undefined) =>
    teacher ? `${teacher.name} (${teacher.email})` : "the current teacher";
  const showFailure = !result.ok && failedForTeacherId === selectedTeacherId;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="sr-only" htmlFor={`reassign-${subjectId}`}>Teacher for {subjectTitle}</label>
        <select
          id={`reassign-${subjectId}`}
          value={selectedTeacherId}
          onChange={event => setSelectedTeacherId(event.target.value)}
          className={`${nativeSelectClass} w-auto max-w-full`}
        >
          {!teacherId && <option value="" disabled>Choose a teacher</option>}
          {teachers.map(teacher => (
            <option key={teacher.id} value={teacher.id}>{teacher.name} ({teacher.email})</option>
          ))}
          {!currentInList && currentOption ? (
            <option value={teacherId} disabled>
              {currentOption.name} ({currentOption.email}) — current teacher (no longer eligible)
            </option>
          ) : null}
        </select>
        <Button
          type="button"
          variant="outline"
          disabled={pending || !selectedTeacher || selectedTeacherId === teacherId}
          onClick={() => setConfirmOpen(true)}
        >
          {teacherId ? "Reassign" : "Assign teacher"}
        </Button>
        {!teachers.length ? (
          <span className="text-xs text-muted-foreground">No approved teachers available.</span>
        ) : !currentInList && currentOption ? (
          <span className="text-xs text-muted-foreground">
            {currentOption.name} is the current teacher but is no longer eligible. Choose another teacher to reassign.
          </span>
        ) : null}
      </div>
      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && pending) return;
          setConfirmOpen(open);
        }}
      >
        <AlertDialogContent>
          <form action={submit} className="flex flex-col gap-3">
            <input type="hidden" name="subjectId" value={subjectId} />
            <input type="hidden" name="teacherId" value={selectedTeacherId} />
            <AlertDialogHeader>
              <AlertDialogTitle>{teacherId ? "Reassign" : "Assign"} {subjectTitle}?</AlertDialogTitle>
              <AlertDialogDescription>
                {teacherId ? `This transfers management of ${subjectTitle} from ${teacherLabel(currentOption)} to ${teacherLabel(selectedTeacher)} immediately. The previous teacher will no longer manage this subject.`
                  : `${teacherLabel(selectedTeacher)} will manage ${subjectTitle}.`} The change is recorded in History.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {showFailure ? (
              <p role="alert" className="text-xs text-destructive">{result.error}</p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={pending} onClick={() => setConfirmOpen(false)}>
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction type="submit" disabled={pending}>
                {pending ? "Saving…" : teacherId ? "Reassign subject" : "Confirm assignment"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Publish/unpublish one subject row (outline: row utility). */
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
      buttonVariant="outline"
      successMessage={published
        ? `${subjectTitle} unpublished.`
        : `${subjectTitle} published.`}
    />
  );
}
