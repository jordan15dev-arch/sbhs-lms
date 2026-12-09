import Link from "next/link";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { academicPageSession } from "@/lib/lms/access";
import { prisma } from "@/server/db/prisma";
import { parseRoles } from "@/lib/roles";
import type { ReviewStatus } from "@/generated/prisma/client";
import { decideAccess } from "./actions";

export const instant = false;

function ReviewRow({ kind, id, label, status }: {
  kind: "teacher" | "enrollment"; id: string; label: string; status: ReviewStatus | null;
}) {
  return <li className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
    <span>{label} · {status ?? "PENDING"}</span>
    <form action={decideAccess} className="flex gap-2" aria-label={`Review ${label}`}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="expected" value={status ?? ""} />
      {status !== "APPROVED" && <Button type="submit" name="decision" value="APPROVED">Approve</Button>}
      {status !== "REJECTED" && <Button type="submit" variant="outline" name="decision" value="REJECTED">Reject</Button>}
    </form>
  </li>;
}

export default async function AdminDashboardPage() {
  await connection();
  await academicPageSession(["admin"]);
  const [candidates, enrollments, history] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ teacherReview: { not: null } }, { role: { contains: "teacher" } }] },
      select: { id: true, role: true, email: true, teacherReview: true },
      orderBy: { email: "asc" }
    }),
    prisma.enrollment.findMany({
      include: { student: { select: { email: true } }, subject: { select: { title: true } } },
      orderBy: { enrolledAt: "desc" }
    }),
    prisma.accessDecision.findMany({ orderBy: { decidedAt: "desc" } })
  ]);
  const teachers = candidates.filter(user => user.teacherReview || parseRoles(user.role).includes("teacher"));
  return <main className="space-y-6">
    <header><h1>Academic access reviews</h1><Link href="/admin/users" className="underline">Manage users and roles</Link></header>
    <section><h2>Teacher access</h2>
      {!teachers.length && <p>No teacher requests.</p>}
      <ul>{teachers.map(user => <ReviewRow key={user.id} id={user.id} kind="teacher" label={user.email} status={user.teacherReview} />)}</ul>
    </section>
    <section><h2>Subject enrollments</h2>
      {!enrollments.length && <p>No enrollment requests.</p>}
      <ul>{enrollments.map(row => <ReviewRow key={row.id} id={row.id} kind="enrollment"
        label={`${row.student.email} — ${row.subject.title}`} status={row.reviewStatus} />)}</ul>
    </section>
    <section><h2>Approval history</h2>
      {!history.length && <p>No decisions yet.</p>}
      <ol>{history.map(row => <li key={row.id}>{row.decidedAt.toISOString()} · {row.reviewer} · {row.decision} · {row.target} · {row.subject ?? "Teacher access"}</li>)}</ol>
    </section>
  </main>;
}
