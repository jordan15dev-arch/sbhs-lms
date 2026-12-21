import Link from "next/link";
import { connection } from "next/server";

import { Button } from "@/components/ui/button";
import {
  Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { adminNavChipClass } from "@/components/lms/admin/nav-chip";
import { ReviewStatusBadge } from "@/components/lms/admin/status-badge";
import { Pager } from "@/components/lms/admin/pager";
import { ReviewDecision } from "@/components/lms/admin/review-decision";
import { formatDateTime } from "@/lib/lms/format";
import { academicPageSession } from "@/lib/lms/access";
import {
  enrollmentQueue, isQueueStatus, parsePage, pendingCounts, teacherQueue,
  type QueueStatus,
} from "@/lib/lms/admin-queries";
import { cn } from "@/lib/utils";
import { sectionRequestQueue } from "@/lib/lms/section-queries";
import { prisma } from "@/server/db/prisma";
import { SectionForm } from "@/components/lms/admin/section-form";

export const metadata = { title: "Reviews" };

export const instant = false;

// Queue selector: underline tabs (the DashboardNav/Tabs-line grammar), so
// this layer reads differently from the bordered section chips above and the
// smaller status chips beside it. Selection is carried by weight + underline,
// never by color alone; indigo stays reserved for the decision buttons.
const queueTab = (active: boolean) => cn(
  "pointer-coarse:py-3 text-sm underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4",
  active
    ? "font-medium text-foreground underline decoration-2"
    : "text-foreground/80 hover:underline",
);

const STATUS_OPTIONS: { value: QueueStatus; label: string }[] = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "REVOKED", label: "Revoked" },
  { value: "ALL", label: "All" },
];

export default async function AdminReviewsPage({ searchParams }: PageProps<"/admin/reviews">) {
  await connection();
  await academicPageSession(["admin"]);
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const queue = first(params.queue) === "sections" ? "sections" : first(params.queue) === "enrollments" ? "enrollments" : "teachers";
  const status: QueueStatus = isQueueStatus(first(params.status)) ? (first(params.status) as QueueStatus) : "PENDING";
  const q = first(params.q)?.trim() ?? "";
  const page = parsePage(first(params.page));

  const hrefFor = (overrides: { queue?: string; status?: QueueStatus; q?: string; page?: number }) => {
    const next = new URLSearchParams();
    const nq = overrides.queue ?? queue;
    const ns = overrides.status ?? status;
    const nquery = overrides.q ?? q;
    const np = overrides.page ?? 1;
    if (nq !== "teachers") next.set("queue", nq);
    next.set("status", ns);
    if (nquery) next.set("q", nquery);
    if (np > 1) next.set("page", String(np));
    return `/admin/reviews?${next.toString()}`;
  };

  const counts = await pendingCounts();
  const data = queue === "sections" ? await sectionRequestQueue(prisma, { page, status, q }) : queue === "teachers"
    ? await teacherQueue({ page, status, q })
    : await enrollmentQueue({ page, status, q });
  // Contextual empty state (F19): name the actual situation and offer the
  // obvious next step. Search empties clear the search; decided-status
  // empties link back to the pending triage view; a clear pending queue
  // links to the other queue when it still has waiting work.
  const otherQueue = queue === "teachers"
    ? { value: "enrollments", label: "enrollments", pending: counts.enrollments }
    : { value: "teachers", label: "teacher requests", pending: counts.teachers };
  const queueLabel = queue === "sections" ? "section requests" : queue === "teachers" ? "teacher requests" : "enrollments";
  // Top-of-list scope (F16): the status-filtered total belongs with the
  // toolbar, not only in the pager's range at the bottom. Static text —
  // the PagerRange below stays the single polite live region.
  const statusWord = status === "PENDING" ? "pending"
    : status === "APPROVED" ? "approved"
    : status === "REJECTED" ? "rejected" : status === "REVOKED" ? "revoked" : "";
  let emptyTitle: string;
  let emptyDescription: string;
  let emptyAction: { href: string; label: string } | null = null;
  if (q) {
    emptyTitle = `No results for “${q}”`;
    emptyDescription = "Try a different name, email, or subject.";
    emptyAction = { href: hrefFor({ q: "", page: 1 }), label: "Clear search" };
  } else if (status === "PENDING") {
    emptyTitle = `No pending ${queueLabel}`;
    emptyDescription = "New requests will appear here, oldest first.";
    if (otherQueue.pending > 0) {
      emptyAction = {
        href: hrefFor({ queue: otherQueue.value, status: "PENDING", page: 1 }),
        label: `Review ${otherQueue.label} (${otherQueue.pending} pending)`,
      };
    }
  } else if (status === "APPROVED") {
    emptyTitle = `No approved ${queueLabel} yet`;
    emptyDescription = "Approved requests will appear here.";
    emptyAction = { href: hrefFor({ status: "PENDING", page: 1 }), label: "View pending requests" };
  } else if (status === "REJECTED") {
    emptyTitle = `No rejected ${queueLabel} yet`;
    emptyDescription = "Rejected requests will appear here.";
    emptyAction = { href: hrefFor({ status: "PENDING", page: 1 }), label: "View pending requests" };
  } else {
    emptyTitle = `No ${queueLabel} yet`;
    emptyDescription = "Requests will appear here, oldest first.";
  }

  return (
    <main id="main-content" className="space-y-4">
      <header className="space-y-1">
        <h1 id="reviews-heading" tabIndex={-1} className="w-fit text-xl font-medium focus-visible:outline-none">Reviews</h1>
        <p className="text-sm text-muted-foreground">
          Decide requests one by one, oldest pending first. Reversing a decision asks for a reason
          kept in the admin record.
        </p>
      </header>

      {/* One toolbar: queue tabs carry global per-queue pending counts;
          status chips carry no counts — the Pager total states the selected
          filter's scope. DOM order (queue, status, search) is unchanged. */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <nav aria-label="Review queue" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/admin/reviews?queue=sections" aria-current={queue === "sections" ? "page" : undefined} className={queueTab(queue === "sections")}>
            Section requests ({counts.sections} pending)
          </Link>
          <Link href={hrefFor({ queue: "teachers", page: 1 })} aria-current={queue === "teachers" ? "page" : undefined} className={queueTab(queue === "teachers")}>
            Teacher requests <span className="tabular-nums">({counts.teachers} pending)</span>
          </Link>
          <Link href={hrefFor({ queue: "enrollments", page: 1 })} aria-current={queue === "enrollments" ? "page" : undefined} className={queueTab(queue === "enrollments")}>
            Enrollments <span className="tabular-nums">({counts.enrollments} pending)</span>
          </Link>
        </nav>

        <nav aria-label="Filter by decision status" className="flex flex-wrap items-center gap-2">
          {STATUS_OPTIONS.filter(option => queue !== "teachers" || option.value !== "REVOKED").map(option => (
            <Link
              key={option.value}
              href={hrefFor({ status: option.value, page: 1 })}
              aria-current={status === option.value ? "page" : undefined}
              className={adminNavChipClass(status === option.value, "sm")}
            >
              {option.label}
            </Link>
          ))}
        </nav>
        <form action="/admin/reviews" className="ms-auto flex flex-wrap items-center gap-2" role="search">
          <input type="hidden" name="queue" value={queue} />
          <input type="hidden" name="status" value={status} />
          <Input
            name="q"
            defaultValue={q}
            aria-label={queue === "sections" ? "Search name, email or section" : "Search by name, email, or subject"}
            placeholder={queue === "sections" ? "Name, email, section…" : "Search name, email, subject…"}
            className="w-56 max-w-full"
          />
          <Button type="submit" variant="outline">Search</Button>
          {q ? (
            <Link href={hrefFor({ q: "", page: 1 })} className="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2">
              Clear
            </Link>
          ) : null}
        </form>
      </div>

      {data.rows.length ? (
        <>
          <p className="text-xs text-muted-foreground tabular-nums">
            {data.total} {statusWord ? `${statusWord} ` : ""}{queueLabel}
            {q ? ` matching “${q}”` : ""} · {status === "PENDING" ? "oldest" : "newest"} first
          </p>
          <ul>
            {queue === "sections" ? (data.rows as Awaited<ReturnType<typeof sectionRequestQueue>>["rows"]).map(row => {
              const fields = { requestId: row.id, requestedAt: row.requestedAt.toISOString() };
              const title = `${row.student.name} · ${row.section.name} · ${row.section.gradeLevel.name} · ${row.section.academicYear}`;
              const preview = row.preview.join("\n") || "No offering access changes.";
              return <li key={row.id} className="flex flex-col gap-2 border-b py-4 text-sm">
                <div className="flex flex-wrap items-center gap-2"><strong>{title}</strong><ReviewStatusBadge status={row.reviewStatus} /></div>
                <p>{row.student.email} · Requested {formatDateTime(row.requestedAt)}</p>
                {row.reviewStatus === "PENDING" && <>
                  <p>{row.current ? `Transfer from ${row.current}. Earlier records stay with their original offerings.` : "Currently unassigned."}</p>
                  <p className="whitespace-pre-line text-muted-foreground">{preview}</p>
                  <div className="flex flex-wrap gap-2">
                    <SectionForm fields={fields} operation="APPROVED" label="Approve section" confirmation={`Approve ${title}?\n${preview}`} />
                    <SectionForm fields={fields} operation="REJECTED" label="Reject" confirmation={`Reject ${title}?`} />
                  </div>
                </>}
                {row.active && <SectionForm fields={fields} operation="reverse" label="Reverse approval"
                  confirmation={`End this membership and revoke its access?\n${title}\n${preview}`}>
                  <label>Reason for reversal<Input required name="reason" maxLength={500} /></label>
                </SectionForm>}
                {!row.active && row.reviewStatus === "APPROVED" && <p>Membership ended. Review individual enrollments for access changes.</p>}
              </li>;
            }) : queue === "teachers" ? (
              (data.rows as Awaited<ReturnType<typeof teacherQueue>>["rows"]).map(row => (
                <li key={row.id} data-pending-row={`teacher-${row.id}`} className="flex flex-wrap items-center justify-between gap-3 border-b py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{row.name}</p>
                    <p className="text-sm text-muted-foreground">{row.email}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Requested {formatDateTime(row.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <ReviewStatusBadge status={row.teacherReview ?? "PENDING"} />
                    <ReviewDecision
                      kind="teacher"
                      id={row.id}
                      label={`${row.name} (${row.email})`}
                      status={row.teacherReview}
                    />
                  </div>
                </li>
              ))
            ) : (
              (data.rows as Awaited<ReturnType<typeof enrollmentQueue>>["rows"]).map(row => (
                <li key={row.id} data-pending-row={`enrollment-${row.id}`} className="flex flex-wrap items-center justify-between gap-3 border-b py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{row.student.name} — {row.subject.title}</p>
                    <p className="text-xs">{row.source === "SECTION_APPROVAL" ? "Section approval" : "Individual enrollment"}</p>
                    <p className="text-sm text-muted-foreground">{row.student.email}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Requested {formatDateTime(row.enrolledAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <ReviewStatusBadge status={row.reviewStatus} />
                    <ReviewDecision
                      kind="enrollment"
                      id={row.id}
                      label={`${row.student.name} (${row.student.email}) in ${row.subject.title}`}
                      status={row.reviewStatus}
                    />
                  </div>
                </li>
              ))
            )}
          </ul>
          <Pager
            page={data.page}
            pageCount={data.pageCount}
            total={data.total}
            label="Review pages"
            makeHref={next => hrefFor({ page: next })}
          />
        </>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
            <EmptyDescription>{emptyDescription}</EmptyDescription>
          </EmptyHeader>
          {emptyAction ? (
            <EmptyContent>
              <Link href={emptyAction.href} className="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2">
                {emptyAction.label}
              </Link>
            </EmptyContent>
          ) : null}
        </Empty>
      )}
    </main>
  );
}
