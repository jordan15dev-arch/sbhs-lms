import Link from "next/link";
import { connection } from "next/server";

import { Button } from "@/components/ui/button";
import {
  Empty, EmptyDescription, EmptyHeader, EmptyTitle,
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

export const instant = false;

// Queue selector: underline tabs (the DashboardNav/Tabs-line grammar), so
// this layer reads differently from the bordered section chips above and the
// smaller status chips beside it. Selection is carried by weight + underline,
// never by color alone; indigo stays reserved for the decision buttons.
const queueTab = (active: boolean) => cn(
  "text-sm underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4",
  active
    ? "font-medium text-foreground underline decoration-2"
    : "text-foreground/80 hover:underline",
);

const STATUS_OPTIONS: { value: QueueStatus; label: string }[] = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "ALL", label: "All" },
];

export default async function AdminReviewsPage({ searchParams }: PageProps<"/admin">) {
  await connection();
  await academicPageSession(["admin"]);
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const queue = first(params.queue) === "enrollments" ? "enrollments" : "teachers";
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
    return `/admin?${next.toString()}`;
  };

  const counts = await pendingCounts();
  const data = queue === "teachers"
    ? await teacherQueue({ page, status, q })
    : await enrollmentQueue({ page, status, q });
  const isPendingEmpty = !data.rows.length && status === "PENDING" && !q;

  return (
    <main className="space-y-4">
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
          <Link href={hrefFor({ queue: "teachers", page: 1 })} aria-current={queue === "teachers" ? "page" : undefined} className={queueTab(queue === "teachers")}>
            Teacher requests <span className="tabular-nums">({counts.teachers} pending)</span>
          </Link>
          <Link href={hrefFor({ queue: "enrollments", page: 1 })} aria-current={queue === "enrollments" ? "page" : undefined} className={queueTab(queue === "enrollments")}>
            Enrollments <span className="tabular-nums">({counts.enrollments} pending)</span>
          </Link>
        </nav>

        <nav aria-label="Filter by decision status" className="flex flex-wrap items-center gap-2">
          {STATUS_OPTIONS.map(option => (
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
        <form action="/admin" className="ms-auto flex flex-wrap items-center gap-2" role="search">
          <input type="hidden" name="queue" value={queue} />
          <input type="hidden" name="status" value={status} />
          <Input
            name="q"
            defaultValue={q}
            aria-label="Search by name, email, or subject"
            placeholder="Search name, email, subject…"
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
          <ul>
            {queue === "teachers" ? (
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
                    <ReviewStatusBadge>{row.teacherReview ?? "PENDING"}</ReviewStatusBadge>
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
                    <p className="text-sm text-muted-foreground">{row.student.email}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Requested {formatDateTime(row.enrolledAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <ReviewStatusBadge>{row.reviewStatus}</ReviewStatusBadge>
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
            <EmptyTitle>
              {q
                ? `No results for “${q}”`
                : isPendingEmpty
                  ? queue === "teachers" ? "No pending teacher requests" : "No pending enrollments"
                  : "Nothing here"}
            </EmptyTitle>
            <EmptyDescription>
              {q
                ? "Try a different name, email, or subject."
                : "New requests will appear here, oldest first."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </main>
  );
}
