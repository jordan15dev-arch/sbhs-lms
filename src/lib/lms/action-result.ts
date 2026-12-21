export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string; field?: "content" | "link" };

export type FormAction = (
  prevState: ActionResult,
  formData: FormData
) => Promise<ActionResult>;

export const OK: ActionResult = { ok: true };

export function failure(error: string): ActionResult {
  return { ok: false, error };
}

/** First non-empty string field, trimmed, or null. */
export function optionalText(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function requiredText(value: FormDataEntryValue | null): string | null {
  return optionalText(value);
}
