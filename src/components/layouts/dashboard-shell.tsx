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

function ShellNavItem({ item, pathname }: { item: DashboardNavItem; pathname: string }) {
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
      >
        <Icon />
        <span>{item.label}</span>
      </SidebarMenuButton>
      {pending ? <SidebarMenuBadge className="tabular-nums">{pending}</SidebarMenuBadge> : null}
    </SidebarMenuItem>
  );
}

export function DashboardShell({
  brandHref,
  navGroups,
  workspaceLinks = [],
  headerSearch,
  user,
  children,
}: DashboardShellProps) {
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
      style={
        {
          "--sidebar-width": "clamp(220px,15vw,278px)",
          "--sidebar-width-mobile": "18rem",
        } as CSSProperties
      }
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-ring"
      >
        Skip to main content
      </a>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <BrandMark href={brandHref} />
        </SidebarHeader>
        <SidebarContent>
          {navGroups
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <SidebarGroup key={group.label}>
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.items.map((item) => (
                      <ShellNavItem key={item.href} item={item} pathname={pathname} />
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
                  <SidebarMenuButton render={<Link href={item.href} />} tooltip={item.label}>
                    <Icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
            <SidebarMenuItem>
              <SidebarMenuButton render={<Link href="/auth/sign-out" />} tooltip="Sign out">
                <LogOut />
                <span>Sign out</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <div className="border-t pt-2">
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  size="lg"
                  render={<Link href="/settings/account" />}
                  tooltip={user.name}
                >
                  <Avatar className="size-8 rounded-none">
                    <AvatarImage src={user.image ?? undefined} alt="" className="rounded-none" />
                    <AvatarFallback className="rounded-none">{initials}</AvatarFallback>
                  </Avatar>
                  <span className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate font-medium">{user.name}</span>
                    <span className="text-muted-foreground truncate text-xs">{user.roleLabel}</span>
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </div>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <div className="relative flex min-w-0 flex-1 flex-col bg-muted">
        <header className="flex min-h-[70px] items-center gap-4 border-b bg-card px-4 sm:px-8">
          <SidebarTrigger className="pointer-coarse:size-11" />
          <div className="lg:hidden">
            <BrandMark href={brandHref} compact />
          </div>
          {headerSearch}
          <div className="ms-auto flex shrink-0 items-center">
            <ThemeToggle />
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1328px] px-4 py-6 sm:px-8">{children}</div>
      </div>
    </SidebarProvider>
  );
}
