// First Administrator only. Subsequent grants use Administration → Users.
// Run: npx tsx scripts/set-role.ts you@example.com admin
import "dotenv/config";

import { prisma } from "@/server/db/prisma";
import { bootstrapFirstAdmin } from "@/lib/lms/admin-domain";

async function main() {
  const [, , email, role] = process.argv;

  if (!email?.trim() || role !== "admin" || process.argv.length !== 4) {
    throw new Error("Usage: npx tsx scripts/set-role.ts <email> admin (first Administrator only)");
  }
  await bootstrapFirstAdmin(prisma, email.trim().toLowerCase());
  console.log("First Administrator granted.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
