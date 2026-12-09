"use server";

import { markLessonRead as markLessonReadWork } from "@/lib/lms/student-actions";

/** Route-level wrapper: a "use server" file may only export async functions. */
export async function markLessonRead(formData: FormData): Promise<void> {
  return markLessonReadWork(formData);
}
