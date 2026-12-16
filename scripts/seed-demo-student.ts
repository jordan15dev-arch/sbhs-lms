// Create (or reset) the local demo STUDENT account for sign-in previews.
//
// DISPOSABLE DATABASES ONLY. This script refuses to run unless DATABASE_URL
// points at a loopback host or a database whose name marks it as
// dev/demo/test/local — it must never be pointed at the production or
// preserved-fallback databases listed in docs/deployment/database-inventory.md.
//
// Usage (against a migrated disposable database):
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres \
//     npx tsx scripts/seed-demo-student.ts
//   # then enrol + fake progress with the existing curriculum seed:
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres \
//     npx tsx prisma/seed.ts demo.student@sbhs.test
//   # then re-run this script: it approves the demo enrolments the
//   # curriculum seed creates as PENDING (the dashboard only counts
//   # APPROVED enrolments).
//
// Idempotent: re-running resets the demo password to the constant below.
import "dotenv/config";

import { hashPassword } from "better-auth/crypto";

import { prisma } from "@/server/db/prisma";

const DEMO_USER_ID = "demo-student";
const DEMO_EMAIL = "demo.student@sbhs.test";
const DEMO_PASSWORD = "DemoStudent123!";

function assertDisposableDatabase(): void {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    console.error("DATABASE_URL is not set — refusing to guess a database.");
    process.exit(1);
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    console.error("DATABASE_URL is not a valid URL — refusing to continue.");
    process.exit(1);
  }
  const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  const isDisposableName = /(dev|demo|test|local)/i.test(url.pathname);
  if (!isLoopback && !isDisposableName) {
    console.error(
      `Refusing to seed a known-password demo account into "${url.hostname}${url.pathname}". ` +
        "Point DATABASE_URL at a disposable dev/demo/test database only " +
        "(see docs/deployment/database-inventory.md).",
    );
    process.exit(1);
  }
}

async function main() {
  assertDisposableDatabase();

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    create: {
      id: DEMO_USER_ID,
      name: "Demo Student",
      email: DEMO_EMAIL,
      emailVerified: true,
      username: "demo.student",
      role: "student",
    },
    update: {
      name: "Demo Student",
      emailVerified: true,
      role: "student",
    },
  });

  const credential = await prisma.account.findFirst({
    where: { userId: user.id, providerId: "credential" },
  });
  if (credential) {
    await prisma.account.update({
      where: { id: credential.id },
      data: { password: passwordHash },
    });
  } else {
    await prisma.account.create({
      data: {
        id: "demo-student-acct",
        accountId: user.id,
        providerId: "credential",
        userId: user.id,
        password: passwordHash,
      },
    });
  }

  const approved = await prisma.enrollment.updateMany({
    where: { studentId: user.id },
    data: { reviewStatus: "APPROVED" },
  });
  console.log(`approved enrolments: ${approved.count}`);

  console.log(`demo student: ${DEMO_EMAIL} (id ${user.id})`);
  console.log(`password:     ${DEMO_PASSWORD}`);
  console.log("next:         npx tsx prisma/seed.ts demo.student@sbhs.test  (enrolments + fake progress)");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
