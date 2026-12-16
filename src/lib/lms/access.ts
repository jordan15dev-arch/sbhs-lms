import { headers } from "next/headers";

import { auth } from "@/server/auth/auth";
import { prisma } from "@/server/db/prisma";
import { academicRoles, hasAnyRole, type AppRole } from "@/lib/roles";
import { redirect } from "next/navigation";
import { canDownloadUnscanned } from "./attachment-demo";
import type {
  Enrollment,
  Subject
} from "@/generated/prisma/client";

export type AccessFailure = "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND";

export type AccessResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: AccessFailure };

/** Resolved through the call, so TypeScript picks the `{ headers }` overload. */
async function readSession() {
  return auth.api.getSession({ headers: await headers() });
}

type SessionData = NonNullable<Awaited<ReturnType<typeof readSession>>>;

/**
 * True while an administrator is impersonating this session's user. Academic
 * writes are blocked during impersonation (owner decision, Option C): support
 * stays read-only and teaching attribution is never masked behind the target.
 */
export function isImpersonatedSession(session: SessionData): boolean {
  const record = session.session as unknown as Record<string, unknown> | undefined;
  return typeof record?.impersonatedBy === "string" && record.impersonatedBy.length > 0;
}

export function allowsDemoDownloads(session: SessionData) {
  return canDownloadUnscanned(session.user.id, isImpersonatedSession(session));
}

/** One session read per call; ids from form data are never trusted. */
export async function requireSession(roles?: AppRole[]): Promise<AccessResult<SessionData>> {
  const session = await readSession();

  if (!session) {
    return { ok: false, reason: "UNAUTHENTICATED" };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, emailVerified: true, banned: true, banExpires: true, teacherReview: true }
  });
  const allowed = user ? academicRoles(user) : [];
  if (!allowed.length || (roles && !roles.some(role => allowed.includes(role)))) {
    return { ok: false, reason: "FORBIDDEN" };
  }
  return { ok: true, data: { ...session, user: { ...session.user, role: allowed.join(",") } } };
}

export async function academicPageSession(roles?: AppRole[]) {
  const result = await requireSession(roles);
  if (!result.ok) {
    redirect(result.reason === "UNAUTHENTICATED" ? "/auth/sign-in" : "/onboarding/role");
  }
  return result.data;
}

/**
 * Viewer gate (Option C read-only oversight): the owner teacher or any admin
 * may VIEW a subject. Writes must use requireSubjectTeacher instead.
 */
export async function requireSubjectManager(
  subjectId: string
): Promise<AccessResult<{ session: SessionData; subject: Subject }>> {
  const access = await requireSession(["teacher", "admin"]);

  if (!access.ok) {
    return access;
  }

  // `access.data` is the Better Auth `{ session, user }` pair.
  const session = access.data;
  const isAdmin = hasAnyRole(session.user.role, ["admin"]);

  const subject = await prisma.subject.findUnique({ where: { id: subjectId } });

  if (!subject) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  if (!isAdmin && subject.teacherId !== session.user.id) {
    return { ok: false, reason: "FORBIDDEN" };
  }

  return { ok: true, data: { session, subject } };
}

/**
 * Writer gate (Option C): only the assigned teacher may mutate a subject.
 * Administrators are read-only overseers and never pass, even though they
 * pass the viewer gate above; impersonated sessions never pass either.
 */
export async function requireSubjectTeacher(
  subjectId: string
): Promise<AccessResult<{ session: SessionData; subject: Subject }>> {
  const access = await requireSession(["teacher"]);
  if (!access.ok) return access;
  const session = access.data;
  if (isImpersonatedSession(session)) return { ok: false, reason: "FORBIDDEN" };
  const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
  if (!subject) return { ok: false, reason: "NOT_FOUND" };
  if (subject.teacherId !== session.user.id) return { ok: false, reason: "FORBIDDEN" };
  return { ok: true, data: { session, subject } };
}

/** Only a verified enrollment grants access to a subject. */
export async function requireStudentEnrollment(subjectId: string): Promise<
  AccessResult<{
    session: SessionData;
    subject: Subject;
    enrollment: Enrollment;
  }>
> {
  const access = await requireSession(["student"]);

  if (!access.ok) {
    return access;
  }

  const session = access.data;

  const subject = await prisma.subject.findUnique({ where: { id: subjectId } });

  if (!subject) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  const enrollment = await prisma.enrollment.findUnique({
    where: {
      reviewStatus: "APPROVED",
      studentId_subjectId: {
        studentId: session.user.id,
        subjectId
      }
    }
  });

  if (!enrollment) {
    return { ok: false, reason: "FORBIDDEN" };
  }

  return { ok: true, data: { session, subject, enrollment } };
}

/** Shared copy so access failures read the same everywhere. */
export function accessErrorMessage(reason: AccessFailure): string {
  switch (reason) {
    case "UNAUTHENTICATED":
      return "You need to sign in to continue.";
    case "FORBIDDEN":
      return "You do not have permission to do that.";
    case "NOT_FOUND":
      return "That item could not be found.";
  }
}
