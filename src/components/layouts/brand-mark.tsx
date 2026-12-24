import Image from "next/image";
import Link from "next/link";

import seal from "@/images/san-bartolome-highschool-logo.webp";

/**
 * School branding extracted from the student workspace sidebar header:
 * official seal + SBHS / Learning Management lockup. `compact` renders the
 * seal alone for the top bar on narrow viewports (where the sidebar —
 * and its full lockup — is hidden in a sheet).
 */
export function BrandMark({
  href,
  compact = false,
  variant = "default",
}: {
  href: string;
  compact?: boolean;
  /**
   * `sign` = Yellow Signs terminal-bar lockup (legacy student shell);
   * `canon` = student-overhaul lockup (grade-themed focus, ov muted).
   */
  variant?: "default" | "sign" | "canon";
}) {
  const sign = variant === "sign";
  const canon = variant === "canon";
  return (
    <Link
      href={href}
      // Full lockup takes its accessible name from visible text; the
      // compact seal-only variant needs an explicit label (axe
      // label-content-name-mismatch otherwise, verified 2026-12-14).
      aria-label={compact ? "SBHS home" : undefined}
      className={
        sign
          ? "flex items-center gap-3 px-1 py-1.5 text-[var(--sign-paper)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-panel)]"
          : canon
            ? "flex items-center gap-3 rounded-[10px] px-2 py-1.5 text-[var(--ov-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ov-card)]"
            : "flex items-center gap-3 px-2 py-1.5 group-data-[collapsible=icon]:justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      }
    >
      {sign ? (
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center bg-[var(--sign-paper)] p-1"
        >
          <Image
            src={seal}
            alt=""
            width={40}
            height={40}
            priority
            className="size-full rounded-none object-contain"
          />
        </span>
      ) : (
        <Image
          src={seal}
          alt=""
          width={40}
          height={40}
          priority
          className={
            canon
              ? "size-10 shrink-0 rounded-full object-contain"
              : "size-10 shrink-0 rounded-none object-contain"
          }
        />
      )}
      {compact ? null : (
        <span className={sign || canon ? undefined : "group-data-[collapsible=icon]:hidden"}>
          <strong
            className={
              sign ? "[font-family:var(--font-display)] text-lg leading-none" : undefined
            }
          >
            SBHS
          </strong>
          <small
            className={
              sign
                ? "block text-xs font-bold text-[var(--sign-paper)]/70"
                : canon
                  ? "block text-xs font-semibold text-[var(--ov-muted)]"
                  : "block text-muted-foreground"
            }
          >
            Learning Management
          </small>
        </span>
      )}
    </Link>
  );
}
