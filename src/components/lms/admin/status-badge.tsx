import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { reviewStatusLabel } from "@/lib/lms/format";

/**
 * Admin status badge grammar (Phase 3, D4) — existing Badge variants only,
 * no new tokens or hues. The text label always carries the meaning; color
 * never stands alone:
 *
 * - outline = classification and review-status facts (role, grade level,
 *   PENDING/APPROVED/REJECTED)
 * - secondary = ordinary lifecycle state (Active account, Draft subject)
 * - destructive tint = Banned account only, in Admin scope
 *
 * Extracted because the same mappings were hand-rendered at six sites
 * (Reviews queues, Users table + inspector, Subjects list).
 */
export function ReviewStatusBadge({ status }: { status: string }) {
  return <Badge variant="outline">{reviewStatusLabel(status)}</Badge>;
}

export function AccountStatusBadge({
  banned,
  children,
}: {
  banned: boolean | null | undefined;
  children: ReactNode;
}) {
  return (
    <Badge variant={banned ? "destructive" : "secondary"}>{children}</Badge>
  );
}

export function SubjectStateBadge({
  published,
  children,
}: {
  published: boolean;
  children: ReactNode;
}) {
  if (published) return null;
  return <Badge variant="secondary">{children}</Badge>;
}
