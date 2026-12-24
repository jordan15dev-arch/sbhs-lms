import Link from "next/link";
import { connection } from "next/server";

import { academicPageSession } from "@/lib/lms/access";
import {
  canonLinkClass,
  canonPanelClass,
  canonSectionTitleClass,
} from "@/components/sign/sign-classes";

export const metadata = { title: "Help" };

export const instant = false;

const panelClass = canonPanelClass;
const sectionTitleClass = canonSectionTitleClass;
const bodyClass = "max-w-prose text-sm leading-relaxed text-[var(--ov-fg)]";
const linkClass = canonLinkClass;

/**
 * Student help: how terms, grades, deadlines, and the exam work.
 * Student-only like the calendar: the session gate runs server-side
 * (teacher/admin direct URLs redirect away), not just hidden nav.
 */
export default async function StudentHelpPage() {
  await connection();
  await academicPageSession(["student"]);
  return (
    <main id="main-content" className="flex flex-col gap-5">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
          Help
        </h1>
        <p className="max-w-prose text-sm text-[var(--ov-muted)]">
          How subjects, grades, deadlines, and the term exam work in SBHS
          LMS.
        </p>
      </header>

      <section className={panelClass}>
        <h2 className={sectionTitleClass}>How your term works</h2>
        <div className="flex flex-col gap-3">
          <p className={bodyClass}>
            Each subject runs in three terms: Prelim, Midterm, and Finals.
            Every term has 18 numbered modules, and each module has lessons
            and assessments. Open a subject, choose the term at the top, and
            work through its modules in order.
          </p>
          <p className={bodyClass}>
            Subjects are colour-coded by grade: Grade 7 green, Grade 8
            yellow, Grade 9 red, and Grade 10 blue. Your buttons and
            highlights use your grade&rsquo;s colour — the grade most of
            your approved subjects are in — and the next-lesson banner on
            your Overview uses the colour of that lesson&rsquo;s subject.
          </p>
        </div>
      </section>

      <section className={panelClass}>
        <h2 className={sectionTitleClass}>Marking read vs. turning in work</h2>
        <div className="flex flex-col gap-3">
          <p className={bodyClass}>
            &ldquo;Mark as read&rdquo; only records that you finished a lesson.
            It does not turn in any work. To answer an assessment, type your
            answer or add a link, review it, then submit. Submitting is final —
            you cannot edit your work after you turn it in.
          </p>
          <p className={bodyClass}>
            &ldquo;Save draft&rdquo; keeps your work in progress so you can
            come back to it later. Nothing is turned in until you confirm a
            submission.
          </p>
        </div>
      </section>

      <section className={panelClass}>
        <h2 className={sectionTitleClass}>Your grade</h2>
        <div className="flex flex-col gap-3">
          <p className={bodyClass}>
            While a term is open, your grade is provisional. It is calculated
            from the work graded so far, so it will change as more work is
            graded. Once the term is finalized, the final grade counts missing
            work as zero.
          </p>
        </div>
      </section>

      <section className={panelClass}>
        <h2 className={sectionTitleClass}>
          Due dates and last accepted dates
        </h2>
        <div className="flex flex-col gap-3">
          <p className={bodyClass}>
            The due date is your target. Work turned in after it is marked
            late. Some assessments also have a last accepted date — after
            that, the work can no longer be turned in. If there is no due
            date, the work is always open until its last accepted date or the
            end of the term.
          </p>
        </div>
      </section>

      <section className={panelClass}>
        <h2 className={sectionTitleClass}>Exam readiness</h2>
        <div className="flex flex-col gap-3">
          <p className={bodyClass}>
            Before you can start a term exam, the required components for that
            term must be complete. Your subject page shows how many required
            components you have completed and lists what is still needed,
            with links that take you straight to the work. Starting the exam
            locks the term&rsquo;s curriculum and schedule, so only start when
            you are ready.
          </p>
        </div>
      </section>

      <section className={panelClass}>
        <h2 className={sectionTitleClass}>Enrolling in subjects</h2>
        <div className="flex flex-col gap-3">
          <p className={bodyClass}>
            Tap Sections to request your section or a transfer. When an
            administrator approves your section, its approved subjects appear
            on your Overview. Contact your administrator if a subject is
            missing.
          </p>
          <p className="flex flex-wrap gap-x-5">
            <Link href="/student/sections" className={linkClass}>
              Sections
            </Link>
            <Link href="/student" className={linkClass}>
              Overview
            </Link>
          </p>
        </div>
      </section>

      <section className={panelClass}>
        <h2 className={sectionTitleClass}>If a page sends you back</h2>
        <div className="flex flex-col gap-3">
          <p className={bodyClass}>
            If opening a lesson or exam sends you back to your subjects, the
            page may be unpublished, or your enrollment may still be waiting
            for approval. Ask your teacher if it keeps happening.
          </p>
        </div>
      </section>
    </main>
  );
}
