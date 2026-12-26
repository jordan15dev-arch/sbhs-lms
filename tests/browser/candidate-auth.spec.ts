import { expect, test } from "@playwright/test";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { request } from "node:http";
import { once } from "node:events";
import { PHASE5_DATABASE_URL, PHASE5_EMAILS, assertDisposableDatabaseUrl, loadPhase5Runtime } from "./env-shared";

const host = "sbhs-test-123.vercel.app";
const candidate = `https://${host}`;
const live = "https://school.example";
const port = 3117;

// Connect only to the child server. No DNS lookup or external TLS request.
function send(path: string, origin = candidate, authority = host, body?: object, cookie = "probe=1") {
  return new Promise<{ status: number; cookies: string[]; code?: string; userId?: string }>((resolve, reject) => {
    const req = request({
      hostname: "127.0.0.1", port, path: `/api/auth/${path}`, method: body ? "POST" : "GET",
      headers: { host: authority, origin, cookie, "x-forwarded-proto": "https",
        "content-type": "application/json" }, timeout: 15000,
    }, res => {
      let text = "";
      res.on("data", chunk => { text += chunk; });
      res.on("end", () => {
        let data;
        try { data = JSON.parse(text); } catch { /* status assertion below */ }
        resolve({ status: res.statusCode!, cookies: res.headers["set-cookie"] ?? [],
          code: data?.code, userId: data?.user?.id });
      });
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Local auth server timed out")));
    req.end(body && JSON.stringify(body));
  });
}

async function checkRoute(enabled: boolean) {
  const runtime = loadPhase5Runtime();
  assertDisposableDatabaseUrl(runtime.databaseUrl);
  expect(runtime.databaseUrl === PHASE5_DATABASE_URL).toBe(true);
  const server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start",
    "-H", "127.0.0.1", "-p", String(port)], {
    env: { ...process.env, DATABASE_URL: runtime.databaseUrl, RESEND_API_KEY: "",
      GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", BETTER_AUTH_URL: live,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"), BETTER_AUTH_TRUSTED_ORIGINS: "",
      VERCEL: "1", VERCEL_ENV: "production", VERCEL_URL: host, SBHS_CANDIDATE_AUTH: enabled ? "enabled" : "" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Next startup timeout")), 30000);
      server.once("exit", () => { clearTimeout(timeout); reject(new Error("Next exited")); });
      server.stdout.on("data", chunk => {
        if (/ready in/i.test(String(chunk))) { clearTimeout(timeout); resolve(); }
      });
    });
    const login = { email: PHASE5_EMAILS.teacher, password: runtime.password };
    expect((await send("sign-in/email", live, "school.example", login)).status).toBe(200);
    const signed = await send("sign-in/email", candidate, host, login);
    if (!enabled) {
      expect([signed.status, signed.code]).toEqual([403, "INVALID_ORIGIN"]);
      return;
    }
    expect([signed.status, signed.code]).toEqual([200, undefined]);
    expect(signed.userId).toBe("phase5-teacher");
    expect(signed.cookies.some(c => /; Secure/i.test(c) && /; HttpOnly/i.test(c) &&
      /; SameSite=Lax/i.test(c) && !/; Domain=/i.test(c))).toBe(true);
    const cookie = signed.cookies.map(c => c.split(";")[0]).join("; ");
    expect((await send("get-session", candidate, host, undefined, cookie)).userId).toBe("phase5-teacher");
    expect((await send("sign-out", candidate, host, {}, cookie)).status).toBe(200);
    const afterLogout = await send("get-session", candidate, host, undefined, cookie);
    expect([afterLogout.status, afterLogout.userId]).toEqual([200, undefined]);
    const username = await send("sign-in/username", candidate, host,
      { username: "phase5_teacher", password: login.password });
    expect([username.status, username.userId]).toEqual([200, "phase5-teacher"]);
    for (const [origin, authority] of [[candidate, "school.example"], [live, host],
      ["https://other.vercel.app", host], ["https://other.vercel.app", "other.vercel.app"], ["null", host]]) {
      expect((await send("sign-out", origin, authority, {})).status).toBe(403);
    }
    expect((await send("sign-in/email", candidate, host, { ...login, callbackURL: live })).code)
      .toBe("INVALID_CALLBACK_URL");
    for (const endpoint of ["request-password-reset", "sign-in/magic-link", "sign-in/social",
      "passkey/generate-authenticate-options", "sign-up/email"]) {
      expect((await send(endpoint, candidate, host, {})).status).toBe(403);
    }
  } finally {
    if (server.exitCode === null) {
      const stopped = once(server, "exit");
      server.kill();
      await stopped;
    }
  }
}

test("built Next auth route: candidate opt-in disabled", () => checkRoute(false));
test("built Next auth route: candidate opt-in enabled", () => checkRoute(true));
