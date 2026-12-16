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
import { BrandMark } from "./brand-mark";
import type { DashboardNavItem, ShellIcon } from "./dashboard-shell";
import { ThemeToggle } from "./theme-toggle";
import { STUDENT_NAV_ITEMS, workspaceLinksForRoles } from "./workspace-config";

/**
 * Student workspace shell — Yellow Signs terminal bar (2026-12-16 spec),
 * replacing the shared DashboardShell sidebar/top-bar for `/student/*`
 * and student Settings only. Teacher/Admin keep DashboardShell.
 *
 * Distilled 2026-12-16: the enrolled-subjects search moved out of the
 * bar into the dashboard subjects header (`subject-search.tsx`) — it
 * only ever filtered that one list — and the separate account link +
 * Sign out link merged into one account menu button (Better Auth UI
 * UserButton pattern: identity label, Settings, Sign out), sign-styled
 * and fed by the verified server user props instead of a second client
 * session fetch. The `--sign-*` tokens live on this shell root
 * (arbitrary properties; Turbopack drops variable-only CSS rules) so
 * every student page shares the sign ground. Authorization stays in
 * the server layouts; workspace links are only supplied for verified
 * roles.
 */

const SHELL_ICONS: Partial<Record<ShellIcon, LucideIcon>> = {
  overview: Home,
  subjects: Book,
  calendar: CalendarDays,
  help: CircleHelp,
  learning: BookOpen,
  teaching: GraduationCap,
  admin: ShieldCheck,
};

const accountItemClass =
  "min-h-11 gap-2.5 px-3 text-sm font-bold text-[var(--sign-paper)] focus:bg-[var(--sign-yellow)] focus:text-[var(--sign-black)] data-[highlighted]:bg-[var(--sign-yellow)] data-[highlighted]:text-[var(--sign-black)]";

/**
 * Single account entry point (UserButton pattern): identity label,
 * Settings, Sign out. Tokens are re-declared on the popup because the
 * menu portal renders at the body, outside the shell root's variables.
 */
function AccountMenu({
  user,
  initials,
}: {
  user: { name: string; image?: string | null; roleLabel: string };
  initials: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex min-h-11 min-w-11 items-center justify-center gap-2.5 px-1 text-[var(--sign-paper)] transition-colors duration-200 hover:bg-[var(--sign-paper)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sign-panel)] motion-reduce:transition-none"
      >
        <span aria-hidden className="shrink-0">
          <Avatar className="size-10 rounded-none bg-[var(--sign-paper)]">
            <AvatarImage src={user.image ?? undefined} alt="" className="rounded-none" />
            <AvatarFallback className="rounded-none bg-[var(--sign-paper)] text-sm font-extrabold text-[var(--sign-black)]">
              {initials}
            </AvatarFallback>
          </Avatar>
        </span>
        <span className="hidden min-w-0 text-left leading-tight sm:block">
          <span className="block max-w-40 truncate text-sm font-bold">{user.name}</span>
          <span className="block truncate text-xs font-bold text-[var(--sign-paper)]/70">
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
        className="w-64 min-w-56 border-2 border-[var(--sign-line)] bg-[var(--sign-panel)] text-[var(--sign-paper)] shadow-none ring-0 [--sign-yellow:#FFCC00] [--sign-black:#0B0B0B] [--sign-paper:#FFFFFF] [--sign-fg:#141414] [--sign-ground:#EDEDE8] [--sign-card:#FFFFFF] [--sign-muted:#5F5F58] [--sign-focus:#0B0B0B] [--sign-panel:#0B0B0B] [--sign-line:#0B0B0B] dark:[--sign-fg:#F5F2E8] dark:[--sign-ground:#121212] dark:[--sign-card:#1E1E1E] dark:[--sign-muted:#A8A29E] dark:[--sign-focus:#FFCC00] dark:[--sign-panel:#2B2B27] dark:[--sign-line:#7A7668]"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-2.5">
            <span className="block truncate text-sm font-bold text-[var(--sign-paper)]">
              {user.name}
            </span>
            <span className="block truncate text-xs font-bold text-[var(--sign-paper)]/70">
              {user.roleLabel}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator className="bg-[var(--sign-paper)]/20" />
        <DropdownMenuItem render={<Link href="/settings/account" />} className={accountItemClass}>
          <SettingsIcon size={16} aria-hidden className="shrink-0" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-[var(--sign-paper)]/20" />
        <DropdownMenuItem render={<Link href="/auth/sign-out" />} className={accountItemClass}>
          <LogOut size={16} aria-hidden className="shrink-0" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Active rule copied from DashboardShell's ShellNavItem. */
function StudentNavLink({
  item,
  pathname,
}: {
  item: DashboardNavItem;
  pathname: string;
}) {
  const Icon = SHELL_ICONS[item.icon] ?? BookOpen;
  const active = item.exact
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(`${item.href}/`);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-14 min-w-0 flex-1 items-center justify-center gap-1 px-0.5 text-xs font-extrabold uppercase transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none sm:min-h-11 sm:flex-none sm:justify-start sm:gap-2 sm:px-4 sm:text-sm sm:tracking-wide ${
        active
          ? "bg-[var(--sign-yellow)] text-[var(--sign-black)] focus-visible:ring-[var(--sign-black)]"
          : "text-[var(--sign-paper)] hover:bg-[var(--sign-paper)]/10 focus-visible:ring-[var(--sign-yellow)] sm:text-[var(--sign-fg)] sm:hover:bg-[var(--sign-ground)] sm:focus-visible:ring-[var(--sign-focus)]"
      }`}
    >
      <Icon
        size={18}
        aria-hidden
        className="hidden size-4 shrink-0 min-[400px]:block sm:size-[18px]"
      />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

function WorkspaceChip({ item }: { item: DashboardNavItem }) {
  const Icon = SHELL_ICONS[item.icon] ?? BookOpen;
  return (
    <Link
      href={item.href}
      className="inline-flex min-h-11 items-center gap-2 border-2 border-[var(--sign-paper)]/40 px-3 text-sm font-bold text-[var(--sign-paper)] transition-colors duration-200 hover:border-[var(--sign-yellow)] hover:bg-[var(--sign-yellow)] hover:text-[var(--sign-black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sign-yellow)] motion-reduce:transition-none"
    >
      <Icon size={16} aria-hidden className="shrink-0" />
      <span>{item.label}</span>
    </Link>
  );
}

export function StudentShell({
  user,
  roles,
  children,
}: {
  user: { name: string; image?: string | null; roleLabel: string };
  roles: AppRole[];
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
    <div className="min-h-screen bg-[var(--sign-ground)] text-[var(--sign-fg)] [--sign-yellow:#FFCC00] [--sign-black:#0B0B0B] [--sign-paper:#FFFFFF] [--sign-fg:#141414] [--sign-ground:#EDEDE8] [--sign-card:#FFFFFF] [--sign-muted:#5F5F58] [--sign-focus:#0B0B0B] [--sign-panel:#0B0B0B] [--sign-line:#0B0B0B] dark:[--sign-fg:#F5F2E8] dark:[--sign-ground:#121212] dark:[--sign-card:#1E1E1E] dark:[--sign-muted:#A8A29E] dark:[--sign-focus:#FFCC00] dark:[--sign-panel:#2B2B27] dark:[--sign-line:#7A7668]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-[var(--sign-yellow)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--sign-black)] focus:outline-none"
      >
        Skip to main content
      </a>

      <header className="bg-[var(--sign-panel)] text-[var(--sign-paper)]">
        <div className="mx-auto flex w-full max-w-[1328px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-8">
          <div className="order-1 shrink-0 sm:order-none">
            <BrandMark href="/student" variant="sign" />
          </div>

          {workspaceLinks.length > 0 ? (
            <div className="order-3 flex w-full flex-wrap items-center gap-2 sm:order-none sm:w-auto">
              {workspaceLinks.map((item) => (
                <WorkspaceChip key={item.href} item={item} />
              ))}
            </div>
          ) : null}

          <div className="order-2 ml-auto flex shrink-0 items-center gap-1 sm:order-none sm:gap-2">
            <ThemeToggle variant="sign" />
            <AccountMenu user={user} initials={initials} />
          </div>
        </div>
      </header>

      <nav
        aria-label="Student"
        className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-[var(--sign-yellow)] bg-[var(--sign-panel)] pb-[env(safe-area-inset-bottom)] sm:static sm:border-t-0 sm:border-b-2 sm:border-[var(--sign-line)] sm:bg-[var(--sign-card)] sm:pb-0"
      >
        <div className="mx-auto flex w-full max-w-[1328px] sm:px-8">
          {STUDENT_NAV_ITEMS.map((item) => (
            <StudentNavLink key={item.href} item={item} pathname={pathname} />
          ))}
        </div>
      </nav>

      <div className="mx-auto w-full max-w-[1328px] px-4 py-6 pb-[calc(6rem_+_env(safe-area-inset-bottom))] sm:px-8 sm:pb-6">
        {children}
      </div>
    </div>
  );
}
