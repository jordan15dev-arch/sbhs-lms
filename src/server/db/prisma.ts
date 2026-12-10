import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

// Page-data collection during `next build` imports this module but does not
// query the database (the Prisma Cloud workflow builds the same way with a
// placeholder URL). Outside the build phase a missing DATABASE_URL still
// fails fast below.
const databaseUrl =
  process.env.DATABASE_URL ??
  (process.env.NEXT_PHASE === "phase-production-build" ? "postgresql://localhost/build" : undefined);

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

const adapter = new PrismaPg({
  connectionString: databaseUrl,
});

export const prisma = new PrismaClient({ adapter });