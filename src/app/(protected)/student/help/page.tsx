import Link from "next/link";

export const metadata = { title: "Help" };

export const instant = false;

const linkClass =
  "underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Student help: how terms, grades, deadlines, and the exam work. */
export default function StudentHelpPage() {
  return (
    <main id="main-content" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-lg font-medium">Help</h1>
        <p className="text-muted-foreground max-w-prose text-sm">
          How subjects, grades, deadlines, and the term exam work in SBHS
          LMS.
        </p>
      </header>

      <section className="flex flex-col gap-1.5 border-b pb-5 last:border-b-0">
        <h2 className="font-heading text-sm font-medium">How your term works</h2>
        <p className="max-w-prose text-sm leading-relaxed">
          Each subject runs in three terms: Prelim, Midterm, and Finals.
          Every term has 18 numbered modules, and each module has lessons
          and assessments. Open a subject, choose the term at the top, and
          work through its modules in order.
        </p>
      </section>

      <section className="flex flex-col gap-1.5 border-b pb-5 last:border-b-0">
        <h2 className="font-heading text-sm font-medium">
          Marking read vs. turning in work
        </h2>
        <p className="max-w-prose text-sm leading-relaxed">
          &ldquo;Mark as read&rdquo; only records that you finished a lesson.
          It does not turn in any work. To answer an assessment, type your
          answer or add a link, review it, then submit. Submitting is final —
          you cannot edit your work after you turn it in.
        </p>
        <p className="max-w-prose text-sm leading-relaxed">
          &ldquo;Save draft&rdquo; keeps your work in progress so you can
          come back to it later. Nothing is turned in until you confirm a
          submission.
        </p>
      </section>

      <section className="flex flex-col gap-1.5 border-b pb-5 last:border-b-0">
        <h2 className="font-heading text-sm font-medium">Your grade</h2>
        <p className="max-w-prose text-sm leading-relaxed">
          While a term is open, your grade is provisional. It is calculated
          from the work graded so far, so it will change as more work is
          graded. Once the term is finalized, the final grade counts missing
          work as zero.
        </p>
      </section>

      <section className="flex flex-col gap-1.5 border-b pb-5 last:border-b-0">
        <h2 className="font-heading text-sm font-medium">
          Due dates and last accepted dates
        </h2>
        <p className="max-w-prose text-sm leading-relaxed">
          The due date is your target. Work turned in after it is marked
          late. Some assessments also have a last accepted date — after
          that, the work can no longer be turned in. If there is no due
          date, the work is always open until its last accepted date or the
          end of the term.
        </p>
      </section>

      <section className="flex flex-col gap-1.5 border-b pb-5 last:border-b-0">
        <h2 className="font-heading text-sm font-medium">Exam readiness</h2>
        <p className="max-w-prose text-sm leading-relaxed">
          Before you can start a term exam, the required components for that
          term must be complete. Your subject page shows how many required
          components you have completed and lists what is still needed,
          with links that take you straight to the work. Starting the exam
          locks the term&rsquo;s curriculum and schedule, so only start when
          you are ready.
        </p>
      </section>

      <section className="flex flex-col gap-1.5 border-b pb-5 last:border-b-0">
        <h2 className="font-heading text-sm font-medium">Enrolling in subjects</h2>
        <p className="max-w-prose text-sm leading-relaxed">
          Tap{" "}
          <Link href="/student/subjects" className={linkClass}>
            Browse subjects
          </Link>{" "}
          to request enrollment. An administrator
          approves each request, and approved subjects appear on your{" "}
          <Link href="/student" className={linkClass}>
            Overview
          </Link>
          . While a request is still waiting, the subject stays locked.
        </p>
      </section>

      <section className="flex flex-col gap-1.5">
        <h2 className="font-heading text-sm font-medium">
          If a page sends you back
        </h2>
        <p className="max-w-prose text-sm leading-relaxed">
          If opening a lesson or exam sends you back to your subjects, the
          page may be unpublished, or your enrollment may still be waiting
          for approval. Ask your teacher if it keeps happening.
        </p>
      </section>
    </main>
  );
}
