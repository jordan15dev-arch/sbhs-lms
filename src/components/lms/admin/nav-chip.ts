import { cn } from "@/lib/utils";

/**
 * Shared chrome for admin navigation chips and pager links (extract: the
 * section nav, review filters, and pager previously hand-copied this string).
 * Selection is neutral (mist fill + medium weight + stronger border), never
 * Register Indigo: indigo is reserved for the committing action in context
 * (DESIGN.md, The One Voice Rule). Inactive hover is one step lighter than
 * the selected fill so hover and selection stay distinguishable, and weight —
 * not color alone — also carries the selected state.
 *
 * Focus keeps the strong ring-2 treatment these controls already had
 * (D6: never weaken focus visibility for consistency's sake); the added
 * border swap matches the shared Button/Input grammar using the same tokens.
 */
export const adminChromeFocusClass =
  "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const chipBase =
  "inline-flex items-center gap-1.5 rounded-none border text-xs whitespace-nowrap pointer-coarse:min-h-11";

export function adminNavChipClass(
  active: boolean,
  size: "default" | "sm" = "default"
): string {
  return cn(
    chipBase,
    size === "sm" ? "h-7 px-2.5" : "h-8 px-3",
    adminChromeFocusClass,
    active
      ? "border-foreground/30 bg-muted font-medium text-foreground"
      : "border-input bg-background font-normal text-foreground hover:bg-muted/50"
  );
}
