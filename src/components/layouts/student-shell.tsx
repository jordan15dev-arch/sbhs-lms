"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Book,
  BookOpen,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  GraduationCap,
  Home,
  LogOut,
  Settings as SettingsIcon,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import type { AppRole } from "@/lib/roles";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { gradeThemeTokensClass } from "@/components/dashboard/grade-color";
import { signTokensClass, studentOverhaulBaseTokensClass } from "@/components/sign/sign-classes";
import { BrandMark } from "./brand-mark";
import type { DashboardNavItem, ShellIcon } from "./dashboard-shell";
import { ThemeToggle } from "./theme-toggle";
import { STUDENT_NAV_ITEMS, workspaceLinksForRoles } from "./workspace-config";

/**
 * Student workspace shell — category-standard overhaul (2026-12-23,
 * impeccable canon round): a slim top bar + bottom tab bar on phones
 * and a left rail on desktop, in the student's grade-themed accent.
 * Destinations, the account menu, and the theme toggle are unchanged
 * controls; only their presentation moved to the standard patterns.
 * The legacy `--sign-*` tokens stay declared on the root so the other
 * student surfaces keep rendering exactly as before.
 */

const SHELL_ICONS: Partial<Record<ShellIcon, LucideIcon>> = {
  overview: Home,
  subjects: Book,
  users: Users,
  calendar: CalendarDays,
  help: CircleHelp,
  learning: BookOpen,
  teaching: GraduationCap,
  admin: ShieldCheck,
};

const accountItemClass =
  "min-h-11 gap-2.5 px-3 text-sm font-semibold text-[var(--ov-fg)] focus:bg-[var(--ov-tint)] focus:text-[var(--ov-tint-fg)] data-[highlighted]:bg-[var(--ov-tint)] data-[highlighted]:text-[var(--ov-tint-fg)]";

/**
 * Single account entry point (UserButton pattern): identity label,
 * Settings, Sign out. Tokens are re-declared on the popup because the
 * menu portal renders at the body, outside the shell root's variables.
 */
function AccountMenu({
  user,
  initials,
  themeGrade,
}: {
  user: { name: string; image?: string | null; roleLabel: string };
  initials: string;
  themeGrade?: string | null;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-[10px] px-1.5 text-[var(--ov-fg)] transition-colors duration-200 hover:bg-[var(--ov-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] motion-reduce:transition-none"
      >
        <span aria-hidden className="shrink-0">
          <Avatar className="size-10">
            <AvatarImage src={user.image ?? undefined} alt="" className="rounded-full" />
            <AvatarFallback className="rounded-full bg-[var(--ov-tint)] text-sm font-extrabold text-[var(--ov-tint-fg)]">
              {initials}
            </AvatarFallback>
          </Avatar>
        </span>
        <span className="hidden min-w-0 text-left leading-tight sm:block">
          <span className="block max-w-40 truncate text-sm font-bold">{user.name}</span>
          <span className="block truncate text-xs font-semibold text-[var(--ov-muted)]">
            {user.roleLabel}
          </span>
        </span>
        <span className="sr-only sm:hidden">
          {user.name}, {user.roleLabel}
        </span>
        <span className="sr-only">, account menu</span>
        <ChevronDown size={16} aria-hidden className="hidden shrink-0 sm:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className={`w-64 min-w-56 rounded-xl border border-[var(--ov-line)] bg-[var(--ov-card)] text-[var(--ov-fg)] shadow-xl ${studentOverhaulBaseTokensClass} ${gradeThemeTokensClass(themeGrade)}`}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-2.5">
            <span className="block truncate text-sm font-bold">{user.name}</span>
            <span className="block truncate text-xs font-semibold text-[var(--ov-muted)]">
              {user.roleLabel}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator className="bg-[var(--ov-line)]" />
        <DropdownMenuItem render={<Link href="/settings/account" />} className={accountItemClass}>
          <SettingsIcon size={16} aria-hidden className="shrink-0" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-[var(--ov-line)]" />
        <DropdownMenuItem render={<Link href="/auth/sign-out" />} className={accountItemClass}>
          <LogOut size={16} aria-hidden className="shrink-0" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StudentNavLink({
  item,
  pathname,
  variant,
}: {
  item: DashboardNavItem;
  pathname: string;
  variant: "tab" | "rail";
}) {
  const Icon = SHELL_ICONS[item.icon] ?? BookOpen;
  const active = item.exact
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(`${item.href}/`);
  if (variant === "tab") {
    return (
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ov-focus)] motion-reduce:transition-none ${
          active
            ? "text-[var(--ov-accent-text)]"
            : "text-[var(--ov-muted)] hover:text-[var(--ov-fg)]"
        }`}
      >
        <Icon size={20} aria-hidden className="shrink-0" />
        <span className="w-full text-center leading-tight">{item.label}</span>
        <span
          aria-hidden
          className={`size-1 rounded-full ${active ? "bg-[var(--ov-accent-text)]" : "invisible"}`}
        />
      </Link>
    );
  }
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-sm font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] motion-reduce:transition-none ${
        active
          ? "bg-[var(--ov-tint)] text-[var(--ov-tint-fg)]"
          : "text-[var(--ov-fg)] hover:bg-[var(--ov-ground)]"
      }`}
    >
      <Icon size={18} aria-hidden className="shrink-0" />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

function WorkspaceChip({ item }: { item: DashboardNavItem }) {
  const Icon = SHELL_ICONS[item.icon] ?? BookOpen;
  return (
    <Link
      href={item.href}
      className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--ov-line)] bg-[var(--ov-card)] px-3 text-sm font-semibold text-[var(--ov-fg)] transition-colors duration-200 hover:border-[var(--ov-accent)] hover:text-[var(--ov-accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)] motion-reduce:transition-none"
    >
      <Icon size={16} aria-hidden className="shrink-0" />
      <span>{item.label}</span>
    </Link>
  );
}

export function StudentShell({
  user,
  roles,
  themeGrade,
  children,
}: {
  user: { name: string; image?: string | null; roleLabel: string };
  roles: AppRole[];
  /** Grade code theming the accent; null falls back to the blue default. */
  themeGrade?: string | null;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const workspaceLinks = workspaceLinksForRoles(roles).filter(
    (link) => !link.href.startsWith("/student"),
  );
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
  return (
    <div
      className={`min-h-screen bg-[var(--ov-ground)] text-[var(--ov-fg)] ${signTokensClass} ${studentOverhaulBaseTokensClass} ${gradeThemeTokensClass(themeGrade)}`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-[10px] focus:bg-[var(--ov-accent)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--ov-accent-fg)] focus:outline-none"
      >
        Skip to main content
      </a>

      <div className="lg:grid lg:min-h-screen lg:grid-cols-[264px_minmax(0,1fr)]">
        <aside className="hidden border-r border-[var(--ov-line)] bg-[var(--ov-card)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
          <div className="border-b border-[var(--ov-line)] p-4">
            <BrandMark href="/student" variant="canon" />
          </div>
          <nav aria-label="Student" className="flex flex-col gap-1 p-3">
            {STUDENT_NAV_ITEMS.map((item) => (
              <StudentNavLink key={item.href} item={item} pathname={pathname} variant="rail" />
            ))}
          </nav>
          {workspaceLinks.length > 0 ? (
            <div className="flex flex-col gap-2 px-3 pb-2">
              {workspaceLinks.map((item) => (
                <WorkspaceChip key={item.href} item={item} />
              ))}
            </div>
          ) : null}
          <div className="mt-auto flex items-center gap-1 border-t border-[var(--ov-line)] p-3">
            <ThemeToggle variant="canon" />
            <AccountMenu user={user} initials={initials} themeGrade={themeGrade} />
          </div>
        </aside>

        <div className="min-w-0">
          <header className="sticky top-0 z-40 border-b border-[var(--ov-line)] bg-[var(--ov-card)] lg:hidden">
            <div className="flex items-center gap-1 px-3 py-2">
              <BrandMark href="/student" variant="canon" />
              <div className="ml-auto flex shrink-0 items-center gap-1">
                <ThemeToggle variant="canon" />
                <AccountMenu user={user} initials={initials} themeGrade={themeGrade} />
              </div>
            </div>
            {workspaceLinks.length > 0 ? (
              <div className="flex flex-wrap gap-2 px-4 pb-3">
                {workspaceLinks.map((item) => (
                  <WorkspaceChip key={item.href} item={item} />
                ))}
              </div>
            ) : null}
          </header>

          <div className="mx-auto w-full max-w-[1200px] px-4 py-6 pb-[calc(6rem_+_env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8 lg:pb-10">
            {children}
          </div>

          {/* Bottom tab bar renders after main content in DOM order
              (critique F15): it is fixed-positioned, so keyboard and
              screen-reader users reach the page task before the tabs. */}
          <nav
            aria-label="Student"
            className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--ov-line)] bg-[var(--ov-card)] pb-[env(safe-area-inset-bottom)] lg:hidden"
          >
            <div className="flex w-full px-1">
              {STUDENT_NAV_ITEMS.map((item) => (
                <StudentNavLink key={item.href} item={item} pathname={pathname} variant="tab" />
              ))}
            </div>
          </nav>
        </div>
      </div>
    </div>
  );
}
