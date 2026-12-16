/**
 * Role helpers shared by gated server components.
 *
 * Roles come from Better Auth's admin plugin (`admin()` in `lib/auth.ts`):
 * "teacher", "student", or "admin". Self-registered users have no role until
 * they pick one at `/onboarding/role`.
 */
export type AppRole = "teacher" | "student" | "admin";

/** Teacher is a request, never a self-service grant. */
export function onboardingChange(choice: unknown) {
  if (choice === "student") return { role: "student" } as const;
  if (choice === "teacher") return { teacherReview: "PENDING" } as const;
  return null;
}

export function hasActiveAccount(user: { emailVerified: boolean; banned: boolean; banExpires: Date | null }) {
  return user.emailVerified && (!user.banned || (user.banExpires !== null && user.banExpires <= new Date()));
}

export function academicRoles(user: {
  role: string | null;
  emailVerified: boolean;
  teacherReview: string | null;
  banned: boolean;
  banExpires: Date | null;
}) {
  if (!hasActiveAccount(user)) return [];
  const role = singleRole(user.role, user.teacherReview);
  if (!role) return [];
  if (role === "teacher" && user.teacherReview !== "APPROVED") return [];
  return [role];
}

/**
 * The one stored role a person effectively holds (ADR 0001 OPEN-1):
 * admin > approved teacher > student > first parseable legacy role.
 * Mirrors the single-role SQL migration for not-yet-migrated rows.
 */
export function singleRole(role: unknown, teacherReview: string | null): AppRole | null {
  const roles = parseRoles(role);
  if (roles.includes("admin")) return "admin";
  if (roles.includes("teacher") && teacherReview === "APPROVED") return "teacher";
  if (roles.includes("student")) return "student";
  return roles[0] ?? null;
}

/**
 * What onboarding may offer this account. A REJECTED teacher request may
 * re-request or choose Student (ADR 0001 §3); PENDING stays parked; an
 * effective admin/teacher is settled and never sees choices.
 */
export function onboardingGate(user: { role: string | null; teacherReview: string | null }) {
  if (user.teacherReview === "PENDING") {
    return { canChooseStudent: false, canRequestTeacher: false, parked: "PENDING" } as const;
  }
  const role = singleRole(user.role, user.teacherReview);
  const settled = role === "admin" || (role === "teacher" && user.teacherReview === "APPROVED");
  if (settled) return { canChooseStudent: false, canRequestTeacher: false, parked: null } as const;
  return { canChooseStudent: true, canRequestTeacher: true, parked: null } as const;
}

/**
 * Normalize a session user's `role` (string, comma-separated string, or
 * missing) into a list of known roles.
 */
export function parseRoles(role: unknown): AppRole[] {
  if (typeof role !== "string" || role.length === 0) {
    return [];
  }

  return role
    .split(",")
    .map((value) => value.trim())
    .filter((value): value is AppRole =>
      value === "teacher" || value === "student" || value === "admin"
    );
}

/** Whether the user holds at least one of the required roles. */
export function hasAnyRole(role: unknown, required: readonly AppRole[]): boolean {
  const roles = parseRoles(role);
  return required.some((value) => roles.includes(value));
}
