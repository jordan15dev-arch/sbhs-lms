import { apiKey } from "@better-auth/api-key";
import { passkey } from "@better-auth/passkey";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import {
  admin,
  magicLink,
  multiSession,
  organization,
  username,
} from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { createElement } from "react";
import { render } from "react-email";
import { Resend } from "resend";
import { ResetPasswordEmail } from "@/components/auth/email/reset-password";
import { prisma } from "@/server/db/prisma";
import { adminAuditPlugin, sbhsDatabaseHooks } from "./admin-audit-plugin";

/** App name shown in the outgoing auth emails. */
const EMAIL_APP_NAME = "SBHS LMS";

/** Password-reset link lifetime in seconds (Better Auth's default: 1 hour). */
const RESET_PASSWORD_TOKEN_EXPIRES_IN = 60 * 60;

/**
 * Rewrite any occurrence of `secrets` inside `message` before it is logged.
 *
 * The reset URL and the one-time token it carries, plus the Resend API key,
 * must never reach a log line — this is the single choke point that guarantees
 * that, whatever the underlying error happens to contain.
 */
function redactLogMessage(
  message: string,
  secrets: Array<string | undefined>,
): string {
  let redacted = message;
  for (const secret of secrets) {
    if (secret) {
      redacted = redacted.split(secret).join("[redacted]");
    }
  }
  return redacted;
}

/** Plain-text alternative for the password-reset email. */
function passwordResetText(email: string, url: string): string {
  const minutes = RESET_PASSWORD_TOKEN_EXPIRES_IN / 60;
  return [
    `We received a request to reset the password for your ${EMAIL_APP_NAME} account ${email}.`,
    "",
    `Reset your password: ${url}`,
    "",
    `This link expires in ${minutes} minutes.`,
    "",
    "If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.",
  ].join("\n");
}

/**
 * Deliver the password-reset email through Resend.
 *
 * Never rejects: Better Auth runs this outside the request path and logs a
 * rejection as-is, and the message handed to us embeds the one-time reset
 * token. A missing configuration, a template render failure and a transport
 * failure all collapse into one log line with the API key, the reset URL and
 * the token redacted.
 *
 * @param data - Better Auth's `user`, the generated `url` and its `token`
 * @returns Resolves once the outcome has been logged; never rejects
 */
async function sendPasswordResetEmail({
  user,
  url,
  token,
}: {
  user: { email: string };
  url: string;
  token: string;
}): Promise<void> {
  try {
    // Read per send rather than at module load so a missing or rotated key is
    // reported when a mail is actually needed, and so the key is only ever
    // held by this call — never cached next to something that could log it.
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;

    if (!apiKey || !from) {
      console.error(
        "[auth] Password reset email not sent: RESEND_API_KEY and EMAIL_FROM must both be set.",
      );
      return;
    }

    const html = await render(
      createElement(ResetPasswordEmail, {
        url,
        email: user.email,
        appName: EMAIL_APP_NAME,
        expirationMinutes: RESET_PASSWORD_TOKEN_EXPIRES_IN / 60,
      }),
    );

    const { error } = await new Resend(apiKey).emails.send({
      from,
      to: user.email,
      subject: `Reset your ${EMAIL_APP_NAME} password`,
      text: passwordResetText(user.email, url),
      html,
    });

    if (error) {
      throw new Error(`${error.name}: ${error.message}`);
    }
  } catch (error) {
    const detail =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : "unknown error";
    console.error(
      `[auth] Password reset email failed: ${redactLogMessage(detail, [
        url,
        token,
        process.env.RESEND_API_KEY,
      ])}`,
    );
  }
}

/**
 * Email/password options for the Better Auth server instance.
 *
 * Exported so tests can attach this exact wiring to an in-memory instance and
 * exercise the password-reset flow end to end without a database.
 */
export const emailAndPassword: NonNullable<
  BetterAuthOptions["emailAndPassword"]
> = {
  enabled: true,
  requireEmailVerification: true,
  resetPasswordTokenExpiresIn: RESET_PASSWORD_TOKEN_EXPIRES_IN,
  sendResetPassword: async ({ user, url, token }) => {
    // Deliberately not awaited. Better Auth answers the request identically
    // either way, so keeping the mail provider off the request path stops the
    // response time from revealing whether the account exists. The task is
    // fully handled inside, so it never rejects and Better Auth's background
    // task logger never sees — let alone prints — the reset URL.
    void sendPasswordResetEmail({ user, url, token });
  },
};

async function sendAccountLink(email: string, subject: string, url: string) {
  const from = process.env.EMAIL_FROM;
  if (!from || !process.env.RESEND_API_KEY) throw new Error("Account email is not configured.");
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from, to: email, subject, text: `${subject}\n\n${url}`
  });
  if (error) throw new Error("Account email delivery failed.");
}

/**
 * Better Auth server instance.
 *
 * Every feature enabled here needs its matching client plugin in
 * `lib/auth-client.ts` and its UI plugin in `components/providers.tsx`.
 */
export const auth = betterAuth({
  // Explicit so OAuth redirect URLs never depend on auto-detection.
  baseURL: process.env.BETTER_AUTH_URL,
  database: prismaAdapter(prisma, {
    provider: "postgresql",
    // Real adapter transactions (Phase 1B): admin endpoints replaced by
    // admin-audit-plugin run their writes + audit insert in one transaction.
    transaction: true,
  }),
  emailAndPassword,
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    sendVerificationEmail: ({ user, url }) => sendAccountLink(user.email, "Verify your SBHS LMS email", url)
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    },
  },
  user: {
    // Self-service account deletion is disabled entirely (owner decision):
    // it bypassed guarded delete, the last-admin guard, and audit. Account
    // closure goes through an administrator's guarded delete instead.
    deleteUser: {
      enabled: false,
    },
  },
  // Self-registered users start with no role; `app/onboarding/role` asks for
  // teacher/student. Only an admin (or scripts/set-role.ts) can grant "admin".
  // Update/delete hooks carry the ADR 0001 guards (admin-audit-plugin.ts).
  databaseHooks: sbhsDatabaseHooks,
  // Role changes go through the audited domain transaction (changeUserRole),
  // never the bare Better Auth endpoint (ADR 0001 §3). Server-side
  // `auth.api.setRole` dispatch is unused by this app.
  disabledPaths: ["/admin/set-role"],
  plugins: [
    username(),
    magicLink({
      sendMagicLink: ({ email, url }) => sendAccountLink(email, "Sign in to SBHS LMS", url),
    }),
    passkey(),
    apiKey([
      { configId: "default", references: "user" },
      { configId: "organization", references: "organization" },
    ]),
    multiSession(),
    organization(),
    admin({
      defaultRole: "student",
      adminRoles: ["admin"],
      roles: {
        teacher: userAc,
        student: userAc,
        admin: adminAc,
      },
    }),
    adminAuditPlugin,
  ],
});
