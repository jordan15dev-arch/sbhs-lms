import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ATTACHMENT_FORMATS,
  attachmentFormatFromName,
  formatFromMimeType,
} from "@/lib/lms/attachment-provider";
import { ClamAvRestScanner, sniffAttachment } from "@/lib/lms/attachment-scan";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.alloc(4),
  Buffer.from("WEBP", "ascii"),
  Buffer.from("VP8 ", "ascii"),
  Buffer.alloc(4),
]);
const PDF = Buffer.from("%PDF-1.4\n%%EOF", "utf8");
const DOCX = Buffer.concat([
  Buffer.from("PK\x03\x04", "binary"),
  Buffer.from("[Content_Types].xml word/document.xml", "utf8"),
]);
const XLSX = Buffer.concat([
  Buffer.from("PK\x03\x04", "binary"),
  Buffer.from("[Content_Types].xml xl/workbook.xml", "utf8"),
]);
const PPTX = Buffer.concat([
  Buffer.from("PK\x03\x04", "binary"),
  Buffer.from("[Content_Types].xml ppt/presentation.xml", "utf8"),
]);

test("sniffAttachment verifies actual contents per format", () => {
  assert.equal(sniffAttachment(PNG, "png"), true);
  assert.equal(sniffAttachment(JPG, "jpg"), true);
  assert.equal(sniffAttachment(JPG, "jpeg"), true);
  assert.equal(sniffAttachment(WEBP, "webp"), true);
  assert.equal(sniffAttachment(PDF, "pdf"), true);
  assert.equal(sniffAttachment(DOCX, "docx"), true);
  assert.equal(sniffAttachment(XLSX, "xlsx"), true);
  assert.equal(sniffAttachment(PPTX, "pptx"), true);
});

test("sniffAttachment rejects mismatched or spoofed contents", () => {
  // Declared format must match the bytes, not the extension.
  assert.equal(sniffAttachment(PNG, "jpg"), false);
  assert.equal(sniffAttachment(PDF, "docx"), false);
  assert.equal(sniffAttachment(DOCX, "xlsx"), false);
  assert.equal(sniffAttachment(WEBP, "png"), false);
  assert.equal(sniffAttachment(Buffer.from("<html><script>1</script></html>"), "pdf"), false);
  assert.equal(sniffAttachment(Buffer.alloc(0), "png"), false);
});

test("format maps cover the phase-1 allowlist with correct delivery types", () => {
  assert.deepEqual(Object.keys(ATTACHMENT_FORMATS).sort(), [
    "docx", "jpeg", "jpg", "pdf", "png", "pptx", "webp", "xlsx",
  ]);
  assert.equal(ATTACHMENT_FORMATS.docx.resourceType, "raw");
  assert.equal(ATTACHMENT_FORMATS.docx.deliveryType, "private");
  assert.equal(ATTACHMENT_FORMATS.png.resourceType, "image");
  assert.equal(ATTACHMENT_FORMATS.png.deliveryType, "authenticated");
  assert.equal(attachmentFormatFromName("Lesson.PDF"), "pdf");
  assert.equal(attachmentFormatFromName("notes.gif"), null);
  assert.equal(attachmentFormatFromName("evil.exe"), null);
  assert.equal(formatFromMimeType("image/jpeg"), "jpg");
  assert.equal(formatFromMimeType("application/pdf"), "pdf");
  assert.equal(formatFromMimeType("text/html"), null);
});

test("ClamAvRestScanner maps clean / infected / error responses", async () => {
  const originalFetch = globalThis.fetch;
  const scanner = new ClamAvRestScanner("http://clamav.test:8080");
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status: "OK" }), { status: 200 })) as typeof fetch;
    assert.equal((await scanner.scan({ bytes: PNG, fileName: "a.png" })).status, "clean");

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status: "FOUND", message: "Eicar-Test-File" }), { status: 200 })) as typeof fetch;
    const infected = await scanner.scan({ bytes: PNG, fileName: "a.png" });
    assert.equal(infected.status, "infected");

    globalThis.fetch = (async () => new Response("oops", { status: 503 })) as typeof fetch;
    assert.equal((await scanner.scan({ bytes: PNG, fileName: "a.png" })).status, "error");

    globalThis.fetch = (async () => { throw new Error("ECONNREFUSED"); }) as typeof fetch;
    assert.equal((await scanner.scan({ bytes: PNG, fileName: "a.png" })).status, "error");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
