"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { adminNavChipClass } from "./nav-chip";

/**
 * Administration section nav (Reviews | Users | Subjects | History).
 * Client only for usePathname; the Reviews item carries the combined
 * pending count so waiting work is visible from every section.
 */
export function AdminSectionNav({ pendingTotal }: { pendingTotal: number }) {
  const pathname = usePathname();
  const links = [
    { href: "/admin", label: "Reviews", badge: pendingTotal },
    { href: "/admin/users", label: "Users", badge: 0 },
    { href: "/admin/subjects", label: "Subjects", badge: 0 },
    { href: "/admin/history", label: "History", badge: 0 },
  ];

  return (
    <nav aria-label="Administration" className="flex flex-wrap gap-2">
      {links.map(link => {
        const active = link.href === "/admin"
          ? pathname === link.href
          : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={adminNavChipClass(active)}
          >
            {link.label}
            {link.badge > 0 ? (
              <span className="tabular-nums">· {link.badge} pending</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
