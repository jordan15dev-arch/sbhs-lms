# Teacher Students — owner acceptance and controlled release

**2026-12-27 · implementation `54c680d` · owner manual acceptance PASSED · Phase 5 complete.**
This is a checklist for future decisions. No remote operation is authorized by
this document. The Dec 26 acceptance was for a different release.

References: [TST-01–05 and approved decisions](../specifications/2026-12-20-teacher-students.md),
[regression results](../../PROGRESS.md), [operations](operations.md),
[database identification](database-inventory.md).

## 1. Local visual preview

Open [sign in](http://127.0.0.1:3115/auth/sign-in) on the preview computer.
Use a fresh private window or a separate browser profile for each role. Sign
out between accounts if reusing a window. Use full emails in **Username**.
The temporary password is in `%LOCALAPPDATA%\Temp\opencode\sbhs-accept-54c680d\password.txt`
on that computer. Do not paste it into reports or use a real account. If sign-in
is rate limited, allow the displayed cooldown before trying again.

| Synthetic account | Purpose |
| --- | --- |
| `phase5-teacher@phase5.test` | Primary roster and grades |
| `phase5-teacher2@phase5.test` | Different teacher with one shared student |
| `empty@phase5.test` | Approved teacher with no subjects |
| `phase5-tsd-student@phase5.test` | TS Detail Student, own performance |
| `phase5-admin@phase5.test` | Academic Oversight |

The production-mode standalone build runs on IPv4 loopback only, with a fresh
in-memory PGlite test database, synthetic credentials and no project `.env` file
in the preview copy. This is an interactive local test, not a durable deployment.
No external email, Google login, scanning or delivery service is required. Do not
expose the port publicly. Use browser device emulation for mobile layout.

Phase 5 automated smoke verified UI login for the primary teacher, roster and
detail, both empty states, second-teacher denial, admin oversight and student
grade/Teacher denial. The other role sessions used the local password API.
These observations do not complete the checklist below.

The temporary launcher and data are outside Git. To stop this specific preview
after review, create an empty `STOP` file in the same directory as `password.txt`.
The launcher stops the app, discards the database and removes the password file.
Verify port 3115 is closed and remove the temporary preview directory afterward.
An abrupt shutdown may require manual cleanup of the temporary files. A restart
requires a fresh fixture; never reconnect to a persistent database.

## 2. Owner checklist — retained for repeat verification

The owner confirmed overall success. Individual checkbox results were not
reported; the blank boxes below are a reusable checklist for subsequent reviews.

Record **pass / fail / deferred**, role, browser, viewport and any issue for
each group. Use only synthetic screenshots. Avoid changing grades or memberships
before checking the expected baseline.

### Teacher

- [ ] **TST-01:** Open Teaching → [Students](http://127.0.0.1:3115/teacher/students).
  Expect 29 unique students, page 1 of 2. Check linked names, email, section
  chips, subject/status labels and counts. Search `TS Ada`: one student,
  two offerings and one submission awaiting grading.
- [ ] **TST-02:** Select TS Mabini, TS Rizal and Unassigned in turn. Check
  All sections, name/email search, grade, subject and each enrollment status.
  Try all four sorts, Next/Previous and refreshing a filtered URL. A changed
  filter returns to page 1. `?page=999` clamps to the last page.
- [ ] **TST-05:** Search `zzzzzzz` → “No students match these filters”; clear
  filters to restore the roster. As `empty@phase5.test`, expect “No students yet”.
- [ ] **TST-03:** As the primary teacher, open [TS Detail Student](http://127.0.0.1:3115/teacher/students/phase5-tsd-student).
  Confirm current TS Rizal, approved TS Detail Subject first, and revoked
  Science history without performance. Search TS Ben Pending, TS Cora Rejected
  and TS Dana Revoked separately: inactive offerings show status only.
- [ ] **TST-04:** Preliminary shows **80% provisional**, **4/36** required
  components, 18 modules and **Exam not confirmed** with a reason. Activity 1
  shows **8/10** and “Great work”; Activity 2 awaits grading. Follow View grading
  to the matching assessment and return without saving.
- [ ] Midterm shows **87% finalized**. Finals is unconfigured. No synthetic
  zero grade or fabricated progress should appear. Switch terms using the keyboard.
- [ ] As the primary teacher, `TS Eli Transfer` has two visible offerings. As
  Teacher Two, Eli shows only TS Other Subject. Open the same TS Detail Student
  link as Teacher Two: expect “Page not found” with no student identity.

### Student

- [ ] Open [own subject](http://127.0.0.1:3115/student/subjects/phase5-tsd-subject?term=PRELIM).
  Compare completion, exam reason, activity score, feedback and provisional
  grade with the teacher view. Check the finalized Midterm result.
- [ ] Open both Teacher links above directly. Access must be denied and no
  other student’s details displayed. Check that the revoked offering grants
  no current learning access.

### Administrator

- [ ] Open Teaching → Students. Confirm Academic Oversight and all three
  offerings for Eli across the two teachers. Confirm the same TS Rizal
  membership, academic values and historical status for TS Detail Student.
- [ ] Follow the assessment link. No grade-save, finalization or other academic
  write control should be available in oversight. If using impersonation, verify
  the read-only restriction persists and end impersonation before switching roles.
- [ ] Review Admin → Users at normal and reduced motion for low-contrast text.
  Record the exact element, theme and viewport if observed.

### Cross-role usability and outstanding checks

- [ ] Review light/dark appearance, phone width (412 px), desktop (1280 px),
  zoom, visible keyboard focus, wrapping and screen-reader labels. Record any
  physical-device or assistive-technology checks deferred.
- [ ] Review the limits of the synthetic evidence: a scored activity exercises
  the grading link; a graded exam needs a separate scenario. A teacher with
  subjects but zero enrollments shares the unfiltered empty branch. The Eli
  fixture models shared visibility; actual transfer/reversal and preservation
  are covered by the section integration and browser suites.

**Owner decision:** PASSED · **Reviewer/date:** Owner, 2026-12-27 · **Local build:** `54c680d`

**Reported exceptions:** none. **Authorization:** Gate 1 local freeze only.

## 3. Controlled release plan — future, separately authorized gates

### A. Freeze and review locally

**Gate 1 record, 2026-12-27:** Remote `main` fetched and independently confirmed
at `2a48d83`. `02c342e` documents the accepted application. The seventh outgoing
commit, containing this sign-off, is the freeze point. Use its full Git SHA for
the candidate; any change requires a new comparison and freeze decision.
Last recorded healthy rollback destination: D3 `dpl_7fmTJCPSgKorNzfgKKyudEdczXKj`
at `fb1923e9c13c2af529ea8626d408c5f9df5dae68`. The older `cefce99` was D3's
predecessor. No live check was authorized. If D3 has changed or is unavailable,
stop and obtain approval for a verified replacement. Gate 2 remains closed.

1. Obtain explicit owner acceptance of the reviewed revision and record all
   exceptions. Treat any unauthorized disclosure, write, lost history or wrong
   grade as a stop condition. Recheck after any code change.
2. Record `git status -sb`, `git rev-parse HEAD`, `git cherry -v origin/main HEAD`,
   `git diff --stat origin/main..HEAD` and `git diff --check origin/main..HEAD`.
   Before publishing, refresh remote state with authorization. Stop on divergence,
   unexpected files, failing checks or a different deployment baseline.
3. Local tracking base at preparation: `2a48d83`. Outgoing history before this
   documentation commit: `52493b0` (prior release documentation only), `4227091`
   (scope), `250a4c8` (roster), `2805cc1` (detail), `54c680d` (performance and
   regression). Include this document's commit in the frozen SHA. The last
   recorded production revision `fb1923e` differs from the tracking base by
   documentation only. This is offline evidence; verify the actual live SHA later.
4. Reconfirm the diff from the actual live SHA, including `prisma/`, lockfiles,
   authentication, workflow and deployment config. This release expects **no
   schema migration, environment change or data conversion**. Stop if one is
   needed. Do not run a release migration. Keep full-repository lint cleanup
   in a separate maintenance task; obtain a disposition if CI enforces it.
5. For a changed candidate, repeat `npm test`, `npm run test:release`,
   `npm run test:postgres`, `npx tsx --test tests/performance/teacher-students.postgres.ts`,
   `npx tsc --noEmit`, changed-file ESLint and `npm run test:browser -- --timeout=300000`.
   Use only explicitly authorized disposable test initialization. PostgreSQL tests
   require `FINALIZATION_TEST_POSTGRES_URL` for a dedicated empty loopback cluster;
   the benchmark requires `127.0.0.1` and `/postgres`. Browser tests use
   `PHASE5_PGLITE=1` and build/start the production app with synthetic credentials.
   Do not inherit a real database URL. Confirm teardown. Compare results with
   the [Phase 4 baseline](../../PROGRESS.md).

### B. Candidate creation and verification (Gate 2 — pending approval)

1. Obtain separate publication and candidate authorization. Verify team, project,
   protected Git integration, target, allowed origin and deployment-protection
   policy before pushing. Stop if pushing would automatically promote to production.
   Build the exact reviewed SHA without assigning the public domain. Preserve
   the last known healthy deployment and record its ID, SHA, aliases and rollback
   operator. Never promote the historical candidate-auth test snapshot D2.
2. Use an isolated synthetic database for authenticated testing. Verify its
   schema/table/enum/migration-history profile against the intended test baseline
   before use. No production accounts, copied production data or public bypasses.
   Confirm READY, correct source SHA, successful build, no migration execution,
   static assets and auth health. Check anonymous denial, login, sign-out and
   same-origin protections. Keep normal production security controls intact.
3. Repeat the role checklist, including foreign IDs, read-only oversight,
   impersonation, transfer/reversal, frozen grades and regression of the existing
   assessment flow. Capture redacted results and latency/error baselines. Test
   writes only on synthetic data. Investigate any accessibility or integrity failure.
4. A synthetic-data or candidate-auth-enabled deployment **must never be promoted**.
   After separate owner approval prepare a production-target artifact for the
   same immutable SHA under the existing production policy, without public alias
   assignment. Verify candidate opt-in is off, deployment protection unchanged,
   approved bindings, build logs, origin checks and anonymous behavior. Stop for
   approval if authenticated verification requires a configuration change.

### C. Promotion and rollback

1. Require explicit owner go/no-go for the exact artifact, rollback destination,
   monitoring window and named operator. Recheck live alias, target SHA, logs,
   baseline health and rollback availability immediately before promotion.
2. Promote only the verified production-target artifact. Record deployment ID,
   time and aliases. Confirm the public domain resolves to that ID, authentication
   works and protected routes deny anonymous access. Any authorized live role
   smoke must be read-only and avoid collecting personal information.
3. **Rollback immediately** for cross-teacher disclosure, unauthorized academic
   mutation, incorrect grades/history, broken authentication or widespread route
   failures. For sustained error or latency regressions, pause and follow the
   monitoring thresholds below. The authorized operator restores the previously
   verified healthy deployment using the platform rollback/alias mechanism.
   Recheck identity, health, sessions and protected routes; notify the owner and
   preserve redacted evidence. No schema reversal, data restore or history edit.
   Application rollback cannot undo writes: suspected data damage triggers a
   separate incident and owner-approved recovery process.

### D. Monitoring and closure

- Record the prior 30-minute baseline. At promotion, +5, +15 and +30 minutes
  check runtime errors, 5xx rate, login failures, unexpected denials, roster/detail
  latency, assessment failures and database timeouts/pool pressure. Compare with
  similar traffic; avoid recording student IDs, emails or session values.
- Proposed operator thresholds for owner confirmation: repeated health-check
  failure, or 5xx above 1% or route p95 above twice baseline for five minutes
  with adequate traffic, triggers investigation and rollback if persistent.
  At low volume inspect individual errors and repeat approved read-only probes.
  Any security or integrity failure overrides the observation window.
- Continue observation after rollback or a late failure. Record final disposition,
  outstanding issues and owner confirmation separately. A clean dashboard alone
  does not constitute manual acceptance.
