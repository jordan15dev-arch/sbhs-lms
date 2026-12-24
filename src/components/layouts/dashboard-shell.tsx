"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Book,
  BookOpen,
  CalendarDays,
  CircleHelp,
  GraduationCap,
  History,
  Home,
  LogOut,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { canonSidebarClass, signSidebarClass } from "@/components/sign/sign-classes";
import { BrandMark } from "./brand-mark";
import { ThemeToggle } from "./theme-toggle";

/**
 * Shared application shell extracted from the original student workspace
 * (now `StudentShell`): collapsible sidebar with school branding, top bar
 * with trigger + compact brand + theme toggle, role-gated cross-workspace
 * footer links, and the account footer button. Workspace differences are
 * configuration only: navigation items (icon keys keep server layouts from
 * passing component references across the RSC boundary), the brand home
 * target, an optional top-bar search slot, and the account role label.
 * Authorization stays where it always was — each route layout gates on
 * the session before rendering this shell, and footer links are only
 * supplied for workspaces the verified roles permit.
 */
export type ShellIcon =
  | "overview"
  | "reviews"
  | "users"
  | "subjects"
  | "history"
  | "teaching"
  | "learning"
  | "calendar"
  | "help"
  | "admin";

const SHELL_ICONS: Record<ShellIcon, LucideIcon> = {
  overview: Home,
  reviews: ShieldCheck,
  users: Users,
  subjects: Book,
  history: History,
  teaching: GraduationCap,
  learning: BookOpen,
  calendar: CalendarDays,
  help: CircleHelp,
  admin: ShieldCheck,
};

export type DashboardNavItem = {
  href: string;
  label: string;
  icon: ShellIcon;
  /** Pending count, announced as text with the label — never color alone. */
  badge?: number;
  /** Active only on an exact path match (e.g. /admin vs /admin/reviews). */
  exact?: boolean;
  /**
   * Explicit active override for routes whose context is not in the URL
   * (e.g. Teacher module/lesson/assessment pages, where the subject is
   * resolved from data). Falls back to path matching when undefined.
   */
  isActive?: boolean;
};

export type DashboardNavGroup = {
  label: string;
  items: DashboardNavItem[];
};

export type DashboardShellProps = {
  /**
   * "sign" renders the Yellow Signs variant used by the Teacher
   * workspace (2026-12-16): same sidebar structure and behaviour,
   * sign-token chrome. "canon" renders the student canon variant
   * (2026-12-24 Teacher parity): same structure, `--ov-*` chrome with
   * the neutral grade theme. Default keeps the Register rendering
   * (Admin, non-teacher Settings).
   */
  variant?: "default" | "sign" | "canon";
  /** Sidebar brand target and compact top-bar brand target. */
  brandHref: string;
  /** Sidebar navigation groups, rendered top to bottom. */
  navGroups: DashboardNavGroup[];
  /** Cross-workspace footer links; only include role-permitted ones. */
  workspaceLinks?: DashboardNavItem[];
  headerSearch?: ReactNode;
  user: { name: string; image?: string | null; roleLabel: string };
  children: ReactNode;
};

function ShellNavItem({
  item,
  pathname,
  sign = false,
  canon = false,
}: {
  item: DashboardNavItem;
  pathname: string;
  sign?: boolean;
  canon?: boolean;
}) {
  const Icon = SHELL_ICONS[item.icon];
  const active =
    item.isActive ??
    (item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`));
  const pending = item.badge && item.badge > 0 ? item.badge : 0;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={item.href} aria-current={active ? "page" : undefined} />}
        isActive={active}
        tooltip={pending ? `${item.label} (${pending} pending)` : item.label}
        className={
          canon
            ? "min-h-11 rounded-[10px] px-3 text-sm font-semibold"
            : sign
              ? "min-h-11 px-3 text-sm font-bold"
              : undefined
        }
      >
        <Icon />
        <span>{item.label}</span>
      </SidebarMenuButton>
      {pending ? <SidebarMenuBadge className="tabular-nums">{pending}</SidebarMenuBadge> : null}
    </SidebarMenuItem>
  );
}

export function DashboardShell({
  variant = "default",
  brandHref,
  navGroups,
  workspaceLinks = [],
  headerSearch,
  user,
  children,
}: DashboardShellProps) {
  const sign = variant === "sign";
  const canon = variant === "canon";
  const pathname = usePathname();
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
  return (
    <SidebarProvider
      className={canon ? canonSidebarClass : sign ? signSidebarClass : undefined}
      style={
        {
          // Sign nav items are bolder/larger; give long subject titles
          // room instead of truncating (Teacher sign/canon variants).
          // Canon matches the student rail's 264px.
          "--sidebar-width": canon
            ? "264px"
            : sign
              ? "clamp(240px,17vw,300px)"
              : "clamp(220px,15vw,278px)",
          "--sidebar-width-mobile": "18rem",
        } as CSSProperties
      }
    >
      <a
        href="#main-content"
        className={
          canon
            ? "sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-[10px] focus:bg-[var(--ov-accent)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--ov-accent-fg)] focus:outline-none"
            : sign
              ? "sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-[var(--sign-yellow)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--sign-black)] focus:outline-none"
              : "sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-ring"
        }
      >
        Skip to main content
      </a>
      <Sidebar
        collapsible="icon"
        mobileContentClassName={canon ? canonSidebarClass : sign ? signSidebarClass : undefined}
      >
        <SidebarHeader>
          <BrandMark href={brandHref} variant={canon ? "canon" : sign ? "sign" : "default"} />
        </SidebarHeader>
        <SidebarContent>
          {navGroups
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <SidebarGroup key={group.label}>
                <SidebarGroupLabel
                  className={
                    canon
                      ? "text-xs font-bold tracking-wide text-[var(--ov-muted)] uppercase"
                      : sign
                        ? "text-xs font-bold tracking-wide text-[var(--sign-paper)]/70 uppercase"
                        : undefined
                  }
                >
                  {group.label}
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.items.map((item) => (
                      <ShellNavItem key={item.href} item={item} pathname={pathname} sign={sign} canon={canon} />
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            {workspaceLinks.map((item) => {
              const Icon = SHELL_ICONS[item.icon];
              return (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    render={<Link href={item.href} />}
                    tooltip={item.label}
                    className={
                      canon
                        ? "min-h-11 rounded-[10px] px-3 text-sm font-semibold"
                        : sign
                          ? "min-h-11 px-3 text-sm font-bold"
                          : undefined
                    }
                  >
                    <Icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link href="/auth/sign-out" />}
                tooltip="Sign out"
                className={
                  canon
                    ? "min-h-11 rounded-[10px] px-3 text-sm font-semibold"
                    : sign
                      ? "min-h-11 px-3 text-sm font-bold"
                      : undefined
                }
              >
                <LogOut />
                <span>Sign out</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <div
            className={
              canon
                ? "border-t border-[var(--ov-line)] pt-2"
                : sign
                  ? "border-t border-[var(--sign-paper)]/20 pt-2"
                  : "border-t pt-2"
            }
          >
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  size="lg"
                  render={<Link href="/settings/account" />}
                  tooltip={user.name}
                  className={canon ? "min-h-11 rounded-[10px] px-3" : sign ? "min-h-11 px-3" : undefined}
                >
                  <Avatar
                    className={
                      canon
                        ? "size-8 shrink-0 rounded-full bg-[var(--ov-tint)]"
                        : sign
                          ? "size-8 shrink-0 rounded-none bg-[var(--sign-paper)]"
                          : "size-8 rounded-none"
                    }
                  >
                    <AvatarImage
                      src={user.image ?? undefined}
                      alt=""
                      className={canon ? "rounded-full" : "rounded-none"}
                    />
                    <AvatarFallback
                      className={
                        canon
                          ? "rounded-full bg-[var(--ov-tint)] text-sm font-extrabold text-[var(--ov-tint-fg)]"
                          : sign
                            ? "rounded-none bg-[var(--sign-paper)] text-sm font-extrabold text-[var(--sign-black)]"
                            : "rounded-none"
                      }
                    >
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <span className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate font-medium">{user.name}</span>
                    <span
                      className={
                        canon
                          ? "truncate text-xs text-[var(--ov-muted)]"
                          : sign
                            ? "truncate text-xs text-[var(--sign-paper)]/70"
                            : "text-muted-foreground truncate text-xs"
                      }
                    >
                      {user.roleLabel}
                    </span>
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </div>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <div
        className={
          canon
            ? "relative flex min-w-0 flex-1 flex-col bg-[var(--ov-ground)] text-[var(--ov-fg)]"
            : sign
              ? "relative flex min-w-0 flex-1 flex-col bg-[var(--sign-ground)] text-[var(--sign-fg)]"
              : "relative flex min-w-0 flex-1 flex-col bg-muted"
        }
      >
        <header
          className={
            canon
              ? "flex min-h-[70px] items-center gap-4 border-b border-[var(--ov-line)] bg-[var(--ov-card)] px-4 text-[var(--ov-fg)] sm:px-8"
              : sign
                ? "flex min-h-[70px] items-center gap-4 border-b-2 border-[var(--sign-line)] bg-[var(--sign-panel)] px-4 text-[var(--sign-paper)] sm:px-8"
                : "flex min-h-[70px] items-center gap-4 border-b bg-card px-4 sm:px-8"
          }
        >
          <SidebarTrigger
            className={
              canon
                ? "pointer-coarse:size-11 rounded-[10px] text-[var(--ov-fg)] hover:bg-[var(--ov-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ov-focus)]"
                : sign
                  ? "pointer-coarse:size-11 text-[var(--sign-paper)] hover:bg-[var(--sign-paper)]/10 hover:text-[var(--sign-paper)] focus-visible:ring-[var(--sign-yellow)]"
                  : "pointer-coarse:size-11"
            }
          />
          <div className="lg:hidden">
            <BrandMark
              href={brandHref}
              compact
              variant={canon ? "canon" : sign ? "sign" : "default"}
            />
          </div>
          {headerSearch}
          <div className="ms-auto flex shrink-0 items-center">
            <ThemeToggle variant={canon ? "canon" : sign ? "sign" : "default"} />
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1328px] px-4 py-6 sm:px-8">{children}</div>
      </div>
    </SidebarProvider>
  );
}
