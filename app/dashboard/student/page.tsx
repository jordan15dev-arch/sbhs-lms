import { ensureSessionServer } from "@better-auth-ui/core/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { SubjectCard } from "@/components/dashboard/subject-card";
import { ContinueCard } from "@/components/dashboard/continue-card";
import { NoEnrollments } from "@/components/dashboard/no-enrollments";
import { StatCard } from "@/components/dashboard/stat-card";
import { auth } from "@/lib/auth";
import { getStudentDashboard } from "@/lib/dashboard/student";
import { getQueryClient } from "@/lib/query-client";
import { parseRoles } from "@/lib/roles";

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

/**
 * Student home: summary stats, a "continue learning" card, and the
 * enrolled-subjects grid (or an empty state with a browse CTA).
 *
 * The layout above already gates on session; this page additionally checks
 * that the visitor actually holds the student role.
 */
export default async function StudentDashboardPage() {
  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const queryClient = getQueryClient();

  const session = await ensureSessionServer(queryClient, auth, {
    headers: await headers()
  });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/dashboard/student");
  }

  if (!parseRoles(session.user.role).includes("student")) {
    redirect("/dashboard");
  }

  const data = await getStudentDashboard(session.user.id);

  return (
    <main className="flex flex-col gap-6">
      {/* Summary stats */}
      <section aria-label="Summary" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Subjects enrolled"
          value={data.stats.enrolled}
        />
        <StatCard
          label="Lessons completed"
          value={data.stats.lessonsCompleted}
        />
        <StatCard
          label="Day streak"
          value={data.stats.streakDays}
          hint={
            data.stats.streakDays > 0
              ? "Keep it going!"
              : "Complete a lesson to start"
          }
        />
        <StatCard
          label="Average progress"
          value={`${data.stats.averageCompletion}%`}
        />
      </section>

      {data.subjects.length === 0 ? (
        <NoEnrollments />
      ) : (
        <>
          {data.continueItem ? (
            <section aria-label="Continue learning" className="w-full max-w-md">
              <ContinueCard item={data.continueItem} />
            </section>
          ) : null}

          <section aria-label="Enrolled subjects" className="flex flex-col gap-4">
            <h2 className="text-sm font-medium text-muted-foreground">
              My subjects
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              {data.subjects.map((subject) => (
                <SubjectCard key={subject.id} subject={subject} />
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
