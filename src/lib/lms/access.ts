import { headers } from "next/headers";

import { auth } from "@/server/auth/auth";
import { prisma } from "@/server/db/prisma";
import { academicRoles, hasAnyRole, type AppRole } from "@/lib/roles";
import { redirect } from "next/navigation";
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

/** The owner teacher or any admin may manage a subject. */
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
