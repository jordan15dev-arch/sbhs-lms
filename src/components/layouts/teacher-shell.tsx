"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import type { TeacherNavContext } from "@/lib/lms/teacher-queries";
import { TERM_ORDER, termLabel, type TermValue } from "@/lib/lms/terms";
import { DashboardShell, type DashboardNavGroup, type DashboardNavItem } from "./dashboard-shell";
import { workspaceLinksForRoles } from "./workspace-config";

/**
 * Teacher workspace shell configuration. Subject navigation comes from the
 * server layout's authorized dashboard query (owned subjects; all subjects
 * for admins). Subject/term context is resolved from the pathname first
 * (/teacher/subjects/:id/terms/:term/…) and, on nested module, lesson, and
 * assessment routes whose URLs carry no subject segment, from the
 * server-built id maps — so the sidebar highlights correctly at every
 * depth without extra client fetching. The Terms group appears only
 * inside a subject, keeping the sidebar shallow.
 */
export type TeacherShellSubject = {
  id: string;
  title: string;
  pendingGrading: number;
};

function resolveContext(
  pathname: string,
  context: TeacherNavContext,
): { subjectId: string | null; term: TermValue | null } {
  const segments = pathname.split("/").filter(Boolean);
  // ["teacher", "subjects", subjectId, "terms", term, …]
  if (segments[1] === "subjects" && segments[2]) {
    const term = segments[3] === "terms" && segments[4] ? (segments[4] as TermValue) : null;
    return { subjectId: segments[2], term };
  }
  // ["teacher", "modules", moduleId]
  if (segments[1] === "modules" && segments[2]) {
    const found = context.moduleSubject[segments[2]];
    return found ? { subjectId: found.subjectId, term: found.term } : { subjectId: null, term: null };
  }
  // ["teacher", "lessons", lessonId]
  if (segments[1] === "lessons" && segments[2]) {
    const moduleId = context.lessonModule[segments[2]];
    const found = moduleId ? context.moduleSubject[moduleId] : undefined;
    return found ? { subjectId: found.subjectId, term: found.term } : { subjectId: null, term: null };
  }
  // ["teacher", "assessments", assessmentId]
  if (segments[1] === "assessments" && segments[2]) {
    const found = context.assessmentSubject[segments[2]];
    return found ? { subjectId: found.subjectId, term: found.term } : { subjectId: null, term: null };
  }
  return { subjectId: null, term: null };
}

export function TeacherShell({
  user,
  isAdmin,
  subjects,
  context,
  children,
}: {
  user: { name: string; image?: string | null; roleLabel: string };
  isAdmin: boolean;
  subjects: TeacherShellSubject[];
  context: TeacherNavContext;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { subjectId, term } = resolveContext(pathname, context);
  const activeSubject = subjects.find((subject) => subject.id === subjectId);

  const teachingGroup: DashboardNavGroup = {
    label: isAdmin ? "Academic Oversight" : "Teaching",
    items: [
      { href: "/teacher", label: "Overview", icon: "teaching", exact: true },
      { href: "/teacher/students", label: "Students", icon: "users" },
    ],
  };

  const subjectItems: DashboardNavItem[] = subjects.map((subject) => ({
    href: `/teacher/subjects/${subject.id}`,
    label: subject.title,
    icon: "subjects",
    badge: subject.pendingGrading,
    isActive: subjectId ? subject.id === subjectId : undefined,
  }));

  const groups: DashboardNavGroup[] = [teachingGroup];
  if (subjectItems.length > 0) {
    groups.push({ label: "Subjects", items: subjectItems });
  }
  if (subjectId) {
    groups.push({
      label: activeSubject?.title ?? "Subject",
      items: TERM_ORDER.map((value) => ({
        href: `/teacher/subjects/${subjectId}/terms/${value}`,
        label: termLabel(value),
        icon: "calendar" as const,
        isActive: term ? term === value : undefined,
      })),
    });
  }

  const workspaceLinks = workspaceLinksForRoles(isAdmin ? ["admin"] : ["teacher"]).filter(
    (link) => link.href !== "/teacher",
  );

  return (
    <DashboardShell
      variant="canon"
      brandHref="/teacher"
      navGroups={groups}
      workspaceLinks={workspaceLinks}
      user={user}
    >
      {children}
    </DashboardShell>
  );
}
