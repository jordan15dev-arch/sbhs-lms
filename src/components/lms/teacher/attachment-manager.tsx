"use client";

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Image as ImageIcon, Loader2, Trash2, Upload } from "lucide-react";

import {
  deleteAttachmentAction,
  registerAttachmentAction,
} from "@/lib/lms/attachment-actions";
import { OK } from "@/lib/lms/action-result";
import type { AttachmentView } from "@/lib/lms/attachment-queries";
import { signLinkClass } from "@/components/sign/sign-classes";
import { Button } from "@/components/ui/button";

const ACCEPTED = ".pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg,.webp";
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 10;

type UploadState = {
  name: string;
  progress: number;
  phase: "uploading" | "registering" | "error";
  error?: string;
};

function formatOf(fileName: string): string {
  return (fileName.split(".").pop() ?? "").toLowerCase();
}

function DeleteAttachmentForm({ attachmentId, fileName }: { attachmentId: string; fileName: string }) {
  const [state, dispatch, pending] = useActionState(deleteAttachmentAction, OK);
  return (
    <span className="flex items-center gap-2">
      <form action={dispatch}>
        <input type="hidden" name="attachmentId" value={attachmentId} />
        <Button
          type="submit"
          variant="ghost"
          size="sm"
          disabled={pending}
          className="min-h-11 text-[var(--sign-fg)] hover:bg-[var(--sign-ground)]"
          aria-label={`Remove ${fileName}`}
        >
          <Trash2 size={16} aria-hidden /> Remove
        </Button>
      </form>
      {state.ok === false ? (
        <span role="alert" className="text-xs font-bold text-destructive">
          {state.error}
        </span>
      ) : null}
    </span>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Teacher attachment manager (FIL-01…06): signed direct uploads with
 * per-file progress, server-verified registration, quarantine status,
 * and tombstone deletes. Read-only viewers (oversight/finalized) get
 * the list with downloads only — server gates remain authoritative.
 */
export function AttachmentManager({
  ownerKind,
  ownerId,
  attachments,
  canMutate,
}: {
  ownerKind: "lesson" | "assessment";
  ownerId: string;
  attachments: AttachmentView[];
  canMutate: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<UploadState[]>([]);

  async function uploadOne(file: File): Promise<void> {
    const format = formatOf(file.name);
    const setPhase = (patch: Partial<UploadState>) =>
      setUploads((prev) => prev.map((u) => (u.name === file.name ? { ...u, ...patch } : u)));
    if (file.size > MAX_BYTES) {
      setPhase({ phase: "error", error: "Larger than the 10 MB limit." });
      return;
    }
    try {
      const signRes = await fetch("/api/attachments/sign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ownerKind, ownerId, format }),
      });
      const signed = (await signRes.json().catch(() => ({}))) as {
        error?: string;
        signature?: string;
        timestamp?: number;
        apiKey?: string;
        cloudName?: string;
        resourceType?: string;
        folder?: string;
        publicId?: string;
        deliveryType?: string;
      };
      if (!signRes.ok || !signed.signature) {
        setPhase({ phase: "error", error: signed.error ?? "Could not prepare the upload." });
        return;
      }
      const uploadUrl = `https://api.cloudinary.com/v1_1/${signed.cloudName}/${signed.resourceType}/upload`;
      const storageKey = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const form = new FormData();
        form.append("file", file);
        form.append("folder", signed.folder ?? "");
        form.append("public_id", signed.publicId ?? "");
        form.append("timestamp", String(signed.timestamp ?? ""));
        form.append("type", signed.deliveryType ?? "");
        form.append("overwrite", "false");
        form.append("api_key", signed.apiKey ?? "");
        form.append("signature", signed.signature ?? "");
        xhr.open("POST", uploadUrl);
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            setPhase({ progress: Math.round((event.loaded / event.total) * 100) });
          }
        };
        xhr.onload = () => {
          try {
            const body = JSON.parse(xhr.responseText) as { public_id?: string; error?: { message?: string } };
            if (xhr.status === 200 && body.public_id) resolve(body.public_id);
            else reject(new Error(body.error?.message ?? "Upload failed."));
          } catch {
            reject(new Error("Upload failed."));
          }
        };
        xhr.onerror = () => reject(new Error("Upload failed. Check your connection and retry."));
        xhr.send(form);
      });
      setPhase({ phase: "registering", progress: 100 });
      const fd = new FormData();
      fd.append("ownerKind", ownerKind);
      fd.append("ownerId", ownerId);
      fd.append("storageKey", storageKey);
      fd.append("format", format);
      fd.append("fileName", file.name);
      const result = await registerAttachmentAction(OK, fd);
      if (result.ok) {
        // Registration persisted the row; drop the in-progress entry
        // (router.refresh in onFilesSelected re-reads the list).
        setUploads((prev) => prev.filter((u) => u.name !== file.name));
      } else {
        setPhase({ phase: "error", error: result.error });
      }
    } catch (error) {
      setPhase({
        phase: "error",
        error: error instanceof Error ? error.message : "Upload failed.",
      });
    }
  }

  async function onFilesSelected(files: FileList | null) {
    if (!files?.length) return;
    const picked = Array.from(files);
    // Cap pre-check counts server rows + genuinely in-flight uploads;
    // stale error entries from earlier attempts must not block retries.
    const inFlight = uploads.filter((u) => u.phase !== "error").length;
    if (attachments.length + inFlight + picked.length > MAX_FILES) {
      setUploads((prev) => [
        ...prev,
        {
          name: `${picked.length} file${picked.length === 1 ? "" : "s"}`,
          progress: 0,
          phase: "error",
          error: `This item can have at most ${MAX_FILES} attachments.`,
        },
      ]);
      return;
    }
    setUploads((prev) => [
      ...prev,
      ...picked.map((f) => ({ name: f.name, progress: 0, phase: "uploading" as const })),
    ]);
    for (const file of picked) {
      await uploadOne(file);
    }
    if (inputRef.current) inputRef.current.value = "";
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {attachments.length === 0 && uploads.length === 0 ? (
        <p className="text-sm text-[var(--sign-muted)]">
          No attachments yet.{canMutate ? " Upload learning materials or reference files for students." : ""}
        </p>
      ) : (
        <ul className="flex flex-col">
          {attachments.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sign-line)] py-3 text-sm first:pt-0 last:border-b-0 last:pb-0"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {a.mimeType.startsWith("image/") ? (
                  <ImageIcon size={18} aria-hidden className="shrink-0 text-[var(--sign-muted)]" />
                ) : (
                  <FileText size={18} aria-hidden className="shrink-0 text-[var(--sign-muted)]" />
                )}
                <span className="min-w-0">
                  <span className="block truncate font-bold">{a.fileName}</span>
                  <span className="block text-xs tabular-nums text-[var(--sign-muted)]">
                    {formatBytes(a.sizeBytes)}
                    {a.scanStatus === "PENDING" ? " · Awaiting scan" : ""}
                    {a.scanStatus === "UNSCANNED" ? " · Not scanned for malware" : ""}
                    {a.scanStatus === "REJECTED" ? " · Rejected by scan" : ""}
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {a.downloadUrl ? (
                  <a
                    className={signLinkClass}
                    href={a.downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Download
                  </a>
                ) : null}
                {canMutate ? (
                  <DeleteAttachmentForm attachmentId={a.id} fileName={a.fileName} />
                ) : null}
              </span>
            </li>
          ))}
          {uploads.map((u) => (
            <li
              key={u.name}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sign-line)] py-3 text-sm last:border-b-0"
              aria-live="polite"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Loader2 size={18} aria-hidden className="shrink-0 animate-spin" />
                <span className="min-w-0">
                  <span className="block truncate font-bold">{u.name}</span>
                  <span className="block text-xs text-[var(--sign-muted)]">
                    {u.phase === "error"
                      ? (u.error ?? "Upload failed.")
                      : u.phase === "registering"
                        ? "Verifying and scanning…"
                        : `Uploading… ${u.progress}%`}
                  </span>
                </span>
              </span>
              <span
                className="h-1.5 w-32 bg-[var(--sign-ground)]"
                role="progressbar"
                aria-label={`Upload progress for ${u.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={u.phase === "error" ? 0 : u.progress}
              >
                <span
                  className="block h-full bg-[var(--sign-fg)]"
                  style={{ width: `${u.phase === "error" ? 0 : u.progress}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}

      {canMutate ? (
        <div>
          <input
            ref={inputRef}
            type="file"
            className="sr-only"
            accept={ACCEPTED}
            multiple
            aria-label="Choose files to upload"
            onChange={(e) => void onFilesSelected(e.currentTarget.files)}
          />
          <Button
            type="button"
            className="min-h-11 bg-[var(--sign-panel)] px-4 text-sm font-bold text-[var(--sign-paper)] hover:bg-[var(--sign-panel)]/85"
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={16} aria-hidden /> Upload files
          </Button>
          <p className="mt-2 text-xs text-[var(--sign-muted)]">
            PDF, DOCX, PPTX, XLSX, PNG, JPEG, or WebP · up to 10 MB each · files are
            scanned before students can download them.
          </p>
        </div>
      ) : null}
    </div>
  );
}
