<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## SBSH-LMS rules

- Reuse the role dashboards in `src/app/(protected)`, shared UI in `src/components`, academic logic in `src/lib/lms`, and existing Prisma models. Preserve historical records; do not invent production data or grading weights.
- For Junior High (Grades 7–10), each subject has Preliminary, Midterm, and Finals terms. Each term has 18 numbered modules followed by its examination. Each module contains Term Activity, Learning Material, Analysis & Application, Generalization, Evaluation, and Assignment.
- Track learning completion separately from grades. Count published, required components; use school-approved grading policy. Check exam eligibility on the server.
- Authorize academic reads and writes using trusted Student, Teacher, or Admin records, verified enrollment, and teacher assignment. Apply the same rules to password and Google sessions.
- Keep finalization checks and academic writes in a shared transaction using `src/lib/lms/term-write.ts`. Finalized terms and grade snapshots must remain immutable.
- `npm run build` generates Prisma Client and compiles Next.js only. Keep migrations out of builds. Test with disposable databases; follow `docs/deployment/2026-12-21-section-enrollment.md` for the separately approved maintenance migration and staged promotion.

## Database safety (mandatory)

- Identify every database by schema profile (schemas, tables, enums, `_prisma_migrations`), never by Console/Vercel name alone. See `docs/deployment/database-inventory.md`. One Prisma project holds several look-alike databases (prod, preserved fallbacks, cloud service, auth-only); a wrong-database credential caused the 2026-12-13 P3005 outage.
- Production credentials are owner-only break-glass access. Everyday development uses a dev database, never production. Rotate production credentials quarterly and immediately after suspected exposure: create new credential → verify → update env → deploy → delete old → confirm old fails. Never record credential values (or hashes of them) in repo, docs, chat, or logs.
- Before any migration, restore, or cutover: verified backup with SHA-256 recorded, migration SQL inspected in full (destructive ops, status resets, unique-index risks), and a rollback path. Never `migrate reset`, `db push`, or `migrate resolve` without explicit owner consent for that exact action. Baselining a wrong database is data loss disguised as a fix.
- P3005 means "non-empty schema, no migration history" — stop and prove which database you connected to; do not baseline past it.
- Restores go only into a verified empty, distinct destination. After restore, wipe `Session`/`Verification` rows before cutover so stale cookies cannot resurrect old sign-ins. Never merge databases automatically or modify historical audit records (`AccessDecision`, finalized term snapshots).
- Deploy code and its migrations together. Never apply migrations to the production database ahead of their code without a written, approved plan.
- Follow the `database-recovery` skill (`.agents/skills/database-recovery/`) for credential loss, P3005, restore, cutover, and rollback work, and stop at its approval gates.

## Communication and Reporting Preferences

- Use a two-level reporting format.
- **Part 1 — Simple Summary:** explain in plain English what was found or completed, why it matters, what changes for the user, remaining problems, and the recommended next step or required approval. Keep this section concise and easy to understand.
- **Part 2 — Technical Review:** provide sufficient technical information for independent AI-assisted review, including root causes and affected files; implementation and architectural decisions; security and authorization implications; transaction and concurrency guarantees where applicable; exact test results and known failures; deviations from approved specifications; limitations, risks, and unresolved issues; and Git commit hashes and working tree status.
- Keep Part 2 structured and avoid unnecessary repetition, but never omit material technical information for brevity. Do not impose a strict word limit on technical reports.
- Present important decisions as numbered options with advantages, disadvantages, and your recommended choice.
- Use short tables and checklists where helpful. Clearly distinguish completed, pending, and blocked tasks.
- Simplify communication, not analysis, implementation, testing, or documentation. Maintain the same standards for security, code quality, testing, and documentation.
