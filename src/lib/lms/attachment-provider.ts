import { v2 as cloudinary } from "cloudinary";

/**
 * Cloudinary server layer for teacher file attachments (FIL-*).
 * Gate-verified 2026-12-16 on the Free tier (see the attachments
 * design spec): signed direct uploads, `type=private` raw documents
 * and `type=authenticated` images, expiring `private_download_url`
 * delivery. Raw `public_id`s include their extension (store the
 * returned id verbatim); image ids do not.
 *
 * Credentials come from CLOUDINARY_URL or the split
 * CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET
 * vars. Nothing in this module is client-callable directly: every
 * export is invoked only from gated server actions/routes.
 */

export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MAX_PER_OWNER = 10;
export const ATTACHMENT_DOWNLOAD_TTL_SECONDS = 300;

export type AttachmentFormat =
  | "pdf" | "docx" | "pptx" | "xlsx" | "png" | "jpg" | "jpeg" | "webp";

type ResourceType = "image" | "raw";

export const ATTACHMENT_FORMATS: Record<
  AttachmentFormat,
  { resourceType: ResourceType; deliveryType: "private" | "authenticated"; mimeType: string }
> = {
  pdf: { resourceType: "raw", deliveryType: "private", mimeType: "application/pdf" },
  docx: { resourceType: "raw", deliveryType: "private", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  pptx: { resourceType: "raw", deliveryType: "private", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  xlsx: { resourceType: "raw", deliveryType: "private", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  png: { resourceType: "image", deliveryType: "authenticated", mimeType: "image/png" },
  jpg: { resourceType: "image", deliveryType: "authenticated", mimeType: "image/jpeg" },
  jpeg: { resourceType: "image", deliveryType: "authenticated", mimeType: "image/jpeg" },
  webp: { resourceType: "image", deliveryType: "authenticated", mimeType: "image/webp" },
};

export function formatFromMimeType(mimeType: string): AttachmentFormat | null {
  const entry = (Object.entries(ATTACHMENT_FORMATS) as [AttachmentFormat, { mimeType: string }][]).find(
    ([, info]) => info.mimeType === mimeType,
  );
  return entry ? entry[0] : null;
}

export function attachmentFormatFromName(fileName: string): AttachmentFormat | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return ext in ATTACHMENT_FORMATS ? (ext as AttachmentFormat) : null;
}

let configured = false;
function ensureConfigured() {
  if (configured) return;
  const url = process.env.CLOUDINARY_URL;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (url) {
    cloudinary.config({ secure: true });
  } else if (cloudName && apiKey && apiSecret) {
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
  } else {
    throw new Error("Cloudinary is not configured (set CLOUDINARY_URL or the split vars).");
  }
  configured = true;
}

export function attachmentsEnabled(): boolean {
  return process.env.ATTACHMENTS_ENABLED === "true";
}

/** Signed direct-upload params for one server-generated public_id. */
export function signAttachmentUpload(folder: string, publicId: string, format: AttachmentFormat) {
  ensureConfigured();
  const info = ATTACHMENT_FORMATS[format];
  const timestamp = Math.floor(Date.now() / 1000);
  const params = {
    folder,
    overwrite: "false",
    public_id: publicId,
    timestamp: String(timestamp),
    type: info.deliveryType,
  };
  const signature = cloudinary.utils.api_sign_request(params, (cloudinary.config() as { api_secret?: string }).api_secret ?? "");
  return {
    signature,
    timestamp,
    apiKey: (cloudinary.config() as { api_key?: string }).api_key ?? "",
    cloudName: (cloudinary.config() as { cloud_name?: string }).cloud_name ?? "",
    resourceType: info.resourceType,
    deliveryType: info.deliveryType,
    folder,
    publicId,
  };
}

/** Short-lived expiring download URL for a registered asset. */
export function mintAttachmentDownloadUrl(input: {
  storageKey: string;
  format: AttachmentFormat;
  attachment: boolean;
}): string {
  ensureConfigured();
  const info = ATTACHMENT_FORMATS[input.format];
  return cloudinary.utils.private_download_url(input.storageKey, input.format, {
    resource_type: info.resourceType,
    type: info.deliveryType,
    expires_at: Math.floor(Date.now() / 1000) + ATTACHMENT_DOWNLOAD_TTL_SECONDS,
    attachment: input.attachment,
  });
}

/** Server-side byte fetch of an uploaded asset (registration sniff/scan). */
export async function fetchAttachmentBytes(input: {
  storageKey: string;
  format: AttachmentFormat;
}): Promise<Buffer> {
  const url = mintAttachmentDownloadUrl({ ...input, attachment: false });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Cloudinary fetch failed (${res.status}) for ${input.storageKey}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > ATTACHMENT_MAX_BYTES) throw new Error("Asset exceeds the 10 MB attachment limit.");
  return buf;
}

export type ProviderAssetInfo = {
  publicId: string;
  format: string;
  bytes: number;
  resourceType: ResourceType;
  type: string;
  createdAt: string;
};

/** Prefix listing (gate-proven verification path) for one delivery type. */
export async function listProviderAssetsByPrefix(input: {
  resourceType: ResourceType;
  deliveryType: "private" | "authenticated";
  prefix: string;
}): Promise<ProviderAssetInfo[]> {
  const { resourceType, deliveryType, prefix } = input;
  ensureConfigured();
  const result = await cloudinary.api.resources({
    resource_type: resourceType,
    type: deliveryType,
    prefix,
    max_results: 100,
  });
  return (result.resources ?? []).map((r: { public_id: string; format?: string; bytes?: number; created_at?: string }) => ({
    publicId: r.public_id,
    format: r.format ?? "",
    bytes: r.bytes ?? 0,
    resourceType,
    type: deliveryType,
    createdAt: r.created_at ?? "",
  }));
}

/** Idempotent provider destroy ("not found" counts as success upstream). */
export async function destroyProviderAssets(input: {
  resourceType: ResourceType;
  deliveryType: "private" | "authenticated";
  storageKeys: string[];
}): Promise<void> {
  if (!input.storageKeys.length) return;
  ensureConfigured();
  await cloudinary.api.delete_resources(input.storageKeys, {
    resource_type: input.resourceType,
    type: input.deliveryType,
  });
}
