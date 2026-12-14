"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

/**
 * Section nav for the dashboard shell. Highlighting the current route needs
 * the pathname, so this is the one client piece of the layout.
 */
export function DashboardNav({ showTeaching, showAdmin = false }: {
  showTeaching: boolean;
  showAdmin?: boolean;
}) {
  const pathname = usePathname();

  const links = [
    { href: "/home", label: "Overview" },
    { href: "/student/subjects", label: "Browse subjects" }
  ];

  if (showTeaching) {
    links.push({ href: "/teacher", label: "Teaching" });
  }

  if (showAdmin) {
    links.push({ href: "/admin", label: "Administration" });
  }

  return (
    <nav aria-label="Dashboard" className="flex flex-wrap items-center gap-4">
      {links.map((link) => {
        const active =
          link.href === "/home"
            ? pathname === link.href
            : pathname.startsWith(link.href);

        return (
          <Link
            key={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4",
              active && "font-medium text-foreground underline"
            )}
            href={link.href}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
