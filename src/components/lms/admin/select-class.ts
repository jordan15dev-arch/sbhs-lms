/**
 * Shared class for native <select> controls in server-action and GET forms
 * (Subjects, History). This hand-cloned string previously lived verbatim in
 * two files; the focus grammar matches the shared Input/SelectTrigger
 * (ring-coloured border + 1px ring at 50%). Client-state tables keep the
 * shared Base UI Select instead — the mechanism differs, the tokens do not.
 */
export const nativeSelectClass =
  "h-8 min-w-0 rounded-none border border-input bg-transparent px-2.5 py-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";
