"use server";

import {
  saveDraft as saveDraftWork,
  submitAssessment as submitAssessmentWork
} from "@/lib/lms/student-actions";

/** Route-level wrappers: a "use server" file may only export async functions. */
export async function saveDraft(
  prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  return saveDraftWork(prevState, formData);
}

export async function submitAssessment(
  prevState: unknown,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  return submitAssessmentWork(prevState, formData);
}
