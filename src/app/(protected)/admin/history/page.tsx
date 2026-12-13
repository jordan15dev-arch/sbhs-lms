import Link from "next/link";
import { connection } from "next/server";

import { Button } from "@/components/ui/button";
import {
  Empty, EmptyDescription, EmptyHeader, EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Pager } from "@/components/lms/admin/pager";
import { formatDateTime } from "@/lib/lms/format";
import { academicPageSession } from "@/lib/lms/access";
import { AUDIT_ACTION_VALUES, auditHistory, parsePage } from "@/lib/lms/admin-queries";
import type { AuditAction } from "@/generated/prisma/client";

export const instant = false;

const selectClass =
  "h-8 min-w-0 rounded-none border border-input bg-transparent px-2.5 py-1 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";

function actionLabel(action: AuditAction): string {
  return action.toLowerCase().split("_")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

function summarizeSide(value: unknown): string {
  if (!value || typeof value !== "object") return "—";
  const entries = Object.entries(value as Record<string, unknown>)
    .map(([key, entry]) => `${key}: ${entry === null || entry === undefined ? "—" : String(entry)}`);
  if (!entries.length) return "—";
  const text = entries.join(", ");
  return text.length > 90 ? `${text.slice(0, 90)}…` : text;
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
    <main className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-xl font-medium">History</h1>
        <p className="text-sm text-muted-foreground">
          Every administrator action in one record. Reasons shown here are internal only.
        </p>
      </header>

      <form action="/admin/history" className="flex flex-wrap items-center gap-2" role="search">
        <label className="sr-only" htmlFor="history-action">Action</label>
        <select id="history-action" name="action" defaultValue={action ?? ""} className={`${selectClass} w-auto min-w-44`}>
          <option value="">All actions</option>
          {AUDIT_ACTION_VALUES.map(value => (
            <option key={value} value={value}>{actionLabel(value)}</option>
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
          <Link href="/admin/history" className="text-sm underline underline-offset-4">Clear</Link>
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
              {data.rows.map(row => (
                <TableRow key={row.id}>
                  <TableCell className="tabular-nums whitespace-nowrap">{formatDateTime(row.createdAt)}</TableCell>
                  <TableCell>{row.actor}</TableCell>
                  <TableCell>{actionLabel(row.action)}</TableCell>
                  <TableCell>{row.target ?? "—"}</TableCell>
                  <TableCell>{row.subject ?? "—"}</TableCell>
                  <TableCell>{row.reason ?? "—"}</TableCell>
                  <TableCell className="max-w-64">
                    <span className="block truncate" title={summarizeSide(row.before)}>
                      {summarizeSide(row.before)}
                    </span>
                    <span className="block truncate text-muted-foreground" title={summarizeSide(row.after)}>
                      → {summarizeSide(row.after)}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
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
            <EmptyTitle>{q || action ? "No matching records" : "No decisions yet"}</EmptyTitle>
            <EmptyDescription>
              {q || action
                ? "Try a different search or action filter."
                : "Administrator actions will be recorded here."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </main>
  );
}
