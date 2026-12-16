# Teacher file attachments — Cloudinary design (design)

Status: **Implemented locally 2026-12-16 (not deployed).** Owner
approved Cloudinary and the implementation plan subject to the
verification gates (executed same day, § Gate outcomes) and the
conditions recorded in `docs/superpowers/plans/2026-12-16-teacher-file-attachments.md`:
Free tier, official server SDK, mandatory malware-scan quarantine
(never CLEAN on sniff alone), and staged local commits. Production
launch remains gated on scanner configuration and separate rollout
approval; this document alone authorizes no deployment.
Companion surfaces: the Teacher authoring spec
(`2026-12-16-teacher-authoring-and-curriculum-design.md`, attachments
section) and the assessment spec. Functional rules remain in
[academic-workflows.md](../../specifications/academic-workflows.md);
new `FIL-*` requirements will be added there only at implementation
approval, not by this design.

## Intent

Teachers need to attach real classroom files — worksheets, slides,
photos of board work, reference PDFs — to lessons and assessments.
Today lessons carry Markdown only and assessments carry Markdown
instructions only; student submissions are text plus an optional
HTTP(S) link (`ROADMAP.md` deferred list). This design adds
teacher-uploaded, multiple, private attachments to lessons and
assessments, readable by enrolled students and subject managers,
with finalized-term, exam-lock, and oversight restrictions enforced
server-side. Student submission uploads and video stay out of scope.

## Goals

- Multiple attachments per lesson and per assessment, ordered, removable.
- Initial formats: PDF, DOCX, PPTX, XLSX, PNG, JPEG, WebP.
- Private delivery only: no permanent public URLs; every download is
  server-authorized and expires (verified mechanism in § Provider verification).
- Server-verified registration: cross-subject injection, duplicate
  registration, malicious files, and concurrent limit-bypass rejected.
- Retryable cleanup/reconciliation, because Cloudinary operations
  cannot join the PostgreSQL transaction.
- Preserve the six component types/slots, exam locks (EXM-05),
  finalization immutability (GRD-05), enrollment authorization
  (ACC-04/05), and read-only Academic Oversight.

## Non-goals

- Student submission file uploads (separate future design; submissions
  stay text + optional link, SUB-01…07 unchanged).
- Video uploads or streaming (also excludes video resource types).
- Editing files in-browser, transformations beyond identity delivery,
  OCR/AI tagging, or public sharing links.
- Changing `CurriculumSlot`, lesson Markdown, or assessment instructions semantics.

## Approaches considered

1. **Cloudinary signed direct upload + private delivery (chosen,
   conditionally).** `next-cloudinary` ^7.1.1 is already installed
   (unused) and `CLOUDINARY_URL` is reserved in `.env.example`; the
   2026-12-04 design chose this path (superseded only in that it was
   deferred). Server-signed browser uploads, folder-scoped keys,
   `type=private` assets, expiring download URLs. *Trade-offs: vendor
   account and credit-based pricing (below); delivery-cost caveats.*
2. **UploadThing.** No integration exists in this repo (verified
   2026-12-16: no dependency, config, or routes) — adopting it would
   mean starting over against an already-documented decision.
   Rejected for this phase.
3. **Vercel Blob.** Simplest ops on the current host, but new
   dependency anyway, storage/bandwidth billing at classroom scale,
   and weaker media tooling. Rejected unless Cloudinary verification
   gates fail.

## Provider verification (checked 2026-12-16, official Cloudinary docs/pricing)

- **Formats & resource types.** PNG/JPEG/WebP upload and deliver as
  `image` resources. PDF, DOCX, PPTX, XLSX upload/deliver as `raw`
  resources (format = file extension). Max file size by plan —
  image and raw alike: **Free 10 MB, Plus 20 MB, Advanced 40 MB**
  (compare-plans table). Our 10 MB/file proposal therefore fits the
  Free tier ceiling exactly; the app-level cap should still be set
  independently (see limits) so a plan change never silently raises it.
- **PDF delivery on Free** is blocked by default for abuse prevention;
  the console security setting **“Allow delivery of PDF and ZIP files”**
  must be enabled (paid plans remove the limitation). ZIP delivery
  stays unneeded and unallowed in our allowlist regardless.
- **Private delivery (all plans).** Assets uploaded with
  `type=private` are reachable only via signed/expiring URLs.
  `private_download_url(public_id, format, expires_at, resource_type,
  attachment)` mints a signed API-delivery URL: default expiry 1 hour,
  `attachment=true` forces download disposition, and `resource_type`
  covers `image`/`video`/**`raw`**. Costs/caveats from the docs: the
  file is delivered through an authenticated API request each time
  and is **not CDN-cached** (“costs twice the bandwidth” when
  embedded) — acceptable for click-to-download; for inline images it
  means every page view re-fetches the original. Derived versions of
  private assets are public unless **strict transformations** are
  enabled, so strict transformations are mandatory in this design
  (we generate no derived versions anyway).
- **Authenticated delivery (Advanced+ only).** `type=authenticated`
  plus signed URLs never expires by itself. True expiring,
  CDN-cacheable access — token-based (`__cld_token__` with `exp`/`acl`)
  or cookie-based — is a **premium feature requiring the Advanced
  plan** ($224/mo billed yearly at verification time), support-side
  enablement, a separate encryption key, and (cookies) a custom CNAME.
  **Not** assumed in phase 1; revisit only if uncached-delivery
  bandwidth becomes a measured problem.
- **Pricing model (credit-based, verified on pricing/compare pages).**
  1 credit = 1 GB managed storage **or** 1 GB image bandwidth **or**
  1,000 transformations, pooled per month. Free: 25 credits/mo.
  Plus: $89/mo yearly ($99 monthly), 225 credits/mo. Advanced:
  $224/mo yearly, 600 credits/mo. *Budget shape:* pilot on Free
  (10 MB cap, 25 pooled GB) is realistic for verification and small
  rollout; class-wide use (hundreds of students downloading
  multi-MB files, with private delivery uncached/double-counted)
  should be budgeted as **Plus** from the start of real classroom
  rollout. Exact credit metering for raw delivery and private
  downloads must be confirmed in the spike (Gate 3) — do not sign a
  plan on estimates alone.
- **Antivirus** is an optional add-on (e.g. ClamAV / web-risk
  scanning), plan-dependent. Phase 1 does not depend on it: uploaders
  are authenticated approved teachers, formats are allowlisted and
  server-verified, delivery is private and disposition-controlled.
  Recorded as residual risk + upgrade path, not a blocker.

## Data model (proposed, not yet migrated)

```prisma
model Attachment {
  id           String   @id @default(cuid())
  lessonId     String?  // exactly one of lessonId / assessmentId (DB CHECK)
  assessmentId String?
  storageKey   String   @unique // RETURNED Cloudinary public_id verbatim (raw ids keep their extension; image ids do not)
  fileName     String   // server-sanitized display name
  mimeType     String   // derived from verified provider format
  sizeBytes    Int      // verified from provider metadata
  scanStatus   AttachmentScanStatus @default(PENDING) // quarantine gate (§ Security); phase 1 sets CLEAN only after content sniffing passes
  position     Int      @default(0)
  uploadedById String
  deletePendingAt DateTime? // tombstone for retryable cleanup (§ Cleanup)
  createdAt    DateTime @default(now())

  lesson     Lesson?     @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  assessment Assessment? @relation(fields: [assessmentId], references: [id], onDelete: Cascade)
  uploadedBy User        @relation(fields: [uploadedById], references: [id])
  @@index([lessonId, position]) @@index([assessmentId, position])
}
```

- Folder convention: `sbhs/{subjectId}/{lesson|assessment}/{ownerId}/{uuid}`
  (random suffix; display name never becomes the key). Gate-learned
  form: pass bare `uuid` as `public_id` with a separate `folder`
  param — Cloudinary prepends the folder to the returned id, and for
  `raw` resources the returned `public_id` **includes the extension**
  (docx probe, § Gate outcomes). Download minting must use the
  returned id verbatim (extension included, `format` passed
  separately); the no-extension form 404s for raw files.
- `AttachmentScanStatus` = `PENDING | CLEAN | REJECTED`. Downloads
  require `CLEAN`. Phase 1 sets `CLEAN` only after the registration
  content-sniff passes (below); an AV add-on/webhook integration
  later flips rows through `PENDING` without a migration.
- Six component types unchanged: slots still point at lessons/
  assessments (CUR-02); attachments only hang off those targets.

## UI workflow (as proposed)

- **Teacher, Lesson page + Assessment page:** an “Attachments” sign
  panel (same component, owner-parameterized): ordered list
  (icon by format, name, size, date), **Upload files** with multiple
  selection → per-file progress (queued → uploading % → verifying →
  done/error with retry), **Remove** per file. Oversight/finalized
  viewers see list + download only. No drag-drop requirement; the
  file picker is the accessible path (keyboard-usable, labeled).
- **Student, Lesson page:** attachment list under the Markdown
  content; **Assessment page:** instruction attachments above the
  submission form. Designated-exam attachments follow EXM-02
  disclosure (hidden until eligible start). Download-only in phase 1.
- **Manager download:** teacher owner and admin oversight can download
  from teacher surfaces (read access mirrors ACC-05 viewer gate).

## Security requirements

- **Authorization (server-side, every operation):** signature,
  registration, and deletion require `requireSubjectTeacher` for the
  resolved subject (owner lookup from the lesson/assessment row,
  never from client-supplied ids) inside the term transaction
  (`lockSubjectAccess` pattern, ACC-05), plus `withWritableTerm`
  (finalized ⇒ reject, GRD-05) and the exam-start freeze
  (`assertNotStarted` semantics) for TERM-exam attachments and
  slot-mapped targets in designated terms (EXM-05/CUR-06).
  Oversight admins and impersonated sessions: download yes, mutate no.
- **Signed upload:** server signs fixed params only (folder,
  delivery type by format — images `type=authenticated`, raw
  documents `type=private` — timestamp); widget constraints are UX,
  not enforcement. (Gate revision 2026-12-16: unsigned *derived*
  versions of private images returned 200 with strict
  transformations off, while `authenticated` images denied unsigned
  originals **and** derivatives (401) yet still served expiring
  `private_download_url(type=authenticated)` downloads (200) —
  authenticated delivery removes the load-bearing dependency on the
  console strict-transformations toggle, which remains recommended
  defense-in-depth at rollout. Raw documents keep `type=private`:
  they have no derived versions and unsigned originals are denied.)
- **Verified registration:** the server independently fetches the
  asset (prefix listing per delivery type — single-resource lookup
  forms 404’d in gate probes — **plus a server-side private-download
  byte fetch**) and requires: returned `public_id` under the
  resolved owner’s folder prefix, format in allowlist map
  (pdf/docx/pptx/xlsx→raw; png/jpg/jpeg/webp→image), fetched bytes
  ≤ 10 MB with magic bytes matching the declared format (OOXML
  entry checks for docx/xlsx/pptx), and upload freshness within a
  short window. The row is inserted `PENDING` and flips to `CLEAN`
  only after the malware scan verdict (§ FIL-03); sniffing alone
  never marks CLEAN. Display name/MIME/size are derived server-side;
  client-sent values are ignored.
- **Duplicates & limits under concurrency:** `storageKey @unique`;
  re-registering the same key for the same owner/target returns the
  existing row (idempotent retry), any other reuse rejects. The
  per-owner cap (**10 files**) is checked **inside** the term-locked
  registration transaction, so parallel uploads cannot race past it;
  the signature endpoint’s pre-check is advisory only.
- **Malicious files:** allowlist only (no SVG/HTML/ZIP/executables —
  no XSS via inline SVG, no archive bombs); `X-Robots-Tag: noindex`
  on upload; documents delivered with attachment disposition; images
  delivered only from verified image resources. Residual malware risk
  accepted for phase 1 (authenticated teacher uploaders, private
  delivery) with the AV add-on as the documented upgrade path.
- **Delivery authorization:** a dedicated server action mints
  `private_download_url(expires_at = now + 300s)` only after
  re-checking enrollment (`requireStudentEnrollment`, ACC-04) or
  manager-viewer status (ACC-05), and exam disclosure (EXM-02).
  URLs are generated per request, never stored; expiry behavior is
  spike-verified (Gate 2) — an expired URL must fail, not merely look
  signed. Strict transformations enabled so no unsigned derived
  version can ever be generated publicly.

## Cleanup and reconciliation (no cross-system atomicity)

Cloudinary and PostgreSQL cannot share a transaction, so both
directions are made retryable and idempotent:

- **Upload path:** provider asset first, DB row second. Abandoned
  uploads (uploaded, never registered) are harmless orphans scoped by
  folder prefix; a sweep lists provider resources by prefix older
  than 24 h with no DB row and destroys them (dry-run report first).
- **Delete path:** (1) term-locked tx sets `deletePendingAt`
  (tombstone — row disappears from all lists immediately);
  (2) provider destroy (idempotent; “not found” counts as success);
  (3) tx hard-deletes the row. The sweep retries tombstones whose
  destroy step failed; a row is never hard-deleted before the
  provider asset is gone.
- **Registration failures** after provider upload leave the same
  orphan class as abandoned uploads — swept identically; the teacher
  sees a retryable error, never a half-registered file.

## Limits (proposed app-level, independent of plan ceilings)

| Limit | Value | Enforcement |
| --- | --- | --- |
| Per-file size | 10 MB | signature params + verified `bytes` at registration |
| Files per lesson/assessment | 10 | count check inside term-locked registration tx |
| Formats | pdf, docx, pptx, xlsx, png, jpg, jpeg, webp | verified format map (above) |
| Delivery URL life | 300 s | `expires_at` at mint time |

## Verification gates — outcomes (executed 2026-12-16, Free account, disposable `sbhs-gate-test/` assets, all destroyed after)

Method: signed REST calls from a throwaway script (credentials from
local `.env`, never printed); every test asset destroyed afterwards
and the prefix re-listed empty (`type=private` listing). The account
is on the **Free** plan (`/usage`: 0.18 of 25 credits used at gate
time, ~169 MB pre-existing storage not owned by this effort).

1. **Format round-trip — PASS with notes.** Signed `type=private`
   uploads succeeded for all 7 formats (PNG/JPEG/WebP as `image`;
   PDF/DOCX/XLSX/PPTX as `raw`). Expiring private downloads returned
   byte-identical content for JPEG/WebP/DOCX (magic-byte and
   OOXML-entry checks passed; DOCX delivered with
   `content-disposition: attachment`). Notes: (a) PNG was
   **re-encoded** by the provider (bytes differ, magic/dimensions
   intact) — registration must trust provider bytes, never a client
   hash; (b) raw `public_id`s include the extension and download
   minting must use the returned id verbatim (no-extension form
   404s); (c) PDF download was proven by the identical raw path as
   DOCX — re-verify PDF specifically in the implementation spike
   (Task 2 of the plan), including the Free-plan PDF-delivery toggle.
2. **Expiry & tamper — PASS.** A 5-second `private_download_url`
   served at t=0 (200), a tampered `expires_at` was rejected (401),
   and the same URL after expiry was rejected (401). Wrong-signature
   uploads were rejected (401). URL expiration is therefore
   *verified behavior*, not documentation faith.
3. **Signature reuse / overwrite — PASS (protection holds).**
   Replaying a valid signature+params with different bytes returned
   200 but the **original version and bytes were unchanged**
   (`overwrite=false` in the signed params is effective); the
   tampered-signature variant 401s. Residual surface is same-owner
   replay noise, handled by idempotent registration on `storageKey`.
4. **Public access — PASS for originals; CONDITIONAL for derivatives.**
   Unsigned originals 404 for every format. Unsigned *derived*
   private images (`/image/private/w_200/…`) returned **200** —
   exactly the documented leak when strict transformations are off.
   **Mandatory pre-launch console config:** enable strict
   transformations (and retest: unsigned derived must 401/404).
   Phase 1 generates no derived versions, but the setting is not
   optional. Admin-API single-resource lookup forms all 404’d in
   probes (even with `type=private`), while prefix listing worked —
   registration verification therefore uses prefix listing **plus a
   server-side private-download fetch** (contents sniffing), which
   is stronger than metadata lookup anyway.
5. **Plan ceilings & metering — PASS (Free viable for pilot).** An
   11 MiB raw upload was rejected live: “File size too large…
   Maximum is 10485760” (10 MB Free ceiling, matches compare-plans).
   Budget model (assumptions stated, verify metering in the account
   dashboard during rollout): ~56 files/subject-term at ~2 MB blended
   ≈ 110 MB/subject-term storage; class-wide downloads at 40
   students × ~2 deliveries × 2 MB × 1,344 files/yr ≈ 215 GB/yr
   (≈18 GB/mo), double-counted for uncached private delivery ≈
   36 credits/mo → exceeds Free (25), fits Plus (225) comfortably.
   Pilot (1–2 subjects) fits Free. Transformations: phase 1 delivers
   identity only (0 derived), but confirm whether upload-side image
   re-encoding draws credits in the dashboard before rollout.
6. **Malware / quarantine — EVALUATED, decision in plan.** No
   always-on scanning was assumed: authenticated-teacher uploaders +
   format allowlist + verified-content sniffing at registration
   (magic bytes; OOXML zip-entry checks — both proven feasible in
   the gate script by fetching bytes server-side) + private,
   disposition-controlled delivery. A Cloudinary marketplace
   antivirus/moderation add-on or external scan API remains an
   owner-priced option; the model therefore carries `scanStatus`
   (PENDING→CLEAN) from day one so enabling scanning later needs no
   migration, and downloads require CLEAN. Office/PDF limitation:
   files are pass-through raw (no conversion, preview, or AV inside
   Cloudinary) — students download and open locally; macro formats
   (.docm/.xlsm/…) stay outside the allowlist.

Failure of any gate would have returned to the approaches table
(UploadThing / Vercel Blob / Advanced-plan token access) before
schema work. Gates 1–6 pass or pass-with-mandatory-config as above;
the derived-access config item is tracked as Task 2, step 0 of the
implementation plan.

## Implementation plan (staged; starts only after this design + gates are approved)

0. **Spec/record:** add `FIL-*` requirements to `academic-workflows.md`
   (single authority), amend the Teacher authoring spec’s attachments
   section pointer, move the ROADMAP deferred row at ship time.
1. **Schema:** `Attachment` migration (model above, exactly-one-owner
   CHECK, indexes, relations; additive only).
2. **Server:** signature + register + delete + download-mint actions
   on the writer/viewer gates; provider verification util; sweep
   script (tombstone retries + orphan report/destroy).
3. **Teacher UI:** shared attachment-manager sign panel on lesson and
   assessment pages with multi-file progress and remove.
4. **Student UI:** read-only lists with exam-disclosure rule.
5. **Verification:** unit (format map, prefix/size checks,
   idempotent register), integration (writer/oversight/impersonation/
   finalized/exam-lock refusals, cross-subject injection, concurrent
   registrations against the cap under the term lock), PostgreSQL
   finalize-vs-register race, browser per the existing specs
   (teacher upload → student download on disposable data against the
   throwaway provider account), detector + axe on new panels.
6. **Rollout:** provision production env (`CLOUDINARY_URL` already
   reserved), enable PDF delivery + strict transformations, usage
   alerts at ~70% credits; keep submissions text+link unchanged.

## Open decisions left to the builder (minor, settled in plan if approved)

- Exact freshness window for registration (proposed 15 minutes).
- Image preview rendering (full original via expiring URL vs eager
  thumbnail variant signed at upload) — cost/quality call at plan time.
- Whether `uploadedById` deletion behavior needs `Restrict` vs
  `SetNull` (teachers are never hard-deleted casually; choose in migration).
