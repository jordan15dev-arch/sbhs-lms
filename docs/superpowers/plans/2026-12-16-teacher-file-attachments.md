# Teacher File Attachments — Implementation Plan

**Status: Implemented locally 2026-12-16 (not pushed, not deployed).
All local tasks (0–6) were executed in staged commits (`7a65061` …
`78b4522`) as recorded in `PROGRESS.md`. Task 7 rollout remains
blocked on a configured production malware scanner and separate owner
approval. Superseded while implementing, per owner condition: the
quarantine path in Task 3/“Open items” below — registration inserts
`PENDING` and only a passing configured-scanner verdict flips a row to
`CLEAN` (sniffing alone never does).** Design:
`../specs/2026-12-16-teacher-file-attachments-design.md` (including
2026-12-16 gate outcomes). This plan follows the Student plan shape
(Global Constraints / Review Focus / Tasks) and is written so each
task is independently reviewable as a local checkpoint commit.
Repository rule applies throughout: consult
`node_modules/next/dist/docs/` before changing framework behavior
(route handlers, server actions, caching).

## Global Constraints

- Cloudinary only; **no subscription purchase** — Free tier for
  development and the pilot gate re-check; Plus budgeting is an
  owner decision at rollout (Task 7), never assumed.
- No student submission uploads, no video, no derived/transformation
  delivery in phase 1.
- Every mutation re-checks authorization server-side
  (`requireSubjectTeacher` + term lock + finalized/exam-start
  freezes, ACC-05/GRD-05/EXM-05 patterns); UI hiding is never the gate.
- Cloudinary and PostgreSQL never share atomicity: tombstone-first
  deletes, orphan sweep, idempotent registration (§ Cleanup).
- Kill-switch: `ATTACHMENTS_ENABLED` env flag (default off in code
  until Task 7) hides upload controls and refuses signature minting;
  already-registered files remain downloadable by authorized viewers.
- Disposable test assets only under prefix `sbhs-gate-test/` in dev;
  production prefix `sbhs/{subjectId}/…` from the design.

## Review Focus

- Registration is the trust boundary: content sniffing, prefix,
  freshness, cap-under-lock, idempotency.
- Delivery minting re-checks enrollment/manager + exam disclosure.
- Cleanup/reconciliation actually runs (tests prove tombstone retry
  and orphan sweep against the fake/stub provider).
- Strict transformations + PDF-delivery toggle verified by HTTP
  probes before any teacher sees the UI (Gate 3 follow-through).

---

### Task 0: Records first (spec authority)

- Add `FIL-*` requirements to `docs/specifications/academic-workflows.md`
  (single functional authority): FIL-01 formats/limits, FIL-02
  verified registration, FIL-03 private expiring delivery,
  FIL-04 cleanup/reconciliation, FIL-05 freezes (finalized/exam-start/
  oversight) — each with sources/tests as they land.
- Update the Teacher authoring spec’s attachments pointer to
  “implemented” only at Task 7; move the ROADMAP deferred row then.
- Verify: link checker over `docs/` (0 broken), `git diff` docs-only.

### Task 1: Schema migration (additive)

- `Attachment` model exactly as designed (verbatim returned
  `storageKey @unique`, `scanStatus` enum PENDING/CLEAN/REJECTED,
  `deletePendingAt`, exactly-one-owner CHECK in migration SQL,
  indexes on owner+position, FK cascades from Lesson/Assessment,
  `uploadedById` Restrict).
- Migration generated and inspected in full before applying anywhere;
  apply only to disposable DBs during development (AGENTS.md rules).
- Verify: `prisma validate`; migration up/down on a throwaway
  cluster; historical rows untouched (additive table only).

### Task 2: Provider configuration + spike re-verification

- Step 0 (console, owner-visible checklist): enable **strict
  transformations**; enable **Allow delivery of PDF and ZIP files**
  if still on Free; confirm usage alerts; record screenshots of
  settings in the PR/commit notes (no secrets).
- Re-run the gate script’s PDF/DOCX download forms against the
  configured account (returned-id form) + derived-private probe
  (must now fail unsigned) — attach output to the commit.
- Add the server SDK: evaluate installed `next-cloudinary` ^7.1.1
  surface first (its bundled utils lack upload/Admin/private-download
  operations — proven in gates); expected outcome is adding the
  `cloudinary` v2 server package, or keeping the proven hand-rolled
  REST signing helpers in `src/lib/lms/attachment-provider.ts`.
  Owner sees the dependency delta in this commit for approval.
- Verify: spike script green incl. PDF; derived probe denied.

### Task 3: Server core (sign / register / delete / mint)

- `src/lib/lms/attachment-provider.ts`: sign-upload params
  (folder-scoped, `type=private`, `overwrite=false`, resource_type
  by format), Admin-API prefix listing, private-download minting
  (300 s, attachment flag by kind), destroy. All secrets server-only.
- Signature route handler (`src/app/api/attachments/sign/route.ts`
  or server action equivalent returning JSON): resolves owner from
  lesson/assessment id server-side → subject → writer gate + term
  lock read (finalized/exam-start refusals) → advisory cap check →
  returns signature params + server-generated `public_id` uuid.
  Gated by `ATTACHMENTS_ENABLED`.
- Register action (term-locked tx): re-check writer/finalized/freeze,
  count-under-lock ≤ 10, fetch+sniff bytes (magic + OOXML entries),
  freshness window (15 min), insert row `scanStatus=PENDING` and set
  `CLEAN` only on a passing configured-scanner verdict (sniffing alone
  never does; FIL-03); idempotent on `storageKey` (same owner/target →
  existing row; mismatched owner/target → reject). Sniff failure → destroy asset,
  no row, typed error.
- Delete action: writer gate + freezes → tombstone tx → provider
  destroy → hard delete tx.
- Download-mint action: enrollment (student) or manager-viewer
  (teacher/admin) re-check + EXM-02 disclosure for TERM exams →
  300 s `private_download_url`. Never persists URLs.
- Verify: unit tests (format map, signature params, sniff vectors
  incl. polyglot-ish mismatches), integration tests (oversight/
  impersonated/finalized refusals, cross-subject folder injection,
  duplicate register, cap race under lock), provider calls stubbed
  except Task 2’s live spike.

### Task 4: Cleanup & reconciliation

- Sweep script (`scripts/attachments-sweep.ts`): retry tombstones
  (`deletePendingAt` older than threshold), orphan report by prefix
  (dry-run default; `--destroy` explicit), both idempotent.
- Verify: integration test with stub provider (destroy failure →
  tombstone retained → retry succeeds; orphan listed then destroyed;
  registered assets never swept).

### Task 5: Teacher UI

- Shared `AttachmentManager` client component (sign panel): list,
  multi-file upload with per-file progress/error/retry, remove with
  pending state; oversight/finalized render read-only list.
  Uploads use Task 3’s signed params via the installed widget/SDK
  client path chosen in Task 2; progress from the uploader’s events.
- Wire into teacher Lesson page (new panel) and Assessment page
  (Details column, references for instructions); queries add
  attachments ordered by position/createdAt with download-mint
  actions. No slot/form changes.
- Verify: browser spec (teacher uploads a PNG + a DOCX on disposable
  data with stubbed-or-test-cloud provider per Task 2 outcome,
  oversize/overflow states, oversight read-only), axe 0
  serious/critical on both pages, detector clean.

### Task 6: Student UI (read-only)

- Lesson page: attachment list under Markdown (display name, size,
  format icon); Assessment page: instruction attachments above the
  submission form, TERM-exam set hidden until EXM-02 eligibility/start.
- All downloads go through the mint action (Task 3); no raw URLs in
  HTML. Student submission flow itself unchanged.
- Verify: browser spec (enrolled student downloads teacher PDF/DOCX;
  non-enrolled/pending student denied; designated-exam attachments
  hidden pre-start), axe 0, mobile stacking at 412px.

### Task 7: Rollout (separate owner approval)

- Provision production env (`CLOUDINARY_URL` already reserved),
  confirm console settings (strict transformations, PDF toggle,
  usage alerts ~70%), decide Free-vs-Plus from Task 2 metering with
  real dashboard numbers, flip `ATTACHMENTS_ENABLED` on.
- Update ROADMAP deferred row → Implemented with evidence; FIL-*
  statuses in workflows; PROGRESS entry with commit hashes.
- Verify: production smoke on synthetic teacher/student accounts
  only (no real student data), provider-console usage spot-check.

## Open items recorded honestly

- ~~No end-to-end AV scanning in phase 1 (sniff-only `CLEAN`)~~ —
  **superseded at implementation:** the owner required mandatory
  scanner quarantine, so Task 3 gained the scan-provider step
  (`ClamAvRestScanner`, `ATTACHMENTS_CLAMAV_URL`). An unscanned file
  stays `PENDING` and is never downloadable; browser E2E uses a
  test-only local scanner fixture. Configuring and verifying a real
  production scanner remains the launch gate (Task 7).
- Single-resource Admin lookup endpoints 404’d in every probed form;
  verification deliberately uses prefix listing + byte fetch instead.
- PNG round-trip is not byte-identical (provider re-encode) — by
  design we never compare client hashes.
