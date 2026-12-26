import { apiKey } from "@better-auth/api-key";
import { passkey } from "@better-auth/passkey";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import {
  magicLink,
  multiSession,
  organization,
  username,
} from "better-auth/plugins";
import { createElement } from "react";
import { after } from "next/server";
import { render } from "react-email";
import { Resend } from "resend";
import { ResetPasswordEmail } from "@/components/auth/email/reset-password";
import { prisma } from "@/server/db/prisma";
import { adminPlugins, sbhsDatabaseHooks } from "./admin-audit-plugin";

/** App name shown in the outgoing auth emails. */
const EMAIL_APP_NAME = "SBHS LMS";

/** Password-reset link lifetime in seconds (Better Auth's default: 1 hour). */
const RESET_PASSWORD_TOKEN_EXPIRES_IN = 60 * 60;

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
 * Failures produce diagnostics without logging provider responses, which
 * can contain the entire email, including its one-time link.
 *
 * @param data - Better Auth's `user` and generated `url`
 * @returns Resolves after delivery or a sanitized failure report
 */
async function sendPasswordResetEmail({
  user,
  url,
}: {
  user: { email: string };
  url: string;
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
      console.error("[auth] Password reset email failed: Resend rejected the send.");
    }
  } catch {
    console.error("[auth] Password reset email failed: template or transport error.");
  }
}

export function createEmailAndPassword(
  schedule: (send: () => Promise<void>) => void,
): NonNullable<BetterAuthOptions["emailAndPassword"]> {
  return {
    enabled: true,
    requireEmailVerification: true,
    resetPasswordTokenExpiresIn: RESET_PASSWORD_TOKEN_EXPIRES_IN,
    async sendResetPassword(data) {
      // Keep delivery alive after the generic response, without making
      // request latency depend on whether this address has an account.
      schedule(() => sendPasswordResetEmail(data));
    },
  };
}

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
export const createServerAuth = (baseURL: string | undefined, candidate = false) => betterAuth({
  // Explicit so OAuth redirect URLs never depend on auto-detection.
  baseURL,
  database: prismaAdapter(prisma, {
    provider: "postgresql",
    // Real adapter transactions (Phase 1B): admin endpoints replaced by
    // admin-audit-plugin run their writes + audit insert in one transaction.
    transaction: true,
  }),
  emailAndPassword: createEmailAndPassword(after),
  emailVerification: candidate ? {} : {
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
  // The Users inspector calls the domain action. Close the generic routes
  // here for HTTP and in adminAuditPlugin for direct auth.api dispatch.
  disabledPaths: ["/admin/set-role", "/admin/update-user"],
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
    ...adminPlugins(),
  ],
});

export const auth = createServerAuth(process.env.BETTER_AUTH_URL);
