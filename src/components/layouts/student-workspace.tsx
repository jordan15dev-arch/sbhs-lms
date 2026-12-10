"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import seal from "@/images/san-bartolome-highschool-logo.webp";
import { Book, CalendarDays, Home, LogOut, Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import type { ReactNode } from "react";

const navigation = [
  { href: "/student", label: "Overview", icon: Home },
  { href: "/student/subjects", label: "My subjects", icon: Book },
  { href: "/student/calendar", label: "Calendar", icon: CalendarDays }
];

export function StudentWorkspace({ name, teaching, admin, children }: {
  name: string; teaching: boolean; admin: boolean; children: ReactNode;
}) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join("").toUpperCase();
  const avatar = <span className="grid size-10 shrink-0 place-items-center rounded-full bg-pink-100 text-xs font-bold text-blue-700">{initials}</span>;
  return <div className="min-h-screen bg-[#f7f9fa] text-slate-950 dark:bg-slate-950 dark:text-slate-50 lg:grid lg:grid-cols-[clamp(220px,15vw,278px)_1fr]">
    <aside className="flex flex-col border-b bg-card lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-b-0">
      <Link href="/student" aria-label="SBSH home" className="flex items-center gap-3 border-b px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-inset dark:focus-visible:ring-blue-300">
        <Image src={seal} alt="" width={40} height={40} priority className="size-10 shrink-0 rounded-full object-contain" />
        <span><strong>SBSH</strong><small className="block text-muted-foreground">Learning Management</small></span>
      </Link>
      <div className="hidden items-center gap-3 rounded-xl bg-muted p-3 lg:mx-4 lg:mt-5 lg:flex">
        {avatar}<div className="min-w-0"><b className="block truncate text-sm">{name}</b><small>Student</small></div>
      </div>
      <p className="mx-7 mt-7 hidden text-xs font-semibold text-muted-foreground lg:block">Workspace</p>
      <nav aria-label="Student workspace" className="flex flex-wrap gap-1 px-3 py-2 lg:flex-col lg:p-4">
        {navigation.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || (href !== "/student" && pathname.startsWith(href + "/"));
          return <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2 rounded-lg px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-inset dark:focus-visible:ring-blue-300 ${active ? "bg-pink-100 font-semibold text-blue-700" : "hover:bg-muted"}`}>
            <Icon size={18} aria-hidden />{label}</Link>;
        })}
        {teaching && <Link className="rounded-lg px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-inset dark:focus-visible:ring-blue-300 lg:hidden" href="/teacher">Teaching</Link>}
        {admin && <Link className="rounded-lg px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-inset dark:focus-visible:ring-blue-300 lg:hidden" href="/admin">Administration</Link>}
      </nav>
      <div className="mt-auto hidden flex-col gap-3 px-7 py-6 text-sm lg:flex">
        {teaching && <Link className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 dark:focus-visible:ring-blue-300" href="/teacher">Teaching</Link>}
        {admin && <Link className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 dark:focus-visible:ring-blue-300" href="/admin">Administration</Link>}
        <Link href="/auth/sign-out" className="flex items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 dark:focus-visible:ring-blue-300"><LogOut size={16} />Sign out</Link>
      </div>
    </aside>
    <div className="min-w-0">
      <header className="flex min-h-[70px] items-center gap-4 border-b bg-card px-4 sm:px-8">
        <form action="/student" className="flex min-w-0 flex-1 items-center gap-2 rounded-md focus-within:outline-none focus-within:ring-2 focus-within:ring-blue-700 dark:focus-within:ring-blue-300" role="search">
          <Search size={18} aria-hidden /><input name="q" type="search" aria-label="Search enrolled subjects" placeholder="Search your subjects…" className="h-10 w-full max-w-sm bg-transparent py-2 text-sm outline-none" />
        </form>
        <button type="button" aria-label="Toggle color theme" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 dark:focus-visible:ring-blue-300"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <Moon size={18} className="dark:hidden" /><Sun size={18} className="hidden dark:block" />
        </button>
        <Link href="/auth/sign-out" aria-label="Sign out" className="grid size-10 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 dark:focus-visible:ring-blue-300 lg:hidden"><LogOut size={18} /></Link>
        <Link href="/settings/account" aria-label="Account settings" className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 dark:focus-visible:ring-blue-300">{avatar}</Link>
      </header>
      <div className="mx-auto max-w-[1328px] px-4 py-6 sm:px-8">{children}</div>
    </div>
  </div>;
}
