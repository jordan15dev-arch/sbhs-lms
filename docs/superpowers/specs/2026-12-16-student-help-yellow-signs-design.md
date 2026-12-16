# Student Help page — Yellow Signs (design)

Status: Approved by extension 2026-12-16 (owner: "how about the
help page", following the established per-page Yellow Signs
pattern). This closes the student surface set: dashboard, shell,
catalogue, subject detail, deadlines, module, lesson, and
assessment pages are already shipped sign surfaces.

## Intent

`/student/help` still renders in the shared grammar (small
`text-lg` title, hairline-separated sections, small `font-heading`
subheads) inside the sign shell. Redesign into Yellow Signs:
monumental title, sign section panels. Presentation only — every
word, link, and href preserved verbatim; the page has no data.

## Design contract

- Header: Fira monumental `Help` + `--sign-muted` subtitle
  (copy unchanged, `max-w-prose` measure kept).
- Sections: one bordered sign panel (`border-2 --sign-line`, card
  bg, `p-4 sm:p-5`) per existing section; Fira extrabold section
  titles (same panel grammar as subject detail / lesson pages);
  body paragraphs keep `text-sm leading-relaxed max-w-prose` in
  `--sign-fg`.
- Inline links ("Browse subjects", "Overview"): bold sign links
  with inset `--sign-focus` rings (inline in prose flow, not
  44px flex links); hrefs and link text unchanged.
- `aria` structure unchanged: single `h1`, `h2` per section, no
  new landmarks.

## Verification

- Screenshots phone/desktop × light/dark + 320px, full-page;
  axe zero light+dark; detector clean; tsc/ESLint; full
  `npm test` (61 pass / 1 known pre-existing failure);
  finish-review verdict.
