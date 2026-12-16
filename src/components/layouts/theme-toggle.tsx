"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

/**
 * Theme toggle extracted from the student workspace header so every
 * workspace top bar carries the identical control (label, pressed state,
 * icon pair, focus ring, coarse-pointer target).
 */
export function ThemeToggle({ variant = "default" }: { variant?: "default" | "sign" }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      aria-label="Toggle color theme"
      aria-pressed={resolvedTheme === "dark"}
      className={
        variant === "sign"
          ? "grid size-11 shrink-0 place-items-center rounded-none text-[var(--sign-paper)] hover:bg-[var(--sign-yellow)] hover:text-[var(--sign-black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-panel)]"
          : "grid size-10 shrink-0 place-items-center rounded-none pointer-coarse:size-11 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      }
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Moon size={18} className="dark:hidden" aria-hidden />
      <Sun size={18} className="hidden dark:block" aria-hidden />
    </button>
  );
}
