import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

test("installation and builds only generate the client and compile", () => {
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(scripts.build, "prisma generate && next build");
  assert.equal(scripts.postinstall, "prisma generate");
  for (const hook of ["prebuild", "postbuild", "preinstall", "install", "prepare", "vercel-build"]) {
    assert.equal(scripts[hook], undefined);
  }
});

test("Prisma Cloud requires manual dispatch", () => {
  const workflow = readFileSync(".github/workflows/prisma-deploy.yml", "utf8");
  assert.match(workflow, /^on:\s+workflow_dispatch:\s+concurrency:/m);
  assert.match(workflow, /github.event_name == 'workflow_dispatch'/);
});

for (const [name, extra] of Object.entries({
  preview: { VERCEL_ENV: "preview", ALLOW_PREVIEW_MIGRATIONS: "true" },
  production: { VERCEL_ENV: "production" },
  cloud: { CI: "true" },
  unattended: {},
})) {
  test(`refuse ${name} migration before connecting`, () => {
    const result = spawnSync(process.execPath, ["scripts/migrate-deploy.mjs", "apply"], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        DATABASE_URL: "postgresql://localhost:1/unused", ...extra },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Release refused/);
    assert.match(result.stderr, name === "unattended" ? /explicit scope/ : /local operator only/);
    assert.doesNotMatch(result.stdout + result.stderr, /unused|postgresql:|P1001/);
  });
}

for (const [scope, reason] of [["--production", "unexpected endpoint"], ["--rehearsal", "confirmation required"]]) {
  test(`reject unapproved ${scope} application`, () => {
    const result = spawnSync(process.execPath, ["scripts/migrate-deploy.mjs", "apply", scope], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        RELEASE_DATABASE_URL: `postgres://sbhs_test_runner:unused@127.0.0.1:5432/sbhs_verify_${"0".repeat(32)}` },
    });
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(reason));
    assert.doesNotMatch(result.stderr, /unused/);
  });
}
