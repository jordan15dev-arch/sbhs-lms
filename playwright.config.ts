import { defineConfig, devices } from "@playwright/test";

import { PHASE5_AUTH_STATE_FILE } from "./tests/browser/env-shared";

/**
 * Phase 5 browser verification. The disposable environment (cluster, seed,
 * build, server) is created by globalSetup and removed by globalTeardown;
 * see tests/browser/env-setup.ts. Tests are serial (workers: 1) because they
 * exercise shared synthetic state. Not part of the default `npm test` suite.
 */
export default defineConfig({
  testDir: "./tests/browser",
  timeout: 120_000,
  globalTimeout: 1_800_000,
  workers: 1,
  fullyParallel: false,
  globalSetup: "./tests/browser/env-setup.ts",
  globalTeardown: "./tests/browser/env-teardown.ts",
  use: {
    baseURL: process.env.PHASE5_BASE_URL ?? "http://localhost:3105",
    // Synthetic admin session seeded by globalSetup (temp file, deleted at
    // teardown). auth-smoke overrides this to prove the real UI login.
    storageState: PHASE5_AUTH_STATE_FILE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Downloaded Chrome-for-Testing binaries fail to spawn on this host
  // (`browserType.launch: spawn UNKNOWN`, verified 2026-12-14); the
  // installed Microsoft Edge channel launches reliably and is Chromium,
  // so it stands in per the approved fallback.
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, channel: "msedge" },
    },
    {
      name: "mobile",
      testMatch: /a11y-visual\.spec\.ts/,
      use: { ...devices["Pixel 7"], channel: "msedge" },
    },
  ],
  reporter: [["list"]],
  outputDir: "test-results",
});
