import Link from "next/link";
import { connection } from "next/server";

import { Button } from "@/components/ui/button";
import {
  Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { nativeSelectClass } from "@/components/lms/admin/select-class";
import { Pager } from "@/components/lms/admin/pager";
import {
  auditDetailEntries, summarizeAuditChange,
} from "@/lib/lms/audit-display";
import { formatDateTime } from "@/lib/lms/format";
import { academicPageSession } from "@/lib/lms/access";
import { AUDIT_ACTION_VALUES, auditHistory, parsePage } from "@/lib/lms/admin-queries";
import type { AuditAction } from "@/generated/prisma/client";

export const metadata = { title: "History" };

export const instant = false;

// Presentation grouping for the action filter (F16): option values and the
// underlying AUDIT_ACTION_VALUES query list are unchanged.
const ACTION_GROUPS: { label: string; actions: AuditAction[] }[] = [
  { label: "Access reviews", actions: ["TEACHER_APPROVED", "TEACHER_REJECTED", "ENROLLMENT_APPROVED", "ENROLLMENT_REJECTED"] },
  { label: "Roles and users", actions: ["ROLE_CHANGED", "USER_CREATED", "USER_UPDATED", "USER_BANNED", "USER_UNBANNED", "USER_DELETED", "PASSWORD_SET"] },
  { label: "Sessions and impersonation", actions: ["SESSION_REVOKED", "SESSIONS_REVOKED", "IMPERSONATED", "IMPERSONATION_STOPPED"] },
  { label: "Subjects", actions: ["SUBJECT_CREATED", "SUBJECT_TEACHER_REASSIGNED", "SUBJECT_PUBLISHED"] },
];

function actionLabel(action: AuditAction): string {
  return action.toLowerCase().split("_")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

export default async function AdminHistoryPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; action?: string | string[]; page?: string | string[] }>;
}) {
  await connection();
  await academicPageSession(["admin"]);
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const q = first(params.q)?.trim() ?? "";
  const actionParam = first(params.action);
  const action = actionParam && (AUDIT_ACTION_VALUES as string[]).includes(actionParam)
    ? (actionParam as AuditAction)
    : null;
  const page = parsePage(first(params.page));
  const data = await auditHistory({ page, q, action });

  const hrefFor = (overrides: { q?: string; action?: AuditAction | null; page?: number }) => {
    const next = new URLSearchParams();
    const nq = overrides.q ?? q;
    const naction = overrides.action !== undefined ? overrides.action : action;
    const np = overrides.page ?? 1;
    if (nq) next.set("q", nq);
    if (naction) next.set("action", naction);
    if (np > 1) next.set("page", String(np));
    const query = next.toString();
    return query ? `/admin/history?${query}` : "/admin/history";
  };

  return (
    <main id="main-content" className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-xl font-medium">History</h1>
        <p className="text-sm text-muted-foreground">
          Every administrator action in one record. Reasons shown here are internal only.
        </p>
      </header>

      <form action="/admin/history" className="flex flex-wrap items-center gap-2" role="search">
        <label className="sr-only" htmlFor="history-action">Action</label>
        <select id="history-action" name="action" defaultValue={action ?? ""} className={`${nativeSelectClass} w-auto min-w-44`}>
          <option value="">All actions</option>
          {ACTION_GROUPS.map(group => (
            <optgroup key={group.label} label={group.label}>
              {group.actions.map(value => (
                <option key={value} value={value}>{actionLabel(value)}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <Input
          name="q"
          defaultValue={q}
          aria-label="Search administrator, person, or subject"
          placeholder="Search people or subjects…"
          className="w-56"
        />
        <Button type="submit" variant="outline">Search</Button>
        {(q || action) ? (
          <Link href="/admin/history" className="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2">Clear</Link>
        ) : null}
      </form>

      {data.rows.length ? (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Administrator</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Person</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map(row => {
                const beforeEntries = auditDetailEntries(row.before);
                const afterEntries = auditDetailEntries(row.after);
                return (
                <TableRow key={row.id}>
                  <TableCell className="tabular-nums whitespace-nowrap">{formatDateTime(row.createdAt)}</TableCell>
                  <TableCell>{row.actor}</TableCell>
                  <TableCell>{actionLabel(row.action)}</TableCell>
                  <TableCell>{row.target ?? "—"}</TableCell>
                  <TableCell>{row.subject ?? "—"}</TableCell>
                  <TableCell>{row.reason ?? "—"}</TableCell>
                  <TableCell className="max-w-64 whitespace-normal">
                    <p>{summarizeAuditChange(row)}</p>
                    {beforeEntries.length || afterEntries.length ? (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2">
                          Details
                        </summary>
                        <div className="mt-2 space-y-2">
                          {beforeEntries.length ? (
                            <div>
                              <p className="font-medium">Before</p>
                              <dl>
                                {beforeEntries.map(entry => (
                                  <div key={entry.key} className="flex gap-2">
                                    <dt className="shrink-0 text-muted-foreground">{entry.label}</dt>
                                    <dd className="min-w-0 break-words">{entry.value}</dd>
                                  </div>
                                ))}
                              </dl>
                            </div>
                          ) : null}
                          {afterEntries.length ? (
                            <div>
                              <p className="font-medium">After</p>
                              <dl>
                                {afterEntries.map(entry => (
                                  <div key={entry.key} className="flex gap-2">
                                    <dt className="shrink-0 text-muted-foreground">{entry.label}</dt>
                                    <dd className="min-w-0 break-words">{entry.value}</dd>
                                  </div>
                                ))}
                              </dl>
                            </div>
                          ) : null}
                        </div>
                      </details>
                    ) : null}
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Pager
            page={data.page}
            pageCount={data.pageCount}
            total={data.total}
            label="History pages"
            makeHref={next => hrefFor({ page: next })}
          />
        </>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>
              {q
                ? `No matching records for “${q}”`
                : action
                  ? "No matching records"
                  : "No administrator actions yet"}
            </EmptyTitle>
            <EmptyDescription>
              {q && action
                ? "Try a different search or action filter."
                : q
                  ? "Try a different search."
                  : action
                    ? "Try a different action filter."
                    : "Administrator actions will be recorded here."}
            </EmptyDescription>
          </EmptyHeader>
          {q || action ? (
            <EmptyContent>
              <Link href="/admin/history" className="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2">
                Clear filters
              </Link>
            </EmptyContent>
          ) : null}
        </Empty>
      )}
    </main>
  );
}
