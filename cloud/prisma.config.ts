import { defineConfig as composer } from "@prisma/composer/config";
import { nextjsBuild } from "@prisma/composer/nextjs/control";
import { nodeBuild } from "@prisma/composer/node/control";
import { prismaCloud, prismaState } from "@prisma/composer-prisma-cloud/control";
import { defineConfig as ormConfig } from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

export default definePrismaConfig({
  // Stop the Prisma 8 config chain here: without this, config discovery
  // continues up to the repository root and loads the LMS app's Prisma 7
  // prisma.config.ts (defineConfig), which this CLI rejects.
  parent: false,
  orm: ormConfig({
    contract: "./contract/contract.prisma",
    db: { connection: process.env.DATABASE_URL! },
  }),
  composer: composer({
    entry: "./module.mjs",
    extensions: [prismaCloud(), nodeBuild(), nextjsBuild()],
    state: prismaState(),
  }),
});
