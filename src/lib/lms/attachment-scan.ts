import type { AttachmentFormat } from "./attachment-provider";

/**
 * Content verification + malware-scan quarantine for attachments
 * (FIL-02/FIL-03).
 *
 * Two independent layers, neither of which alone implies "clean":
 * 1. Sniffing — magic-byte (and OOXML entry) checks on the actual
 *    fetched bytes. A sniff failure is a hard reject.
 * 2. Scanning — a configured malware scanner verdict is REQUIRED
 *    before an attachment may become CLEAN. Without a scanner, new
 *    files remain PENDING unless the explicit UNSCANNED demo policy
 *    applies. That policy never supplies a scanner verdict.
 */

export type ScanVerdict =
  | { status: "clean" }
  | { status: "infected"; detail: string }
  | { status: "error"; detail: string };

export interface AttachmentScanner {
  scan(input: { bytes: Buffer; fileName: string }): Promise<ScanVerdict>;
}

/** ClamAV REST sidecar client (POST multipart `file` to {base}/scan). */
export class ClamAvRestScanner implements AttachmentScanner {
  constructor(private readonly baseUrl: string) {}

  async scan({ bytes, fileName }: { bytes: Buffer; fileName: string }): Promise<ScanVerdict> {
    try {
      const form = new FormData();
      const copy = new Uint8Array(bytes);
      form.append("file", new Blob([copy.buffer as ArrayBuffer]), fileName);
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/scan`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(60_000),
      });
      const text = await res.text();
      if (!res.ok) return { status: "error", detail: `scanner responded ${res.status}` };
      let statusField = "";
      let message = "";
      try {
        const json = JSON.parse(text) as { status?: string; message?: string };
        statusField = (json.status ?? "").toUpperCase();
        message = json.message ?? "";
      } catch {
        statusField = text.toUpperCase();
      }
      if (statusField.includes("FOUND") || text.toUpperCase().includes("FOUND")) {
        return { status: "infected", detail: message || text.slice(0, 200) || "malware detected" };
      }
      if (statusField.includes("OK")) return { status: "clean" };
      return { status: "error", detail: `unrecognized scanner response: ${text.slice(0, 120)}` };
    } catch (error) {
      return { status: "error", detail: error instanceof Error ? error.message : "scanner request failed" };
    }
  }
}

/** The production scanner, or null when not configured (never clean). */
export function getAttachmentScanner(): AttachmentScanner | null {
  const url = process.env.ATTACHMENTS_CLAMAV_URL?.trim();
  return url ? new ClamAvRestScanner(url) : null;
}

/** Magic-byte + container-entry verification of fetched bytes. */
export function sniffAttachment(bytes: Buffer, format: AttachmentFormat): boolean {
  switch (format) {
    case "png":
      return bytes.length > 7 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    case "jpg":
    case "jpeg":
      return bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
    case "webp":
      return bytes.length > 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    case "pdf":
      return bytes.length > 5 && bytes.toString("ascii", 0, 5) === "%PDF-";
    case "docx":
      return bytes.includes("word/document.xml") && bytes.includes("[Content_Types].xml");
    case "xlsx":
      return bytes.includes("xl/workbook.xml") && bytes.includes("[Content_Types].xml");
    case "pptx":
      return bytes.includes("ppt/presentation.xml") && bytes.includes("[Content_Types].xml");
  }
}
