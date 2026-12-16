/**
 * Attachment reconciliation sweep (FIL-05). Run with DATABASE_URL and
 * Cloudinary credentials in env:
 *
 *   npx tsx scripts/attachments-sweep.ts            # report only
 *   npx tsx scripts/attachments-sweep.ts --destroy  # also destroy orphans
 *
 * Steps (all idempotent):
 * 1. Rescan PENDING rows (quarantine retry) via attachment-write.
 * 2. Retry tombstoned deletes: provider destroy, then hard-delete.
 * 3. Orphan report: provider assets under `sbhs/` with no DB row.
 *    Destroyed only with --destroy; otherwise printed for review.
 */
import { prisma } from "../src/server/db/prisma";
import {
  destroyProviderAssets,
  listProviderAssetsByPrefix,
  ATTACHMENT_FORMATS,
} from "../src/lib/lms/attachment-provider";
import { rescanPendingAttachments, formatFromMimeType } from "../src/lib/lms/attachment-write";

async function main() {
  const destroyFlag = process.argv.includes("--destroy");

  const rescan = await rescanPendingAttachments({ limit: 50 });
  console.log(
    `[attachments-sweep] rescan scanned=${rescan.scanned} cleaned=${rescan.cleaned} rejected=${rescan.rejected} errors=${rescan.errors}`,
  );

  const tombstones = await prisma.attachment.findMany({
    where: { deletePendingAt: { not: null } },
    select: { id: true, storageKey: true, mimeType: true },
  });
  let retried = 0;
  for (const row of tombstones) {
    const format = formatFromMimeType(row.mimeType);
    if (format) {
      const info = ATTACHMENT_FORMATS[format];
      try {
        await destroyProviderAssets({
          resourceType: info.resourceType,
          deliveryType: info.deliveryType,
          storageKeys: [row.storageKey],
        });
      } catch {
        console.log(`[attachments-sweep] destroy still failing for ${row.id}; keeping tombstone`);
        continue;
      }
    }
    await prisma.attachment.delete({ where: { id: row.id } });
    retried++;
  }
  console.log(`[attachments-sweep] tombstones resolved=${retried}/${tombstones.length}`);

  const known = new Set(
    (await prisma.attachment.findMany({ select: { storageKey: true } })).map((r) => r.storageKey),
  );
  const orphans: { resourceType: "image" | "raw"; deliveryType: "private" | "authenticated"; publicId: string }[] = [];
  for (const [resourceType, deliveryType] of [
    ["image", "authenticated"],
    ["raw", "private"],
  ] as const) {
    const assets = await listProviderAssetsByPrefix({ resourceType, deliveryType, prefix: "sbhs/" });
    for (const asset of assets) {
      if (!known.has(asset.publicId)) orphans.push({ resourceType, deliveryType, publicId: asset.publicId });
    }
  }
  console.log(`[attachments-sweep] orphans=${orphans.length}`);
  for (const orphan of orphans) {
    console.log(`  orphan ${orphan.resourceType}/${orphan.deliveryType} ${orphan.publicId}`);
  }
  if (destroyFlag && orphans.length) {
    for (const rt of ["image", "raw"] as const) {
      const keys = orphans.filter((o) => o.resourceType === rt).map((o) => o.publicId);
      if (keys.length) {
        await destroyProviderAssets({
          resourceType: rt,
          deliveryType: rt === "image" ? "authenticated" : "private",
          storageKeys: keys,
        });
      }
    }
    console.log("[attachments-sweep] orphans destroyed (--destroy)");
  } else if (orphans.length) {
    console.log("[attachments-sweep] dry run — rerun with --destroy to remove orphans");
  }
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error("[attachments-sweep] failed:", error);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
