"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

/**
 * Theme toggle extracted from the student workspace header so every
 * workspace top bar carries the identical control (label, pressed state,
 * icon pair, focus ring, coarse-pointer target).
 */
export function ThemeToggle({
  variant = "default",
}: {
  variant?: "default" | "sign" | "canon";
}) {
  const { resolvedTheme, setTheme } = useTheme();
  // Mount-gate the pressed state: next-themes resolves a stored dark
  // preference only on the client, so rendering it during hydration
  // mismatches the server's `false` (critique B1).
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return (
    <button
      type="button"
      aria-label="Toggle color theme"
      aria-pressed={mounted && resolvedTheme === "dark"}
      className={
        variant === "sign"
          ? "grid size-11 shrink-0 place-items-center rounded-none text-[var(--sign-paper)] hover:bg-[var(--sign-yellow)] hover:text-[var(--sign-black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-panel)]"
          : variant === "canon"
            ? "grid size-11 shrink-0 place-items-center rounded-[10px] text-[var(--ov-fg)] transition-colors hover:bg-[var(--ov-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] motion-reduce:transition-none"
            : "grid size-10 shrink-0 place-items-center rounded-none pointer-coarse:size-11 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      }
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Moon size={18} className="dark:hidden" aria-hidden />
      <Sun size={18} className="hidden dark:block" aria-hidden />
    </button>
  );
}
