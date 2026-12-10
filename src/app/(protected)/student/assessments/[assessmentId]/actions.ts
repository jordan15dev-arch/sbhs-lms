"use server";

import {
  saveDraft as saveDraftWork,
  submitAssessment as submitAssessmentWork
} from "@/lib/lms/student-actions";
import type { ActionResult } from "@/lib/lms/action-result";

/** Route-level wrappers: a "use server" file may only export async functions. */
export async function saveDraft(
  prevState: unknown,
  formData: FormData
): Promise<ActionResult> {
  return saveDraftWork(prevState, formData);
}

export async function submitAssessment(
  prevState: unknown,
  formData: FormData
): Promise<ActionResult> {
  return submitAssessmentWork(prevState, formData);
}
