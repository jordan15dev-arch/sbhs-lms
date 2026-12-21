import { formatAdminDateTime, reviewStatusLabel, roleLabel } from "./format";
import { gradeLevelLabel, isGradeLevelValue } from "./grade-level";

/**
 * Human-readable presentation of AuditEvent before/after payloads (F11).
 *
 * This is a display-only layer over the immutable audit records: writers
 * already store allowlisted, sanitized shapes (see `sanitizeUser` in
 * admin-audit-plugin.ts and the diff-only domain payloads), and this module
 * never renders anything outside the explicit field allowlist below.
 *
 * Safety rules (defense in depth, independent of the writers):
 * - Only allowlisted fields are ever displayed, in allowlist order.
 * - Only scalar values (string/number/boolean/null) are rendered; nested
 *   objects/arrays and unknown fields are skipped, never shown as raw JSON.
 * - A sensitive-key denylist additionally suppresses credential-shaped keys
 *   if a future writer ever stored one. The sole exception is the
 *   allowlisted boolean marker `passwordSet`, whose stored value is always
 *   the literal `true` (never a password).
 * - Malformed, legacy (null-payload copied AccessDecision rows), missing, or
 *   unexpected payloads degrade to generic sentences instead of throwing.
 * - Id-only references (e.g. a reassigned subject's previous teacherId) stay
 *   ids — names are never invented from identifiers.
 */
const AUDIT_FIELDS = [
  ["id", "User ID"],
  ["name", "Name"],
  ["email", "Email"],
  ["role", "Role"],
  ["teacherReview", "Teacher review"],
  ["reviewStatus", "Status"],
  ["emailVerified", "Email verified"],
  ["username", "Username"],
  ["displayUsername", "Display username"],
  ["banned", "Banned"],
  ["banReason", "Ban reason"],
  ["banExpires", "Ban expires"],
  ["published", "Published"],
  ["title", "Title"],
  ["gradeLevel", "Grade level"],
  ["teacherId", "Teacher"],
  ["passwordSet", "Password set"],
  ["success", "Completed"],
  ["sectionName", "Section"],
  ["academicYear", "Academic year"],
  ["provisionedCount", "Offerings provisioned"],
  ["createdCount", "Enrollments created"],
  ["flippedPendingCount", "Pending flipped"],
  ["revivedRevokedCount", "Revoked revived"],
  ["alreadyApprovedCount", "Already enrolled"],
  ["sharedPreservedCount", "Shared preserved"],
  ["revokedSolelyPreviousCount", "Revoked (section ended)"],
  ["skippedRejectedCount", "Skipped (rejected)"],
  ["skippedUnpublishedCount", "Skipped (unpublished)"],
  ["addedCount", "Added"],
  ["removedCount", "Removed"],
  ["archivedAt", "Archived at"],
  ["sortOrder", "Sort order"],
] as const;

const SENSITIVE_KEY_PATTERN =
  /password|passwd|token|secret|hash|credential|api[_-]?key/i;

function isSensitiveKey(key: string): boolean {
  // `passwordSet` is an allowlisted boolean marker (always `true`), not a
  // credential value; every other credential-shaped key is suppressed.
  return key !== "passwordSet" && SENSITIVE_KEY_PATTERN.test(key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

type AuditScalar = string | number | boolean | null;

function isScalar(value: unknown): value is AuditScalar {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

function humanizeValue(key: string, value: AuditScalar): string {
  if (value === null) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  switch (key) {
    case "role":
      return roleLabel(value);
    case "teacherReview":
    case "reviewStatus":
      return reviewStatusLabel(value);
    case "gradeLevel":
      return isGradeLevelValue(value) ? gradeLevelLabel(value) : value;
    case "banExpires":
      return formatAdminDateTime(value);
    default:
      return value;
  }
}

export type AuditDisplayEntry = { key: string; label: string; value: string };

/** Allowlisted scalar entries of one payload side, in allowlist order. */
export function auditDetailEntries(side: unknown): AuditDisplayEntry[] {
  if (!isRecord(side)) return [];
  const entries: AuditDisplayEntry[] = [];
  for (const [key, label] of AUDIT_FIELDS) {
    if (!(key in side) || isSensitiveKey(key)) continue;
    const raw = side[key];
    let value: AuditScalar | undefined;
    if (raw === undefined) value = null;
    else if (isScalar(raw)) value = raw;
    if (value !== undefined) {
      entries.push({ key, label, value: humanizeValue(key, value) });
    }
    // Nested objects/arrays are never rendered.
  }
  return entries;
}

type AuditDiff = {
  key: string;
  label: string;
  before: string;
  after: string;
};

function scalarAt(record: Record<string, unknown>, key: string): AuditScalar {
  const raw = key in record ? record[key] : undefined;
  const checked: AuditScalar = isScalar(raw) ? raw : null;
  return checked;
}

function changedEntries(before: unknown, after: unknown): AuditDiff[] {
  const beforeRecord = isRecord(before) ? before : {};
  const afterRecord = isRecord(after) ? after : {};
  const diffs: AuditDiff[] = [];
  for (const [key, label] of AUDIT_FIELDS) {
    if (isSensitiveKey(key)) continue;
    const beforeRaw = key in beforeRecord ? beforeRecord[key] : undefined;
    const afterRaw = key in afterRecord ? afterRecord[key] : undefined;
    // A non-scalar on either side makes the field unrenderable entirely.
    if (
      (beforeRaw !== undefined && !isScalar(beforeRaw)) ||
      (afterRaw !== undefined && !isScalar(afterRaw))
    ) {
      continue;
    }
    const beforeValue = scalarAt(beforeRecord, key);
    const afterValue = scalarAt(afterRecord, key);
    if (Object.is(beforeValue, afterValue)) continue;
    diffs.push({
      key,
      label,
      before: humanizeValue(key, beforeValue),
      after: humanizeValue(key, afterValue),
    });
  }
  return diffs;
}

function sentence(parts: string[]): string {
  const text = parts.join("; ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function summarizeAuditChange(input: {
  action: string;
  subject?: string | null;
  before?: unknown;
  after?: unknown;
}): string {
  const diffs = changedEntries(input.before, input.after);
  const diffFor = (key: string) => diffs.find((diff) => diff.key === key);
  const transition = (key: string) => {
    const diff = diffFor(key);
    return diff ? ` (${diff.before} → ${diff.after})` : "";
  };

  switch (input.action) {
    case "TEACHER_APPROVED":
      return `Teacher request approved${transition("teacherReview")}`;
    case "TEACHER_REJECTED":
      return `Teacher request rejected${transition("teacherReview")}`;
    case "ENROLLMENT_APPROVED":
      return `Enrollment approved${transition("reviewStatus")}`;
    case "ENROLLMENT_REJECTED":
      return `Enrollment rejected${transition("reviewStatus")}`;
    case "ROLE_CHANGED": {
      const role = diffFor("role");
      const review = diffFor("teacherReview");
      if (role) {
        return `Role changed from ${role.before} to ${role.after}${
          review ? `; teacher review ${review.before} → ${review.after}` : ""
        }`;
      }
      if (review) {
        return `Teacher review changed from ${review.before} to ${review.after}`;
      }
      return "Role changed";
    }
    case "USER_CREATED": {
      const role =
        isRecord(input.after) && typeof input.after.role === "string"
          ? roleLabel(input.after.role)
          : null;
      return role ? `Account created as ${role}` : "Account created";
    }
    case "USER_UPDATED":
      return diffs.length
        ? sentence(
            diffs.map(
              (diff) => `${diff.label} changed from ${diff.before} to ${diff.after}`
            )
          )
        : "Account updated";
    case "USER_BANNED": {
      const expires = diffFor("banExpires");
      return expires ? `Account banned until ${expires.after}` : "Account banned";
    }
    case "USER_UNBANNED":
      return "Ban removed";
    case "USER_DELETED":
      return "Account deleted";
    case "SESSION_REVOKED":
      return "Session revoked";
    case "SESSIONS_REVOKED":
      return "All sessions revoked";
    case "PASSWORD_SET":
      return "Password set by an administrator";
    case "IMPERSONATED":
      return "Impersonation started";
    case "IMPERSONATION_STOPPED":
      return "Impersonation ended";
    case "SUBJECT_CREATED": {
      const grade = diffFor("gradeLevel");
      return `Subject created as a draft${grade ? ` (${grade.after})` : ""}`;
    }
    case "SUBJECT_TEACHER_REASSIGNED":
      // Payloads carry teacher ids only; no name is invented here. The new
      // teacher is identified by the row's target snapshot in History.
      return isRecord(input.before) && input.before.teacherId === null ? "Teacher assigned" : "Teacher reassigned";
    case "SUBJECT_PUBLISHED": {
      const published = diffFor("published");
      if (!published) return "Subject publication updated";
      return published.after === "Yes" ? "Subject published" : "Subject unpublished";
    }
    case "SECTION_CREATED": {
      const provisioned = isRecord(input.after) && typeof input.after.provisionedCount === "number"
        ? ` (${input.after.provisionedCount} offering${input.after.provisionedCount === 1 ? "" : "s"} provisioned)` : "";
      return `Section created${provisioned}`;
    }
    case "SECTION_UPDATED":
      return "Section updated";
    case "SECTION_ARCHIVED":
      return "Section archived";
    case "SECTION_SUBJECT_ASSIGNED":
      return "Subject assigned to section";
    case "SECTION_SUBJECT_REMOVED":
      return "Subject removed from section";
    case "SECTION_ENROLLMENT_APPROVED":
      return `Section enrollment approved${transition("reviewStatus")}`;
    case "SECTION_ENROLLMENT_REJECTED":
      return `Section enrollment rejected${transition("reviewStatus")}`;
    case "SECTION_ENROLLMENT_REVERSED":
      return `Section enrollment reversed${transition("reviewStatus")}`;
    case "STUDENT_SECTION_UNASSIGNED":
      return "Student unassigned from section";
    case "ENROLLMENT_REVOKED":
      return `Enrollment revoked${transition("reviewStatus")}`;
    case "GRADE_LEVEL_CREATED":
      return "Grade level created";
    case "GRADE_LEVEL_UPDATED":
      return "Grade level updated";
    case "GRADE_LEVEL_ARCHIVED":
      return "Grade level archived";
    case "SUBJECT_DEFINITION_CREATED":
      return "Subject definition created";
    case "SUBJECT_DEFINITION_UPDATED":
      return "Subject definition updated";
    case "GRADE_TEMPLATE_UPDATED": {
      const added = isRecord(input.after) && typeof input.after.addedCount === "number" ? input.after.addedCount : 0;
      const removed = isRecord(input.after) && typeof input.after.removedCount === "number" ? input.after.removedCount : 0;
      return `Grade template updated (+${added}/−${removed} defaults)`;
    }
    default:
      return diffs.length
        ? sentence(
            diffs.map(
              (diff) => `${diff.label} changed from ${diff.before} to ${diff.after}`
            )
          )
        : "Administrator action recorded";
  }
}

/** Whether either payload side has anything renderable in Details. */
export function hasAuditDetails(before: unknown, after: unknown): boolean {
  return auditDetailEntries(before).length > 0 || auditDetailEntries(after).length > 0;
}
