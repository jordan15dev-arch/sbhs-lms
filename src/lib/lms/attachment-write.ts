import { randomUUID } from "node:crypto";
import { unscannedDemoEnabled } from "./attachment-demo";

import { prisma } from "@/server/db/prisma";
import {
  ATTACHMENT_FORMATS,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_PER_OWNER,
  formatFromMimeType,
  attachmentsEnabled,
  destroyProviderAssets,
  fetchAttachmentBytes,
  listProviderAssetsByPrefix,
  signAttachmentUpload,
  type AttachmentFormat,
  type ProviderAssetInfo,
} from "./attachment-provider";
import {
  getAttachmentScanner,
  sniffAttachment,
  type AttachmentScanner,
} from "./attachment-scan";
import {
  lockSubjectAccess,
  TermFinalizedError,
  withWritableTerm,
} from "./term-write";

/**
 * Teacher attachment writes (FIL-01…06). Core logic takes an explicit
 * actor (session checks happen in the action/route wrappers) so it is
 * integration-testable; every mutation still runs inside
 * `withWritableTerm` (term lock + manager re-check + finalized guard)
 * and the exam-start freeze. Provider calls are injectable for tests.
 */

export class AttachmentError extends Error {}

export type AttachmentOwner =
  | { kind: "lesson"; id: string }
  | { kind: "assessment"; id: string };

export type AttachmentDeps = {
  fetchBytes?: (input: { storageKey: string; format: AttachmentFormat }) => Promise<Buffer>;
  listAssets?: (input: {
    resourceType: "image" | "raw";
    deliveryType: "private" | "authenticated";
    prefix: string;
  }) => Promise<ProviderAssetInfo[]>;
  destroyAssets?: (input: {
    resourceType: "image" | "raw";
    deliveryType: "private" | "authenticated";
    storageKeys: string[];
  }) => Promise<void>;
  /** Explicit null = no scanner configured (never CLEAN). Undefined = env default. */
  scanner?: AttachmentScanner | null;
};

type OwnerContext = {
  subjectId: string;
  term: string;
  subjectTermId: string | null;
  isTermExam: boolean;
  designated: boolean;
  slotMapped: boolean;
};

export async function resolveAttachmentOwnerContext(
  owner: AttachmentOwner,
): Promise<OwnerContext | null> {
  if (owner.kind === "lesson") {
    const lesson = await prisma.lesson.findUnique({
      where: { id: owner.id },
      select: {
        slots: { select: { kind: true } },
        module: {
          select: {
            term: true,
            subjectId: true,
            subject: { select: { juniorHighWorkflow: true } },
          },
        },
      },
    });
    if (!lesson) return null;
    const termRow = await prisma.subjectTerm.findUnique({
      where: { subjectId_term: { subjectId: lesson.module.subjectId, term: lesson.module.term } },
      select: { id: true },
    });
    return {
      subjectId: lesson.module.subjectId,
      term: lesson.module.term,
      subjectTermId: termRow?.id ?? null,
      isTermExam: false,
      designated: lesson.module.subject.juniorHighWorkflow,
      slotMapped: lesson.slots.length > 0,
    };
  }
  const assessment = await prisma.assessment.findUnique({
    where: { id: owner.id },
    select: {
      scope: true,
      slots: { select: { kind: true } },
      subjectTerm: {
        select: {
          id: true,
          term: true,
          subjectId: true,
          subject: { select: { juniorHighWorkflow: true } },
        },
      },
    },
  });
  if (!assessment) return null;
  return {
    subjectId: assessment.subjectTerm.subjectId,
    term: assessment.subjectTerm.term,
    subjectTermId: assessment.subjectTerm.id,
    isTermExam: assessment.scope === "TERM",
    designated: assessment.subjectTerm.subject.juniorHighWorkflow,
    slotMapped: assessment.slots.length > 0,
  };
}

function ownerFolder(ctx: OwnerContext, owner: AttachmentOwner): string {
  return `sbhs/${ctx.subjectId}/${owner.kind}/${owner.id}`;
}

async function assertNotFrozenInTx(
  tx: Parameters<Parameters<typeof withWritableTerm>[2]>[0],
  ctx: OwnerContext,
  subjectTermId: string,
) {
  if (!ctx.designated && !ctx.isTermExam) return;
  const term = await tx.subjectTerm.findUnique({
    where: { id: subjectTermId },
    select: { examStartedAt: true },
  });
  if (term?.examStartedAt && (ctx.isTermExam || ctx.slotMapped)) {
    throw new AttachmentError("This term's examination has started; attachments are locked.");
  }
}

/** Persist the term row for a teacher write path (mirrors ensureSubjectTerm). */
async function ensureWritableSubjectTermId(
  ctx: OwnerContext,
  actorId: string,
  impersonated: boolean,
): Promise<string> {
  if (ctx.subjectTermId) return ctx.subjectTermId;
  return prisma.$transaction(async (tx) => {
    await lockSubjectAccess(tx, ctx.subjectId, { id: actorId, kind: "manager", impersonated });
    await tx.subjectTerm.createMany({
      data: { subjectId: ctx.subjectId, term: ctx.term as never },
      skipDuplicates: true,
    });
    const row = await tx.subjectTerm.findUniqueOrThrow({
      where: { subjectId_term: { subjectId: ctx.subjectId, term: ctx.term as never } },
      select: { id: true },
    });
    return row.id;
  });
}

function ownerWhere(owner: AttachmentOwner) {
  return owner.kind === "lesson"
    ? { lessonId: owner.id, deletePendingAt: null }
    : { assessmentId: owner.id, deletePendingAt: null };
}

function sanitizeFileName(raw: string, fallbackExt: string): string {
  const base = raw.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, "").trim() ?? "";
  const cleaned = base.slice(0, 200);
  return cleaned || `attachment.${fallbackExt}`;
}

export { formatFromMimeType };

/**
 * Advisory pre-check + signing for a direct browser upload. The
 * authoritative cap/freeze checks re-run inside registration’s
 * term-locked transaction; this exists so honest mistakes fail fast.
 */
export async function signAttachmentUploadForTeacher(input: {
  actorId: string;
  impersonated: boolean;
  owner: AttachmentOwner;
  format: AttachmentFormat;
}) {
  if (!attachmentsEnabled()) throw new AttachmentError("File uploads are not enabled.");
  const ctx = await resolveAttachmentOwnerContext(input.owner);
  if (!ctx) throw new AttachmentError("That item could not be found.");
  const subjectTermId = await ensureWritableSubjectTermId(ctx, input.actorId, input.impersonated);
  const term = await prisma.subjectTerm.findUnique({
    where: { id: subjectTermId },
    select: { finalizedAt: true, examStartedAt: true },
  });
  if (term?.finalizedAt) throw new TermFinalizedError();
  if (term?.examStartedAt && (ctx.isTermExam || (ctx.designated && ctx.slotMapped))) {
    throw new AttachmentError("This term's examination has started; attachments are locked.");
  }
  const count = await prisma.attachment.count({ where: ownerWhere(input.owner) });
  if (count >= ATTACHMENT_MAX_PER_OWNER) {
    throw new AttachmentError(`This item already has the maximum of ${ATTACHMENT_MAX_PER_OWNER} attachments.`);
  }
  const folder = ownerFolder(ctx, input.owner);
  return signAttachmentUpload(folder, randomUUID(), input.format);
}

/**
 * Register a directly-uploaded asset: verify contents, sniff, scan,
 * then insert inside the term lock. Returns the row; CLEAN requires a
 * passing scanner verdict (FIL-03) — sniff-only rows stay PENDING.
 */
export async function registerAttachmentForTeacher(input: {
  actorId: string;
  impersonated: boolean;
  owner: AttachmentOwner;
  storageKey: string;
  format: AttachmentFormat;
  fileName: string;
  deps?: AttachmentDeps;
}) {
  const deps = input.deps ?? {};
  const info = ATTACHMENT_FORMATS[input.format];
  const ctx = await resolveAttachmentOwnerContext(input.owner);
  if (!ctx) throw new AttachmentError("That item could not be found.");
  const folder = ownerFolder(ctx, input.owner);
  const prefix = `${folder}/`;
  if (!input.storageKey.startsWith(prefix)) {
    throw new AttachmentError("That file was not uploaded to this item.");
  }
  const remainder = input.storageKey.slice(prefix.length);
  const remainderOk =
    info.resourceType === "raw"
      ? remainder.endsWith(`.${input.format}`) && /^[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(remainder)
      : /^[A-Za-z0-9_-]+$/.test(remainder);
  if (!remainderOk) throw new AttachmentError("That file was not uploaded to this item.");

  const existing = await prisma.attachment.findUnique({ where: { storageKey: input.storageKey } });
  if (existing) {
    const sameOwner =
      (input.owner.kind === "lesson" && existing.lessonId === input.owner.id) ||
      (input.owner.kind === "assessment" && existing.assessmentId === input.owner.id);
    if (!sameOwner || existing.uploadedById !== input.actorId) {
      throw new AttachmentError("This file has already been registered.");
    }
    if (existing.deletePendingAt) throw new AttachmentError("This attachment is being removed.");
    if (existing.scanStatus === "CLEAN" || existing.scanStatus === "UNSCANNED") {
      return { attachment: existing, created: false };
    }
    if (existing.scanStatus === "REJECTED") {
      throw new AttachmentError("This file failed the malware scan and was not attached.");
    }
  }

  const fetchBytes = deps.fetchBytes ?? fetchAttachmentBytes;
  const bytes = await fetchBytes({ storageKey: input.storageKey, format: input.format });
  const destroyQuietly = async () => {
    try {
      await (deps.destroyAssets ?? destroyProviderAssets)({
        resourceType: info.resourceType,
        deliveryType: info.deliveryType,
        storageKeys: [input.storageKey],
      });
    } catch {
      // Orphan sweep (Task 4) reconciles assets whose destroy failed.
    }
  };
  if (bytes.length > ATTACHMENT_MAX_BYTES) {
    await destroyQuietly();
    throw new AttachmentError("This file is larger than the 10 MB attachment limit.");
  }
  if (!sniffAttachment(bytes, input.format)) {
    await destroyQuietly();
    throw new AttachmentError("The uploaded contents do not match the file type.");
  }
  // Listing is eventually consistent after upload (gate-observed
  // lag): retry briefly before declaring the asset unverifiable.
  const listAssets = deps.listAssets ?? listProviderAssetsByPrefix;
  let asset: ProviderAssetInfo | undefined;
  for (let attempt = 0; attempt < 3 && !asset; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1000));
    const listed = await listAssets({
      resourceType: info.resourceType,
      deliveryType: info.deliveryType,
      prefix: folder,
    });
    asset = listed.find((a) => a.publicId === input.storageKey);
  }
  if (!asset) {
    throw new AttachmentError("The uploaded file could not be verified. Please upload it again.");
  }
  const createdMs = Date.parse(asset.createdAt);
  if (Number.isFinite(createdMs) && Date.now() - createdMs > 15 * 60_000) {
    await destroyQuietly();
    throw new AttachmentError("This upload has expired. Please upload the file again.");
  }

  const scanner = deps.scanner !== undefined ? deps.scanner : getAttachmentScanner();
  const verdict = scanner
    ? await scanner.scan({ bytes, fileName: input.fileName })
    : { status: "error" as const, detail: "scanner not configured" };
  if (verdict.status === "infected") {
    await destroyQuietly();
    throw new AttachmentError("This file failed the malware scan and was not attached.");
  }

  const subjectTermId = await ensureWritableSubjectTermId(ctx, input.actorId, input.impersonated);
  const fileName = sanitizeFileName(input.fileName, input.format);
  let inserted = false;
  const attachment = await withWritableTerm(
    subjectTermId,
    input.actorId,
    async (tx) => {
      await assertNotFrozenInTx(tx, ctx, subjectTermId);
      // Unconditional re-read under the term lock: concurrent
      // registrations of the same key serialize here, and every
      // loser converges on the winner's row instead of P2002.
      const lockedExisting = await tx.attachment.findUnique({
        where: { storageKey: input.storageKey },
      });
      if (lockedExisting) {
        const sameOwner =
          (input.owner.kind === "lesson" && lockedExisting.lessonId === input.owner.id) ||
          (input.owner.kind === "assessment" && lockedExisting.assessmentId === input.owner.id);
        if (!sameOwner || lockedExisting.uploadedById !== input.actorId) {
          throw new AttachmentError("This file has already been registered.");
        }
        if (lockedExisting.deletePendingAt || lockedExisting.scanStatus === "REJECTED") {
          throw new AttachmentError("This attachment is unavailable.");
        }
        if (lockedExisting.scanStatus !== "PENDING" || verdict.status !== "clean") return lockedExisting;
        return tx.attachment.update({
          where: { id: lockedExisting.id },
          data: { scanStatus: "CLEAN" },
        });
      }
      const count = await tx.attachment.count({ where: ownerWhere(input.owner) });
      if (count >= ATTACHMENT_MAX_PER_OWNER) {
        throw new AttachmentError(`This item already has the maximum of ${ATTACHMENT_MAX_PER_OWNER} attachments.`);
      }
      inserted = true;
      return tx.attachment.create({
        data: {
          ...(input.owner.kind === "lesson"
            ? { lessonId: input.owner.id }
            : { assessmentId: input.owner.id }),
          storageKey: input.storageKey,
          fileName,
          mimeType: info.mimeType,
          sizeBytes: bytes.length,
          scanStatus: verdict.status === "clean" ? "CLEAN" :
            !scanner && unscannedDemoEnabled() ? "UNSCANNED" : "PENDING",
          position: count,
          uploadedById: input.actorId,
        },
      });
    },
    input.impersonated,
  );
  return { attachment, created: inserted };
}

/**
 * Tombstone-first delete: hide the row in the term transaction, then
 * destroy the provider asset, then hard-delete. A failed destroy
 * leaves the tombstone for the sweep (Task 4) — never the reverse.
 */
export async function deleteAttachmentForTeacher(input: {
  actorId: string;
  impersonated: boolean;
  attachmentId: string;
  deps?: AttachmentDeps;
}) {
  const deps = input.deps ?? {};
  const row = await prisma.attachment.findUnique({
    where: { id: input.attachmentId },
    include: {
      lesson: { select: { id: true } },
      assessment: { select: { id: true } },
    },
  });
  if (!row || row.deletePendingAt) throw new AttachmentError("That attachment could not be found.");
  const owner: AttachmentOwner = row.lessonId
    ? { kind: "lesson", id: row.lessonId }
    : { kind: "assessment", id: row.assessmentId! };
  const ctx = await resolveAttachmentOwnerContext(owner);
  if (!ctx) throw new AttachmentError("That item could not be found.");
  const subjectTermId = await ensureWritableSubjectTermId(ctx, input.actorId, input.impersonated);
  await withWritableTerm(
    subjectTermId,
    input.actorId,
    async (tx) => {
      await assertNotFrozenInTx(tx, ctx, subjectTermId);
      const updated = await tx.attachment.updateMany({
        where: { id: row.id, deletePendingAt: null },
        data: { deletePendingAt: new Date() },
      });
      if (updated.count === 0) throw new AttachmentError("That attachment could not be found.");
    },
    input.impersonated,
  );
  const format = formatFromMimeType(row.mimeType);
  let cleanupPending = false;
  if (format) {
    const info = ATTACHMENT_FORMATS[format];
    try {
      await (deps.destroyAssets ?? destroyProviderAssets)({
        resourceType: info.resourceType,
        deliveryType: info.deliveryType,
        storageKeys: [row.storageKey],
      });
    } catch {
      cleanupPending = true;
    }
  }
  if (!cleanupPending) {
    await prisma.attachment.delete({ where: { id: row.id } }).catch(() => undefined);
  }
  return { deleted: true, cleanupPending };
}

/** Retry scan for quarantined rows (used by the Task 4 sweep). */
export async function rescanPendingAttachments(input: {
  scanner?: AttachmentScanner | null;
  deps?: AttachmentDeps;
  limit?: number;
}): Promise<{ scanned: number; cleaned: number; rejected: number; errors: number }> {
  const deps = input.deps ?? {};
  const scanner = input.scanner !== undefined ? input.scanner : getAttachmentScanner();
  const rows = await prisma.attachment.findMany({
    where: { scanStatus: "PENDING", deletePendingAt: null },
    orderBy: { createdAt: "asc" },
    take: input.limit ?? 20,
  });
  let cleaned = 0, rejected = 0, errors = 0;
  for (const row of rows) {
    const format = formatFromMimeType(row.mimeType);
    if (!format) { errors++; continue; }
    try {
      const bytes = await (deps.fetchBytes ?? fetchAttachmentBytes)({ storageKey: row.storageKey, format });
      if (!sniffAttachment(bytes, format)) {
        await prisma.attachment.update({
          where: { id: row.id },
          data: { scanStatus: "REJECTED", deletePendingAt: new Date() },
        });
        rejected++;
        continue;
      }
      const verdict = scanner
        ? await scanner.scan({ bytes, fileName: row.fileName })
        : { status: "error" as const, detail: "scanner not configured" };
      if (verdict.status === "clean") {
        await prisma.attachment.update({ where: { id: row.id }, data: { scanStatus: "CLEAN" } });
        cleaned++;
      } else if (verdict.status === "infected") {
        await prisma.attachment.update({
          where: { id: row.id },
          data: { scanStatus: "REJECTED", deletePendingAt: new Date() },
        });
        rejected++;
      } else {
        errors++;
      }
    } catch {
      errors++;
    }
  }
  return { scanned: rows.length, cleaned, rejected, errors };
}
