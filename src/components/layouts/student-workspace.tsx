"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import seal from "@/images/san-bartolome-highschool-logo.webp";
import { Book, CalendarDays, CircleHelp, Home, LogOut, Moon, Search, Sun, X } from "lucide-react";
import { useTheme } from "next-themes";
import { Suspense, type ReactNode } from "react";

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

export function StudentWorkspace({ name, teaching, admin, children }: {
  name: string; teaching: boolean; admin: boolean; children: ReactNode;
}) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join("").toUpperCase();
  const avatar = <span className="grid size-10 shrink-0 place-items-center rounded-none bg-muted text-xs font-bold text-foreground">{initials}</span>;
  return <div className="relative min-h-screen bg-muted text-foreground lg:grid lg:grid-cols-[clamp(220px,15vw,278px)_1fr]">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:outline-2 focus:outline-ring">Skip to main content</a>
    <aside className="flex flex-col border-b bg-card lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-b-0">
      <Link href="/student" aria-label="SBSH home" className="flex items-center gap-3 border-b px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <Image src={seal} alt="" width={40} height={40} priority className="size-10 shrink-0 rounded-none object-contain" />
        <span><strong>SBSH</strong><small className="block text-muted-foreground">Learning Management</small></span>
      </Link>
      <div className="hidden items-center gap-3 rounded-none bg-muted p-3 lg:mx-4 lg:mt-5 lg:flex">
        {avatar}<div className="min-w-0"><b className="block truncate text-sm">{name}</b><small>Student</small></div>
      </div>
      <p className="mx-7 mt-7 hidden text-xs font-semibold text-muted-foreground lg:block">Workspace</p>
      <nav aria-label="Student workspace" className="flex flex-wrap gap-1 px-3 py-2 lg:flex-col lg:p-4">
        {navigation.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || (href !== "/student" && pathname.startsWith(href + "/"));
          return <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2 rounded-none px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${active ? "bg-muted font-semibold text-foreground" : "hover:bg-muted"}`}>
            <Icon size={18} aria-hidden />{label}</Link>;
        })}
        {teaching && <Link className="rounded-none px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:hidden" href="/teacher">Teaching</Link>}
        {admin && <Link className="rounded-none px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:hidden" href="/admin">Administration</Link>}
      </nav>
      <div className="mt-auto hidden flex-col gap-3 px-7 py-6 text-sm lg:flex">
        {teaching && <Link className="rounded-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" href="/teacher">Teaching</Link>}
        {admin && <Link className="rounded-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" href="/admin">Administration</Link>}
        <Link href="/auth/sign-out" className="flex items-center gap-2 rounded-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><LogOut size={16} />Sign out</Link>
      </div>
    </aside>
    <div className="min-w-0">
      <header className="flex min-h-[70px] items-center gap-4 border-b bg-card px-4 sm:px-8">
        <Suspense fallback={<SearchFallback />}>
          <SearchField />
        </Suspense>
        <button type="button" aria-label="Toggle color theme" aria-pressed={resolvedTheme === "dark"} className="grid size-10 shrink-0 place-items-center rounded-none pointer-coarse:size-11 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <Moon size={18} className="dark:hidden" /><Sun size={18} className="hidden dark:block" />
        </button>
        <Link href="/auth/sign-out" aria-label="Sign out" className="grid size-10 shrink-0 place-items-center rounded-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"><LogOut size={18} /></Link>
        <Link href="/settings/account" aria-label="Account settings" className="shrink-0 rounded-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{avatar}</Link>
      </header>
      <div className="mx-auto max-w-[1328px] px-4 py-6 sm:px-8">{children}</div>
    </div>
  </div>;
}
