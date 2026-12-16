import { prisma } from "@/server/db/prisma";
import {
  ATTACHMENT_FORMATS,
  mintAttachmentDownloadUrl,
} from "./attachment-provider";
import { formatFromMimeType, type AttachmentOwner } from "./attachment-write";

/**
 * Attachment read models for teacher (manager) and student surfaces.
 * Manager lists include quarantined (PENDING) rows with their status;
 * student lists only ever expose CLEAN rows. Download URLs are minted
 * per request (300 s, FIL-04) and never stored; minting degrades to
 * null when Cloudinary is unconfigured so page loads never break.
 */

export type AttachmentView = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: "PENDING" | "CLEAN" | "REJECTED";
  createdAt: Date;
  downloadUrl: string | null;
};

type AttachmentRow = {
  id: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: "PENDING" | "CLEAN" | "REJECTED";
  createdAt: Date;
};

function toView(row: AttachmentRow): AttachmentView {
  let downloadUrl: string | null = null;
  if (row.scanStatus === "CLEAN") {
    const format = formatFromMimeType(row.mimeType);
    if (format) {
      try {
        downloadUrl = mintAttachmentDownloadUrl({
          storageKey: row.storageKey,
          format,
          attachment: ATTACHMENT_FORMATS[format].resourceType === "raw",
        });
      } catch {
        downloadUrl = null;
      }
    }
  }
  return {
    id: row.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    scanStatus: row.scanStatus,
    createdAt: row.createdAt,
    downloadUrl,
  };
}

function ownerWhere(owner: AttachmentOwner) {
  return owner.kind === "lesson" ? { lessonId: owner.id } : { assessmentId: owner.id };
}

export async function listManagerAttachments(owner: AttachmentOwner): Promise<AttachmentView[]> {
  const rows = await prisma.attachment.findMany({
    where: { ...ownerWhere(owner), deletePendingAt: null },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: {
      id: true, storageKey: true, fileName: true, mimeType: true,
      sizeBytes: true, scanStatus: true, createdAt: true,
    },
  });
  return rows.map(toView);
}

export async function listStudentAttachments(owner: AttachmentOwner): Promise<AttachmentView[]> {
  const rows = await prisma.attachment.findMany({
    where: { ...ownerWhere(owner), scanStatus: "CLEAN", deletePendingAt: null },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: {
      id: true, storageKey: true, fileName: true, mimeType: true,
      sizeBytes: true, scanStatus: true, createdAt: true,
    },
  });
  return rows.map(toView);
}
