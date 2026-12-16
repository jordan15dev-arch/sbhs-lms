import { FileText, Image as ImageIcon } from "lucide-react";

import type { AttachmentView } from "@/lib/lms/attachment-queries";
import { signLinkClass } from "@/components/sign/sign-classes";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Read-only list of attachments authorized for this student. */
export function AttachmentList({ attachments }: { attachments: AttachmentView[] }) {
  if (!attachments.length) return null;
  return (
    <ul className="flex flex-col">
      {attachments.map((a) => (
        <li
          key={a.id}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sign-line)] py-2.5 text-sm first:pt-0 last:border-b-0 last:pb-0"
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
                {a.scanStatus === "UNSCANNED" ? " · Not scanned for malware" : ""}
              </span>
            </span>
          </span>
          {a.downloadUrl ? (
            <a className={signLinkClass} href={a.downloadUrl} target="_blank" rel="noreferrer">
              Download
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
