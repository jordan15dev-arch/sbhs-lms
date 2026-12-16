# Student Deadlines page — Yellow Signs (design)

Status: Approved by extension 2026-12-16 (owner: "next page which is
the deadlines", following the subjects-page redesign pattern).

## Intent

`/student/calendar` (Deadlines) still renders in the shared grammar
inside the sign shell. Redesign into Yellow Signs, consistent with
dashboard/catalogue/detail: monumental title, day-group sign panels,
grade-tile deadline rows, sign empty state. Presentation only —
grouping, dates, hrefs, and copy preserved verbatim.

## Design contract

- Header: Fira monumental `Deadlines` + `--sign-muted` subtitle
  (copy unchanged).
- Groups: Fira extrabold day heading (Today/Tomorrow/full date,
  logic unchanged) + tabular `{n} due` count derived from the group.
- Rows: one bordered sign panel per day (`border-2 --sign-line`,
  card bg), hairline row separators; each row is a full-row link
  (`min-h-14`, ≥44px) with a grade-color pictogram tile (grade
  numeral, `aria-hidden`; subject title text retained in meta),
  bold title, muted `Subject · date` meta, chevron affordance.
  Focus: inset `--sign-focus` ring.
- Empty state: bordered sign panel, CalendarDays icon, existing
  copy, black sign-style Browse subjects button.
- Query: add `gradeLevel: true` to the subject select in
  `getUpcomingDeadlines` (the only data change; same rows/order).

## Verification

- Screenshots phone/desktop × light/dark; axe zero on the page
  light+dark; detector clean; tsc/ESLint; full `npm test`
  (61 pass / 1 known pre-existing failure); finish-review verdict.
