"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Book, CalendarDays, CircleHelp, GraduationCap, Home, LogOut, Search, ShieldCheck, X } from "lucide-react";
import { Suspense, type CSSProperties, type ReactNode } from "react";

import { BrandMark } from "./brand-mark";
import { ThemeToggle } from "./theme-toggle";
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
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger
} from "@/components/ui/sidebar";

const navigation = [
  { href: "/student", label: "Overview", icon: Home },
  { href: "/student/subjects", label: "Browse subjects", icon: Book },
  { href: "/student/calendar", label: "Deadlines", icon: CalendarDays },
  { href: "/student/help", label: "Help", icon: CircleHelp }
];

const searchFormClass =
  "flex min-w-0 flex-1 items-center gap-2 focus-within:outline-none focus-within:ring-2 focus-within:ring-ring";
const searchInputClass =
  "h-10 w-full max-w-sm bg-transparent py-2 text-sm outline-none pointer-coarse:h-11";

/** Header search seeded from `?q` so the active query stays visible. */
function SearchField() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const query = searchParams.get("q") ?? "";

  return (
    <form action="/student" role="search" className={searchFormClass}>
      <Search size={18} aria-hidden />
      <input
        key={query}
        name="q"
        type="search"
        aria-label="Search enrolled subjects"
        placeholder="Search your enrolled subjects…"
        defaultValue={query}
        className={searchInputClass}
      />
      {query ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => router.push("/student")}
          className="grid size-8 shrink-0 place-items-center pointer-coarse:size-11 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X size={16} aria-hidden />
        </button>
      ) : null}
    </form>
  );
}

function SearchFallback() {
  return (
    <form action="/student" role="search" className={searchFormClass}>
      <Search size={18} aria-hidden />
      <input
        name="q"
        type="search"
        aria-label="Search enrolled subjects"
        placeholder="Search your enrolled subjects…"
        className={searchInputClass}
      />
    </form>
  );
}

export function StudentWorkspace({ name, image, teaching, admin, children }: {
  name: string; image?: string | null; teaching: boolean; admin: boolean; children: ReactNode;
}) {
  const pathname = usePathname();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join("").toUpperCase();
  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "clamp(220px,15vw,278px)",
          "--sidebar-width-mobile": "18rem"
        } as CSSProperties
      }
    >
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-ring">Skip to main content</a>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <BrandMark href="/student" />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {navigation.map(({ href, label, icon: Icon }) => {
                  const active = pathname === href || (href !== "/student" && pathname.startsWith(href + "/"));
                  return (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton
                        render={<Link href={href} aria-current={active ? "page" : undefined} />}
                        isActive={active}
                        tooltip={label}
                      >
                        <Icon />
                        <span>{label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            {teaching ? (
              <SidebarMenuItem>
                <SidebarMenuButton render={<Link href="/teacher" />} tooltip="Teaching">
                  <GraduationCap />
                  <span>Teaching</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : null}
            {admin ? (
              <SidebarMenuItem>
                <SidebarMenuButton render={<Link href="/admin" />} tooltip="Administration">
                  <ShieldCheck />
                  <span>Administration</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : null}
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
                  render={<Link href="/settings/account" aria-label="Account settings" />}
                  tooltip={name}
                >
                  <Avatar className="size-8 rounded-none">
                    <AvatarImage src={image ?? undefined} alt="" className="rounded-none" />
                    <AvatarFallback className="rounded-none">{initials}</AvatarFallback>
                  </Avatar>
                  <span className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate font-medium">{name}</span>
                    <span className="text-muted-foreground truncate text-xs">Student</span>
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
          <Suspense fallback={<SearchFallback />}>
            <SearchField />
          </Suspense>
          <ThemeToggle />
        </header>
        <div className="mx-auto w-full max-w-[1328px] px-4 py-6 sm:px-8">{children}</div>
      </div>
    </SidebarProvider>
  );
}
