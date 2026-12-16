# Teacher file attachments — Cloudinary design (design)

Status: **Proposed, awaiting owner approval.** Owner approved
Cloudinary on 2026-12-16 subject to verifying authenticated delivery,
supported formats, plan limits, and storage costs — those verifications
are recorded in § Provider verification below and converted into
pre-implementation gates (§ Verification gates). This document designs
the feature only; **no migration or code change is authorized by it.**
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
  storageKey   String   @unique // Cloudinary public_id, folder-scoped
  fileName     String   // server-sanitized display name
  mimeType     String   // derived from verified provider format
  sizeBytes    Int      // verified from provider metadata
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
  (random suffix; display name never becomes the key).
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
  `type=private`, `resource_type` by declared format, timestamp);
  widget constraints are UX, not enforcement.
- **Verified registration:** server fetches Admin-API resource info
  for the `public_id` and requires: folder prefix matches the
  resolved owner, format in allowlist map (pdf/docx/pptx/xlsx→raw;
  png/jpg/jpeg/webp→image), `bytes` ≤ 10 MB, type is private, and
  `created_at` within a short freshness window. Display name/MIME/
  size are derived server-side; client-sent values are ignored.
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

## Verification gates (must pass before any migration)

1. **Spike round-trip** on a throwaway Cloudinary account: signed
   private upload + `private_download_url` delivery for one sample of
   each of the 7 formats (raw for office/PDF, image for PNG/JPEG/WebP),
   including enabling PDF delivery on Free and confirming strict
   transformations block unsigned derived access.
2. **Expiry proof:** mint a 60-second URL, confirm it serves before
   and returns an error after expiry; confirm a tampered signature
   fails. (This is the “verified URL expiration behavior” condition.)
3. **Plan/metering proof:** confirm on the account’s usage page how
   raw storage, image bandwidth, and uncached private downloads draw
   credits; re-run the §Provider-verification budget with real
   numbers and confirm Free-vs-Plus for pilot/rollout.
4. **SDK check:** confirm the server SDK surface needed
   (`cloudinary` v2 signature + Admin API + `private_download_url`
   with `resource_type: "raw"`) against the installed
   `next-cloudinary` ^7.1.1; add the server SDK dependency only if
   the wrapper does not already provide it.

Failure of any gate returns to the approaches table (UploadThing /
Vercel Blob / Advanced-plan token access) before schema work.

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
