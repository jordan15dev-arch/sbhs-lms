import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { candidateOrigin, isCandidateRequest } from "@/server/auth/candidate";

const host = "sbhs-test-123.vercel.app";
const candidate = `https://${host}`;
const live = "https://school.example";
const env = {
  VERCEL: "1", VERCEL_ENV: "production", VERCEL_URL: host,
  SBHS_CANDIDATE_AUTH: "enabled", BETTER_AUTH_URL: live,
};

test("candidate requires deployment opt-in and a single generated hostname", () => {
  assert.equal(candidateOrigin(env), candidate);
  for (const override of [
    { SBHS_CANDIDATE_AUTH: undefined }, { VERCEL: undefined }, { VERCEL_ENV: "preview" },
    { VERCEL_BRANCH_URL: host }, { VERCEL_PROJECT_PRODUCTION_URL: host },
    { BETTER_AUTH_TRUSTED_ORIGINS: live },
    { BETTER_AUTH_URL: undefined }, { BETTER_AUTH_URL: candidate }, { BETTER_AUTH_URL: "invalid" },
    ...["", "*.vercel.app", host + ".example", host + ":443", host + "/path", "x@" + host,
      candidate, "school.example"].map(VERCEL_URL => ({ VERCEL_URL })),
  ]) assert.equal(candidateOrigin({ ...env, ...override }), undefined);
});

test("only matching URL and Host select the candidate, regardless of forwarding headers", () => {
  for (const [url, header, expected] of [
    [candidate, host, true], [live, host, false], [candidate, "other.vercel.app", false],
    [live, "school.example", false], [`http://${host}`, host, false],
    ["https://127.0.0.1:3117", host, true], ["http://localhost:3117", host, false],
    ["https://localhost:3117", "other.vercel.app", false],
  ] as const) {
    const request = new Request(url, { headers: { host: header, "x-forwarded-host": host, origin: candidate } });
    assert.equal(isCandidateRequest(request, candidate), expected);
  }
});

test("Better Auth keeps CSRF, callback URLs and secure cookies isolated on both origins", async () => {
  for (const baseURL of [live, candidate]) {
    const other = baseURL === live ? candidate : live;
    const auth = betterAuth({
      baseURL, secret: randomBytes(32).toString("hex"),
      database: memoryAdapter({ user: [], account: [], session: [], verification: [] }),
      emailAndPassword: { enabled: true }, logger: { disabled: true },
    });
    const ctx = await auth.$context;
    assert.equal(ctx.baseURL, `${baseURL}/api/auth`);
    assert.equal(ctx.isTrustedOrigin(other), false);
    assert.equal(ctx.isTrustedOrigin(baseURL), true);
    assert.ok(!ctx.skipCSRFCheck && !ctx.skipOriginCheck);
    const post = (origin: string, callbackURL: string) => auth.handler(new Request(
      `${baseURL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { origin, cookie: "test=1", "content-type": "application/json" },
        body: JSON.stringify({ name: "Example", email: "test@example.test",
          password: randomBytes(16).toString("hex"), callbackURL }),
      },
    ));
    assert.equal((await post(other, "/")).status, 403);
    assert.equal((await post(baseURL, other)).status, 403);
    const result = await post(baseURL, `${baseURL}/`);
    assert.equal(result.status, 200);
    const cookie = result.headers.get("set-cookie") ?? "";
    for (const flag of [/; Secure/i, /; HttpOnly/i, /; SameSite=Lax/i]) assert.ok(flag.test(cookie));
    assert.ok(!/; Domain=/i.test(cookie));
  }
});
