import assert from "node:assert/strict";
import { test } from "node:test";

import "dotenv/config";

import { betterAuth, type BetterAuthOptions } from "better-auth";
import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";

import { auth, emailAndPassword } from "@/server/auth/auth";

/** Base URL of the in-memory instance under test. */
const BASE_URL = "http://localhost:3000";

/** Resend's send endpoint — the only outbound call the flow makes. */
const RESEND_EMAILS_URL = "https://api.resend.com/emails";

type SentEmail = {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
};

type MailMock = {
  /** Payloads of every email the SDK was asked to send successfully. */
  sends: SentEmail[];
  /** Payloads of every send attempt, including the failing ones. */
  attempts: SentEmail[];
  /** When true the next send is rejected by the (stubbed) provider. */
  failNextSend: boolean;
  restore: () => void;
};

type LogCapture = {
  lines: string[];
  restore: () => void;
};

/**
 * Replace `fetch` with a stub that answers Resend and records what it was
 * asked to send, so the flow can be asserted without a mail provider.
 */
function installMailMock(): MailMock {
  const original = globalThis.fetch;
  const mock: MailMock = {
    sends: [],
    attempts: [],
    failNextSend: false,
    restore: () => {
      globalThis.fetch = original;
    },
  };

  globalThis.fetch = (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    if (!url.startsWith(RESEND_EMAILS_URL)) {
      return original(input, init);
    }

    const payload = JSON.parse(String(init?.body)) as SentEmail;
    mock.attempts.push(payload);

    if (mock.failNextSend) {
      mock.failNextSend = false;
      // Worst case for leaking: a provider that echoes the whole request
      // body — reset URL and token included — back in its error message.
      return new Response(
        JSON.stringify({
          name: "validation_error",
          message: `provider rejected the request: ${String(init?.body)}`,
        }),
        {
          status: 400,
          headers: { "content-type": "application/json" },
        },
      );
    }

    mock.sends.push(payload);
    return new Response(JSON.stringify({ id: "email_test" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof globalThis.fetch;

  return mock;
}

/** Record everything written to the console for leak assertions. */
function captureLogs(): LogCapture {
  const methods = ["log", "info", "warn", "error"] as const;
  const originals = methods.map((method) => console[method]);
  const lines: string[] = [];

  const stringify = (value: unknown): string => {
    if (typeof value === "string") return value;
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return String(value);
    }
  };

  methods.forEach((method, index) => {
    console[method] = (...args: unknown[]) => {
      lines.push(args.map(stringify).join(" "));
      originals[index](...args);
    };
  });

  return {
    lines,
    restore: () => {
      methods.forEach((method, index) => {
        console[method] = originals[index];
      });
    },
  };
}

/** Poll `read` until it yields a value, or fail after 10 seconds. */
async function waitFor<T>(read: () => T | undefined, what: string): Promise<T> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const value = read();
    if (value !== undefined) return value;
    if (Date.now() >= deadline) {
      throw new Error(`Timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/** Build a Better Auth instance backed by an in-memory database. */
function createTestAuth() {
  // The memory adapter creates tables on insert but expects them to exist for
  // reads, so seed the core models up front.
  const db: MemoryDB = {
    user: [],
    session: [],
    account: [],
    verification: [],
  };
  const instance = betterAuth({
    baseURL: BASE_URL,
    database: memoryAdapter(db),
    emailAndPassword,
  });
  return { db, instance };
}

/** Pull the one-time token Better Auth stored for the pending reset. */
function findResetToken(db: MemoryDB): string {
  const match = /reset-password:([A-Za-z0-9_-]+)/.exec(JSON.stringify(db));
  assert.ok(match, "expected a stored reset token");
  return match[1];
}

/** Fail if any captured log line still carries a secret. */
function assertNoSecretsLogged(lines: string[], secrets: Array<string | undefined>) {
  for (const secret of secrets) {
    if (!secret) continue;
    for (const line of lines) {
      assert.ok(
        !line.includes(secret),
        `a log line leaked a secret (${line.slice(0, 120)}…)`,
      );
    }
  }
}

test("password reset is wired into the Better Auth server config", () => {
  const options = (auth as unknown as { options: BetterAuthOptions }).options;

  assert.equal(typeof options.emailAndPassword?.sendResetPassword, "function");
  assert.equal(options.emailAndPassword?.enabled, true);
});

test("complete password-reset flow: email sent, link honoured, password changed", async () => {
  const mail = installMailMock();
  const logs = captureLogs();

  try {
    const { db, instance } = createTestAuth();
    const email = "student@example.com";
    const oldPassword = "OldPassw0rd!23";
    const newPassword = "N3wPassw0rd!45";

    await instance.api.signUpEmail({
      body: { email, password: oldPassword, name: "Test Student" },
    });
    await assert.rejects(instance.api.signInEmail({ body: { email, password: oldPassword } }),
      /email not verified/i);
    db.user[0].emailVerified = true;

    await instance.api.requestPasswordReset({
      body: { email, redirectTo: `${BASE_URL}/auth/reset-password` },
    });

    // The mail goes out in the background, so poll for it.
    const sent = await waitFor(() => mail.sends[0], "the reset email");

    assert.equal(sent.from, process.env.EMAIL_FROM);
    assert.equal(sent.to, email);
    assert.equal(sent.subject, "Reset your SBSH LMS password");
    assert.ok(sent.html.includes("Reset your password"));
    assert.ok(sent.html.includes(email));

    // Better Auth builds the URL; the email must carry it verbatim.
    const url = sent.text
      .split("Reset your password: ")[1]
      ?.split("\n")[0];
    assert.ok(url, "plain-text part must contain the reset URL");
    assert.ok(
      url.startsWith(`${BASE_URL}/api/auth/reset-password/`),
      `unexpected reset URL: ${url}`,
    );
    assert.ok(sent.html.includes(url), "HTML part must link to the same URL");

    // Following the emailed link redirects to the reset view with the token.
    const callback = await instance.fetch(new Request(url));
    assert.ok(
      [301, 302, 303, 307, 308].includes(callback.status),
      `unexpected callback status ${callback.status}`,
    );
    const location = callback.headers.get("location");
    assert.ok(location, "callback must redirect");

    const token = new URL(location, BASE_URL).searchParams.get("token");
    assert.ok(token, "redirect must carry the token");

    // The token from the email changes the password…
    await instance.api.resetPassword({ body: { token, newPassword } });

    const session = await instance.api.signInEmail({
      body: { email, password: newPassword },
    });
    assert.ok(session.token, "new password must sign in");

    // …and the old password stops working.
    await assert.rejects(() =>
      instance.api.signInEmail({ body: { email, password: oldPassword } }),
    );

    assertNoSecretsLogged(logs.lines, [
      url,
      token,
      process.env.RESEND_API_KEY,
    ]);
  } finally {
    mail.restore();
    logs.restore();
  }
});

test("a provider failure is logged without the reset token or API key", async () => {
  const mail = installMailMock();
  const logs = captureLogs();

  try {
    const { db, instance } = createTestAuth();
    const email = "leaky@example.com";

    await instance.api.signUpEmail({
      body: { email, password: "Passw0rd!234", name: "Leak Test" },
    });

    mail.failNextSend = true;
    await instance.api.requestPasswordReset({ body: { email } });

    const failure = await waitFor(
      () => logs.lines.find((line) => line.includes("Password reset email failed")),
      "the failure log line",
    );
    const attempted = await waitFor(
      () => mail.attempts[0],
      "the attempted send",
    );

    const url = attempted.text.split("Reset your password: ")[1]?.split("\n")[0];
    assert.ok(url, "plain-text part must contain the reset URL");
    const token = findResetToken(db);

    // The provider echoed the payload back; the log line must not carry it.
    assert.ok(failure.includes("[redacted]"), failure);
    assertNoSecretsLogged(logs.lines, [
      url,
      token,
      process.env.RESEND_API_KEY,
    ]);
  } finally {
    mail.restore();
    logs.restore();
  }
});

test("a missing RESEND_API_KEY is reported instead of breaking the flow", async () => {
  const mail = installMailMock();
  const logs = captureLogs();
  const savedKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;

  try {
    const { instance } = createTestAuth();
    const email = "nokey@example.com";

    await instance.api.signUpEmail({
      body: { email, password: "Passw0rd!234", name: "No Key" },
    });

    // The endpoint still answers — the user simply gets no email.
    await instance.api.requestPasswordReset({ body: { email } });

    const report = await waitFor(
      () => logs.lines.find((line) => line.includes("RESEND_API_KEY")),
      "the configuration report",
    );

    assert.equal(mail.sends.length, 0);
    assert.ok(report.includes("not sent"), report);
  } finally {
    if (savedKey !== undefined) process.env.RESEND_API_KEY = savedKey;
    mail.restore();
    logs.restore();
  }
});
