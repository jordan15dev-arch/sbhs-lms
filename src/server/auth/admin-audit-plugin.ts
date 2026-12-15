import { AsyncLocalStorage } from "node:async_hooks";
import type { BetterAuthPlugin } from "@better-auth/core";
import pg from "pg";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
  getSessionFromCtx,
} from "better-auth/api";
import { parseUserOutput, parseSessionOutput } from "better-auth/db";
import { deleteSessionCookie, expireCookie, setSessionCookie } from "better-auth/cookies";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { getCurrentAdapter, runWithTransaction } from "@better-auth/core/context";
import { z } from "zod";
import type { AuditAction } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import {
  ADMIN_GUARD_LOCK_KEY, deleteBlockers, lockActiveAdmins,
} from "@/lib/lms/admin-domain";
import { academicRoles, singleRole } from "@/lib/roles";

/**
 * Atomic administrative mutations + audit (ADR 0001 §3–§5, Phase 1B).
 *
 * Strategy (Better Auth 1.7.28, empirically verified): this plugin is listed
 * AFTER the library `admin()` plugin, so its endpoints — same keys, same
 * paths — override the library's by the plugin endpoint merge. Each override
 * replicates the library endpoint's authorization checks and response shape,
 * then runs its writes through `runWithTransaction(adapter, …)` (real,
 * because the Prisma adapter is configured `transaction: true` in auth.ts).
 * Inside that transaction the internal adapter resolves to the
 * transaction-bound adapter (AsyncLocalStorage), and the `AuditEvent` insert
 * goes through the same transaction-bound adapter against the
 * plugin-registered `auditEvent` model. Business write and audit record
 * therefore commit together or roll back together; an audit failure throws
 * out of the handler and the whole mutation is undone. Cookies for
 * impersonation are applied only after the transaction commits.
 *
 * Role *changes* still do not come through here: `/admin/set-role` is
 * disabled in `auth.ts` (`disabledPaths`) and the Users UI forks to the
 * audited `changeUserRole` domain transaction.
 *
 * The before/after hooks keep exactly one job: bracketing the endpoint with
 * the session-scoped guard lock (serializing administrator mutations against
 * each other and against the domain layer's transaction-scoped guard), with
 * release guaranteed on every path (see below). Body-level smuggle checks
 * also stay in the before-hook as a fast pre-filter; the endpoints repeat
 * them authoritatively inside the transaction.
 */

export const AUDITED_ADMIN_PATHS: Record<string, AuditAction> = {
  "/admin/ban-user": "USER_BANNED",
  "/admin/unban-user": "USER_UNBANNED",
  "/admin/remove-user": "USER_DELETED",
  "/admin/impersonate-user": "IMPERSONATED",
  "/admin/stop-impersonating": "IMPERSONATION_STOPPED",
  "/admin/revoke-user-session": "SESSION_REVOKED",
  "/admin/revoke-user-sessions": "SESSIONS_REVOKED",
  "/admin/set-user-password": "PASSWORD_SET",
  "/admin/create-user": "USER_CREATED",
  "/admin/update-user": "USER_UPDATED",
};

export function adminPathToAction(path: string): AuditAction | null {
  return AUDITED_ADMIN_PATHS[path] ?? null;
}

/**
 * Session-scoped advisory lock bracket around the endpoint (acquired in the
 * before-hook, released in the after-hook's finally). This makes the
 * database-hook last-admin/delete guards atomic with the write they guard:
 * concurrent administrator mutations serialize here, and the domain layer
 * takes the same key transaction-scoped. A dedicated per-request connection
 * is required (a pooled/shared connection would make the lock re-entrant
 * and useless); a 5-minute failsafe timer is the backstop if an after-hook
 * never runs (disconnecting releases the session lock), and lock_timeout
 * bounds the wait itself.
 */
async function acquireGuardClient(): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    // Bound the wait: a queued administrator mutation fails visibly after
    // 30s instead of queueing behind a stuck holder indefinitely.
    await client.query("SELECT set_config('lock_timeout', '30s', false)");
    await client.query("SELECT pg_advisory_lock($1)", [ADMIN_GUARD_LOCK_KEY]);
  } catch (error) {
    await client.end().catch(() => {});
    throw error;
  }
  const timer = setTimeout(() => { client.end().catch(() => {}); }, 300_000);
  timer.unref?.();
  (client as pg.Client & { guardTimer?: ReturnType<typeof setTimeout> }).guardTimer = timer;
  return client;
}

async function releaseGuardClient(client: pg.Client | null) {
  if (!client) return;
  clearTimeout((client as pg.Client & { guardTimer?: ReturnType<typeof setTimeout> }).guardTimer);
  await client.query("SELECT pg_advisory_unlock($1)", [ADMIN_GUARD_LOCK_KEY]).catch(() => {});
  await client.end().catch(() => {});
}

const guardStash = new WeakMap<object, { guardClient: pg.Client | null }>();

export const USER_AUDIT_FIELDS = [
  "id", "name", "email", "role", "teacherReview", "banned", "banReason", "banExpires", "emailVerified",
] as const;

/**
 * Full-row snapshot for audit `before` (and as the base for `after`): the
 * adapter's user output drops app columns such as `teacherReview`, which
 * audit history has always carried. Callers read this BEFORE opening the
 * endpoint transaction (still inside the guard bracket, so no concurrent
 * admin mutation can interleave, and never through a second client while
 * the transaction connection is held).
 */
async function prismaUserSnapshot(id: string): Promise<Record<string, unknown> | null> {
  const row = await prisma.user.findUnique({ where: { id } });
  return row ? { ...row } : null;
}

function afterSnapshot(beforeRow: Record<string, unknown> | null, updated: Record<string, unknown>) {
  return sanitizeUser({ ...(beforeRow ?? {}), ...updated });
}

/** Allow-listed user shape for audit rows — credentials/tokens never pass. */
function sanitizeUser(source: unknown): Record<string, unknown> | null {
  if (!source || typeof source !== "object") return null;
  const record = source as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of USER_AUDIT_FIELDS) {
    if (field in record) {
      const value = record[field];
      out[field] = value instanceof Date ? value.toISOString() : value ?? null;
    }
  }
  return Object.keys(out).length ? out : null;
}

function bodyRecord(ctx: { body?: unknown }): Record<string, unknown> {
  return ctx.body && typeof ctx.body === "object" ? (ctx.body as Record<string, unknown>) : {};
}

// ---------------------------------------------------------------------------
// Endpoint plumbing (mirrors of the library's internal helpers, rebuilt on
// its public exports so behaviour — status codes, error codes, payloads —
// matches the endpoints being replaced).
// ---------------------------------------------------------------------------

type SessionLike = {
  user: { id: string; email: string; role?: string | null };
  session: { token: string; impersonatedBy?: string | null };
};

type InternalAdapterLike = {
  findUserById(id: string): Promise<Record<string, unknown> | null>;
  findUserByEmail(email: string): Promise<unknown>;
  updateUser(id: string, data: Record<string, unknown>): Promise<Record<string, unknown>>;
  createUser(data: Record<string, unknown>, opts?: unknown): Promise<Record<string, unknown>>;
  linkAccount(data: Record<string, unknown>): Promise<unknown>;
  createAccount(data: Record<string, unknown>): Promise<unknown>;
  updatePassword(userId: string, hash: string): Promise<unknown>;
  findCredentialAccount(userId: string): Promise<unknown>;
  deleteUser(id: string): Promise<unknown>;
  deleteSession(token: string): Promise<unknown>;
  deleteUserSessions(userId: string): Promise<unknown>;
  findSession(token: string): Promise<{ session: Record<string, unknown>; user: Record<string, unknown> } | null>;
  createSession(
    userId: string, dontRememberMe?: boolean, data?: Record<string, unknown>, impersonate?: boolean,
  ): Promise<Record<string, unknown>>;
};

type BaContext = {
  adapter: Parameters<typeof runWithTransaction>[0];
  internalAdapter: InternalAdapterLike;
  options: Parameters<typeof parseUserOutput>[0];
  authCookies: {
    sessionToken: { name: string; attributes: Record<string, unknown> };
    dontRememberToken: { name: string };
  };
  createAuthCookie(name: string): { name: string; attributes: Record<string, unknown> };
  secret: string;
  password: {
    hash(password: string): Promise<string>;
    config: { minPasswordLength: number; maxPasswordLength: number };
  };
};

function ba(ctx: { context: unknown }): BaContext {
  return ctx.context as BaContext;
}

/** The library's adminMiddleware, replicated on its public session reader. */
const adminSessionMiddleware = createAuthMiddleware(async (ctx) => {
  const session = await getAuthoritativeSessionFromCtx(ctx);
  if (!session) {
    throw new APIError("UNAUTHORIZED", { message: "Unauthorized", code: "UNAUTHORIZED" });
  }
  return { session: session as SessionLike };
});

/** The library's hasPermission for this app's fixed role map (auth.ts). */
const ROLE_ACCESS = { admin: adminAc, teacher: userAc, student: userAc } as const;

function hasAdminPermission(
  role: string | null | undefined,
  permissions: { user?: string[]; session?: string[] },
): boolean {
  const roles = (role || "student").split(",");
  return roles.some((name) => {
    const ac = ROLE_ACCESS[name.trim() as keyof typeof ROLE_ACCESS];
    return ac ? ac.authorize(permissions as never).success === true : false;
  });
}

function requirePermission(session: SessionLike, permissions: { user?: string[]; session?: string[] }, message: string, code: string) {
  if (!hasAdminPermission(session.user.role, permissions)) {
    throw new APIError("FORBIDDEN", { message, code });
  }
}

function badRequest(message: string, code: string) {
  return new APIError("BAD_REQUEST", { message, code });
}

function notFound() {
  return new APIError("NOT_FOUND", { message: "User not found", code: "USER_NOT_FOUND" });
}

function assertPasswordLength(context: BaContext, password: string, mode: "long" | "short") {
  if (mode === "long" && password.length > context.password.config.maxPasswordLength) {
    throw badRequest("Password too long", "PASSWORD_TOO_LONG");
  }
  if (mode === "short" && password.length < context.password.config.minPasswordLength) {
    throw badRequest("Password too short", "PASSWORD_TOO_SHORT");
  }
}

type AuditFields = {
  actorId: string;
  actorEmail: string;
  action: AuditAction;
  targetId?: string | null;
  targetEmail?: string | null;
  subjectId?: string | null;
  subjectTitle?: string | null;
  reason?: string | null;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
};

/**
 * Insert the audit row through the transaction-bound adapter. Must be called
 * inside `withAdminTransaction`: the row then commits/rolls back with the
 * business write. The `auditEvent` model is registered in the plugin schema
 * below; `before`/`after` are declared string-typed because the Prisma
 * adapter reports supportsJSON=false (json-typed values would be
 * stringified) — untyped pass-through stores real JSON objects.
 */
async function writeTxAudit(ctx: { context: unknown }, event: AuditFields) {
  const adapter = await getCurrentAdapter(ba(ctx).adapter);
  await adapter.create({
    model: "auditEvent",
    data: {
      actorId: event.actorId,
      actor: event.actorEmail,
      action: event.action,
      targetId: event.targetId ?? null,
      target: event.targetEmail ?? null,
      subjectId: event.subjectId ?? null,
      subject: event.subjectTitle ?? null,
      reason: event.reason ?? null,
      ...(event.before !== undefined ? { before: event.before } : {}),
      ...(event.after !== undefined ? { after: event.after } : {}),
    },
  });
}

/**
 * Marks execution inside a replacement endpoint's transaction. The database
 * hooks below consult it: inside the transaction they must not query
 * through the main Prisma client (a second connection while the transaction
 * connection is held), so the endpoints enforce the same guards themselves
 * with pre-transaction reads taken inside the guard bracket.
 */
const adminTxContext = new AsyncLocalStorage<boolean>();

/**
 * Run `fn` inside the adapter transaction: every internalAdapter write and
 * the audit insert commit together or roll back together.
 */
async function withAdminTransaction<T>(ctx: { context: unknown }, fn: () => Promise<T>): Promise<T> {
  return adminTxContext.run(true, () => runWithTransaction(ba(ctx).adapter, fn));
}

/** Active-administrator count from committed state (call inside the guard bracket). */
async function countActiveAdmins(): Promise<number> {
  const admins = await prisma.user.findMany({ where: { role: "admin" } });
  return admins.filter(user => academicRoles(user).includes("admin")).length;
}

function assertNotLastActiveAdmin(targetRow: Record<string, unknown> | null, activeCount: number, message: string) {
  if (targetRow && academicRoles(targetRow as never).includes("admin") && activeCount <= 1) {
    throw new APIError("BAD_REQUEST", { message });
  }
}

/**
 * Release the guard lock when the endpoint finishes, whatever happens.
 * The after-hook also releases, but the library dispatch skips after-hooks
 * when a handler throws a non-APIError (e.g. a database failure mid-
 * transaction) — relying on it alone would leak the session lock until the
 * failsafe timer. Releasing here (and clearing the stash so the after-hook
 * becomes a no-op) guarantees release on every path.
 */
async function withGuardRelease<T>(ctx: { context: unknown }, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } finally {
    const stash = guardStash.get(ctx.context as object);
    if (stash?.guardClient) {
      const client = stash.guardClient;
      stash.guardClient = null;
      await releaseGuardClient(client);
    }
  }
}

function parseRolesValue(value: unknown): string[] {
  return Array.isArray(value) ? (value as string[]) : [value as string];
}

const ROLE_AC_NAMES = ["admin", "teacher", "student"] as const;
const STUDENT_ONLY_MESSAGE =
  "Accounts are created as Student. Grant Teacher or Administrator access from Administration → Users.";
const ROLE_SMUGGLE_MESSAGE = "Role changes must go through Administration → Users.";

export const adminAuditPlugin: BetterAuthPlugin = {
  id: "sbhs-admin-audit",
  // Registered so the transaction-bound adapter can insert AuditEvents;
  // field set mirrors prisma/schema.prisma (+ id/createdAt DB defaults).
  schema: {
    auditEvent: {
      modelName: "AuditEvent",
      fields: {
        actorId: { type: "string", required: true },
        actor: { type: "string", required: true },
        action: { type: "string", required: true },
        targetId: { type: "string", required: false },
        target: { type: "string", required: false },
        subjectId: { type: "string", required: false },
        subject: { type: "string", required: false },
        reason: { type: "string", required: false },
        before: { type: "string", required: false },
        after: { type: "string", required: false },
      },
    },
  },
  hooks: {
    before: [{
      matcher: ctx => !!ctx.path && adminPathToAction(ctx.path) !== null,
      handler: createAuthMiddleware(async ctx => {
        const path = ctx.path;
        const body = bodyRecord(ctx);
        const data = body.data && typeof body.data === "object"
          ? (body.data as Record<string, unknown>) : null;
        // Role smuggles: update-user/create-user accept `data.role` in the
        // library, bypassing the audited domain path. Fast-fail here; the
        // endpoints below repeat the check authoritatively.
        if (data && "role" in data && (path === "/admin/update-user" || path === "/admin/create-user")) {
          throw new APIError("BAD_REQUEST", { message: ROLE_SMUGGLE_MESSAGE });
        }
        // Account creation is Student-only (ADR 0001 §3): teacher/admin
        // authority is granted afterward through the audited domain path
        // or Reviews approval — never minted silently at creation.
        if (path === "/admin/create-user") {
          const offered = body.role === undefined ? []
            : Array.isArray(body.role) ? body.role : [body.role];
          if (offered.some(role => typeof role !== "string" || role !== "student")) {
            throw new APIError("BAD_REQUEST", { message: STUDENT_ONLY_MESSAGE });
          }
        }
        // Guard bracket: acquire, and guarantee release if anything after
        // acquisition in this hook throws (the previous snapshot read here
        // could leak the connection until the failsafe timer).
        const stash: { guardClient: pg.Client | null } = { guardClient: null };
        guardStash.set(ctx.context, stash);
        try {
          stash.guardClient = await acquireGuardClient();
        } catch (error) {
          await releaseGuardClient(stash.guardClient);
          throw error;
        }
      }),
    }],
    after: [{
      matcher: ctx => !!ctx.path && adminPathToAction(ctx.path) !== null,
      handler: createAuthMiddleware(async ctx => {
        // Audit now happens inside the endpoint transaction; this hook only
        // releases the guard lock, on success and failure alike.
        await releaseGuardClient(guardStash.get(ctx.context)?.guardClient ?? null);
      }),
    }],
  },
  endpoints: {
    banUser: createAuthEndpoint(
      "/admin/ban-user",
      {
        method: "POST",
        body: z.object({
          userId: z.coerce.string(),
          banReason: z.string().optional(),
          banExpiresIn: z.number().optional(),
        }),
        use: [adminSessionMiddleware],
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = ctx.context.session as SessionLike;
        requirePermission(session, { user: ["ban"] }, "You are not allowed to ban users", "YOU_ARE_NOT_ALLOWED_TO_BAN_USERS");
        const { userId } = ctx.body;
        const targetRow = await prismaUserSnapshot(userId);
        assertNotLastActiveAdmin(targetRow, await countActiveAdmins(), "Cannot demote or ban the last active administrator.");
        const updated = await withAdminTransaction(ctx, async () => {
          const target = await ba(ctx).internalAdapter.findUserById(userId);
          if (!target) throw notFound();
          if (userId === session.user.id) {
            throw badRequest("You cannot ban yourself", "YOU_CANNOT_BAN_YOURSELF");
          }
          const before = sanitizeUser(targetRow);
          const user = await ba(ctx).internalAdapter.updateUser(userId, {
            banned: true,
            banReason: ctx.body.banReason || "No reason",
            banExpires: ctx.body.banExpiresIn ? new Date(Date.now() + ctx.body.banExpiresIn * 1000) : null,
            updatedAt: new Date(),
          });
          await ba(ctx).internalAdapter.deleteUserSessions(userId);
          await writeTxAudit(ctx, {
            actorId: session.user.id, actorEmail: session.user.email, action: "USER_BANNED",
            targetId: userId,
            targetEmail: typeof target.email === "string" ? target.email : null,
            ...(before ? { before } : {}),
            after: afterSnapshot(targetRow, user) ?? undefined,
          });
          return user;
        });
        return ctx.json({ user: parseUserOutput(ba(ctx).options, updated as never) });
      }),
    ),
    unbanUser: createAuthEndpoint(
      "/admin/unban-user",
      {
        method: "POST",
        body: z.object({ userId: z.coerce.string() }),
        use: [adminSessionMiddleware],
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = ctx.context.session as SessionLike;
        requirePermission(session, { user: ["ban"] }, "You are not allowed to ban users", "YOU_ARE_NOT_ALLOWED_TO_BAN_USERS");
        const { userId } = ctx.body;
        const targetRow = await prismaUserSnapshot(userId);
        const updated = await withAdminTransaction(ctx, async () => {
          const target = await ba(ctx).internalAdapter.findUserById(userId);
          if (!target) throw notFound();
          const before = sanitizeUser(targetRow);
          const user = await ba(ctx).internalAdapter.updateUser(userId, {
            banned: false,
            banExpires: null,
            banReason: null,
            updatedAt: new Date(),
          });
          await writeTxAudit(ctx, {
            actorId: session.user.id, actorEmail: session.user.email, action: "USER_UNBANNED",
            targetId: userId,
            targetEmail: typeof target.email === "string" ? target.email : null,
            ...(before ? { before } : {}),
            after: afterSnapshot(targetRow, user) ?? undefined,
          });
          return user;
        });
        return ctx.json({ user: parseUserOutput(ba(ctx).options, updated as never) });
      }),
    ),
    createUser: createAuthEndpoint(
      "/admin/create-user",
      {
        method: "POST",
        body: z.object({
          email: z.string(),
          password: z.string().optional(),
          name: z.string(),
          role: z.union([z.string(), z.array(z.string())]).optional(),
          data: z.record(z.string(), z.any()).optional(),
        }),
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const context = ba(ctx);
        const session = await getAuthoritativeSessionFromCtx(ctx) as SessionLike | null;
        if (!session && (ctx.request || ctx.headers)) throw ctx.error("UNAUTHORIZED");
        if (session) {
          requirePermission(session, { user: ["create"] }, "You are not allowed to create users", "YOU_ARE_NOT_ALLOWED_TO_CREATE_USERS");
        }
        const { role: dataRole, ...userData } = ctx.body.data ?? {};
        const requestedRole = ctx.body.role ?? dataRole;
        if (requestedRole !== undefined) {
          if (session) {
            requirePermission(session, { user: ["set-role"] }, "You are not allowed to change users role", "YOU_ARE_NOT_ALLOWED_TO_CHANGE_USERS_ROLE");
          }
          for (const role of parseRolesValue(requestedRole)) {
            if (typeof role !== "string") {
              throw badRequest("Invalid role type", "INVALID_ROLE_TYPE");
            }
            if (!(ROLE_AC_NAMES as readonly string[]).includes(role)) {
              throw badRequest("You are not allowed to set a non-existent role value", "YOU_ARE_NOT_ALLOWED_TO_SET_NON_EXISTENT_VALUE");
            }
          }
          // ADR 0001 §3 (also enforced pre-transaction in the before-hook):
          // accounts are created as Student, never minted with authority.
          const offered = parseRolesValue(requestedRole);
          if (offered.length === 0 || offered.some(role => role !== "student")) {
            throw new APIError("BAD_REQUEST", { message: STUDENT_ONLY_MESSAGE });
          }
        }
        if (session && ["banned", "banReason", "banExpires"].some(key => key in userData)) {
          requirePermission(session, { user: ["ban"] }, "You are not allowed to ban users", "YOU_ARE_NOT_ALLOWED_TO_BAN_USERS");
        }
        const email = ctx.body.email.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw badRequest("Invalid email", "INVALID_EMAIL");
        }
        if (ctx.body.password) assertPasswordLength(context, ctx.body.password, "long");
        if (await context.internalAdapter.findUserByEmail(email)) {
          throw badRequest("User already exists. Use another email.", "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
        }
        const hashedPassword = ctx.body.password
          ? await context.password.hash(ctx.body.password) : undefined;
        const created = await withAdminTransaction(ctx, async () => {
          const user = await context.internalAdapter.createUser({
            ...userData,
            email,
            name: ctx.body.name,
            role: "student",
          }, { method: "admin" });
          if (!user) {
            throw new APIError("INTERNAL_SERVER_ERROR", { message: "Failed to create user", code: "FAILED_TO_CREATE_USER" });
          }
          if (hashedPassword !== undefined) {
            await context.internalAdapter.linkAccount({
              providerId: "credential",
              accountId: user.id as string,
              password: hashedPassword,
              userId: user.id as string,
            });
          }
          await writeTxAudit(ctx, {
            actorId: session?.user.id ?? "", actorEmail: session?.user.email ?? "", action: "USER_CREATED",
            targetId: user.id as string,
            targetEmail: typeof user.email === "string" ? user.email : null,
            after: sanitizeUser(user) ?? undefined,
          });
          return user;
        });
        return ctx.json({ user: parseUserOutput(context.options, created as never) });
      }),
    ),
    adminUpdateUser: createAuthEndpoint(
      "/admin/update-user",
      {
        method: "POST",
        body: z.object({
          userId: z.coerce.string(),
          data: z.record(z.string(), z.any()),
        }),
        use: [adminSessionMiddleware],
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = ctx.context.session as SessionLike;
        requirePermission(session, { user: ["update"] }, "You are not allowed to update users", "YOU_ARE_NOT_ALLOWED_TO_UPDATE_USERS");
        const updateData = ctx.body.data;
        if (Object.keys(updateData).length === 0) {
          throw badRequest("No data to update", "NO_DATA_TO_UPDATE");
        }
        const hasDataKey = (key: string) => Object.prototype.hasOwnProperty.call(updateData, key);
        if (hasDataKey("password")) {
          throw badRequest("Password cannot be updated through update-user. Use the set-user-password endpoint instead", "PASSWORD_CANNOT_BE_UPDATED_VIA_UPDATE_USER");
        }
        if (hasDataKey("id")) {
          throw badRequest("User id cannot be updated", "USER_ID_CANNOT_BE_UPDATED");
        }
        if (hasDataKey("role")) {
          throw new APIError("BAD_REQUEST", { message: ROLE_SMUGGLE_MESSAGE });
        }
        if (["banned", "banReason", "banExpires"].some(hasDataKey)) {
          requirePermission(session, { user: ["ban"] }, "You are not allowed to ban users", "YOU_ARE_NOT_ALLOWED_TO_BAN_USERS");
          if (updateData.banned === true && ctx.body.userId === session.user.id) {
            throw badRequest("You cannot ban yourself", "YOU_CANNOT_BAN_YOURSELF");
          }
        }
        const targetRow = await prismaUserSnapshot(ctx.body.userId);
        if (updateData.banned === true) {
          assertNotLastActiveAdmin(targetRow, await countActiveAdmins(), "Cannot demote or ban the last active administrator.");
        }
        const updated = await withAdminTransaction(ctx, async () => {
          if (hasDataKey("email") || hasDataKey("emailVerified")) {
            requirePermission(session, { user: ["set-email"] }, "You are not allowed to update users email", "YOU_ARE_NOT_ALLOWED_TO_SET_USERS_EMAIL");
            if (hasDataKey("email")) {
              const email = String(updateData.email).toLowerCase();
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                throw badRequest("Invalid email", "INVALID_EMAIL");
              }
              const existUser = await ba(ctx).internalAdapter.findUserByEmail(email) as { user?: { id: string } } | null;
              if (existUser?.user && existUser.user.id !== ctx.body.userId) {
                throw badRequest("User already exists. Use another email.", "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
              }
              updateData.email = email;
            }
          }
          if (hasDataKey("phoneNumber") || hasDataKey("phoneNumberVerified")) {
            requirePermission(session, { user: ["set-phone"] }, "You are not allowed to update users phone number", "YOU_ARE_NOT_ALLOWED_TO_SET_USERS_PHONE_NUMBER");
          }
          const target = await ba(ctx).internalAdapter.findUserById(ctx.body.userId);
          if (!target) throw notFound();
          const before = sanitizeUser(targetRow);
          const user = await ba(ctx).internalAdapter.updateUser(ctx.body.userId, updateData);
          if (updateData.banned === true) {
            await ba(ctx).internalAdapter.deleteUserSessions(ctx.body.userId);
          }
          await writeTxAudit(ctx, {
            actorId: session.user.id, actorEmail: session.user.email, action: "USER_UPDATED",
            targetId: ctx.body.userId,
            targetEmail: typeof target.email === "string" ? target.email : null,
            ...(before ? { before } : {}),
            after: afterSnapshot(targetRow, user) ?? undefined,
          });
          return user;
        });
        return ctx.json(parseUserOutput(ba(ctx).options, updated as never));
      }),
    ),
    removeUser: createAuthEndpoint(
      "/admin/remove-user",
      {
        method: "POST",
        body: z.object({ userId: z.coerce.string() }),
        use: [adminSessionMiddleware],
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = ctx.context.session as SessionLike;
        requirePermission(session, { user: ["delete"] }, "You are not allowed to delete users", "YOU_ARE_NOT_ALLOWED_TO_DELETE_USERS");
        const { userId } = ctx.body;
        if (userId === session.user.id) {
          throw badRequest("You cannot remove yourself", "YOU_CANNOT_REMOVE_YOURSELF");
        }
        const targetRow = await prismaUserSnapshot(userId);
        assertNotLastActiveAdmin(targetRow, await countActiveAdmins(), "Cannot delete the last active administrator.");
        const blockers = await deleteBlockers(prisma, userId);
        if (blockers.length) {
          throw badRequest(
            `This account cannot be deleted yet: it ${blockers.join("; ")}. Ban the account instead.`,
            "BAD_REQUEST",
          );
        }
        await withAdminTransaction(ctx, async () => {
          const target = await ba(ctx).internalAdapter.findUserById(userId);
          if (!target) throw notFound();
          const before = sanitizeUser(targetRow);
          await ba(ctx).internalAdapter.deleteUser(userId);
          if (await ba(ctx).internalAdapter.findUserById(userId)) {
            throw badRequest("Failed to delete user", "FAILED_TO_DELETE_USER");
          }
          await ba(ctx).internalAdapter.deleteUserSessions(userId);
          await writeTxAudit(ctx, {
            actorId: session.user.id, actorEmail: session.user.email, action: "USER_DELETED",
            targetId: userId,
            targetEmail: typeof target.email === "string" ? target.email : null,
            ...(before ? { before } : {}),
          });
        });
        return ctx.json({ success: true });
      }),
    ),
    impersonateUser: createAuthEndpoint(
      "/admin/impersonate-user",
      {
        method: "POST",
        body: z.object({ userId: z.coerce.string() }),
        use: [adminSessionMiddleware],
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = ctx.context.session as SessionLike;
        requirePermission(session, { user: ["impersonate"] }, "You are not allowed to impersonate users", "YOU_ARE_NOT_ALLOWED_TO_IMPERSONATE_USERS");
        const { userId } = ctx.body;
        const targetSnapshot = sanitizeUser(await prismaUserSnapshot(userId));
        const { newSession, targetUser } = await withAdminTransaction(ctx, async () => {
          const target = await ba(ctx).internalAdapter.findUserById(userId);
          if (!target) throw notFound();
          const targetRoles = String(target.role || "student").split(",").map(role => role.trim());
          if (targetRoles.includes("admin")) {
            requirePermission(session, { user: ["impersonate-admins"] }, "You cannot impersonate admins", "YOU_CANNOT_IMPERSONATE_ADMINS");
          }
          const created = await ba(ctx).internalAdapter.createSession(userId, true, {
            impersonatedBy: session.user.id,
            expiresAt: new Date(Date.now() + 3600 * 1000),
          }, true);
          if (!created) {
            throw new APIError("INTERNAL_SERVER_ERROR", { message: "Failed to create user", code: "FAILED_TO_CREATE_USER" });
          }
          await writeTxAudit(ctx, {
            actorId: session.user.id, actorEmail: session.user.email, action: "IMPERSONATED",
            targetId: userId,
            targetEmail: typeof target.email === "string" ? target.email : null,
            ...(targetSnapshot ? { before: targetSnapshot } : {}),
            after: targetSnapshot ?? undefined,
          });
          return { newSession: created, targetUser: target };
        });
        // Cookies only after the transaction has committed: a rolled-back
        // impersonation must never reach the browser as a live cookie.
        deleteSessionCookie(ctx as never);
        const dontRememberMeCookie = await ctx.getSignedCookie(
          ba(ctx).authCookies.dontRememberToken.name, ba(ctx).secret,
        );
        const adminCookieProp = ba(ctx).createAuthCookie("admin_session");
        await ctx.setSignedCookie(
          adminCookieProp.name,
          `${session.session.token}:${dontRememberMeCookie || ""}`,
          ba(ctx).secret,
          ba(ctx).authCookies.sessionToken.attributes,
        );
        await setSessionCookie(ctx as never, {
          session: newSession as never,
          user: targetUser as never,
        }, true);
        return ctx.json({
          session: newSession,
          user: parseUserOutput(ba(ctx).options, targetUser as never),
        });
      }),
    ),
    stopImpersonating: createAuthEndpoint(
      "/admin/stop-impersonating",
      { method: "POST", requireHeaders: true },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = await getSessionFromCtx(ctx) as SessionLike | null;
        if (!session) {
          throw new APIError("UNAUTHORIZED", { message: "Unauthorized", code: "UNAUTHORIZED" });
        }
        if (!session.session.impersonatedBy) {
          throw new APIError("BAD_REQUEST", { message: "You are not impersonating anyone", code: "BAD_REQUEST" });
        }
        const impersonatedToken = session.session.token;
        const impersonatorId = session.session.impersonatedBy;
        const result = await withAdminTransaction(ctx, async () => {
          const admin = await ba(ctx).internalAdapter.findUserById(impersonatorId);
          if (!admin) {
            throw new APIError("INTERNAL_SERVER_ERROR", { message: "Failed to find user", code: "INTERNAL_SERVER_ERROR" });
          }
          const adminCookieProp = ba(ctx).createAuthCookie("admin_session");
          const adminCookie = await ctx.getSignedCookie(adminCookieProp.name, ba(ctx).secret);
          if (!adminCookie) {
            throw new APIError("INTERNAL_SERVER_ERROR", { message: "Failed to find admin session", code: "INTERNAL_SERVER_ERROR" });
          }
          const [adminSessionToken] = adminCookie.split(":");
          const adminSession = await ba(ctx).internalAdapter.findSession(adminSessionToken);
          if (!adminSession || adminSession.session.userId !== admin.id) {
            throw new APIError("INTERNAL_SERVER_ERROR", { message: "Failed to find admin session", code: "INTERNAL_SERVER_ERROR" });
          }
          await writeTxAudit(ctx, {
            actorId: admin.id as string,
            actorEmail: typeof admin.email === "string" ? admin.email : "",
            action: "IMPERSONATION_STOPPED",
            targetId: admin.id as string,
            targetEmail: typeof admin.email === "string" ? admin.email : null,
            after: sanitizeUser(adminSession.user) ?? undefined,
          });
          await ba(ctx).internalAdapter.deleteSession(impersonatedToken);
          return { adminSession, adminCookieProp };
        });
        const adminCookieProp = result.adminCookieProp;
        const adminCookie = await ctx.getSignedCookie(adminCookieProp.name, ba(ctx).secret);
        const dontRememberMeCookie = typeof adminCookie === "string" ? adminCookie.split(":")[1] : undefined;
        await setSessionCookie(ctx as never, result.adminSession as never, !!dontRememberMeCookie);
        expireCookie(ctx as never, adminCookieProp as never);
        return ctx.json({
          session: parseSessionOutput(ba(ctx).options, result.adminSession.session as never),
          user: parseUserOutput(ba(ctx).options, result.adminSession.user as never),
        });
      }),
    ),
    revokeUserSession: createAuthEndpoint(
      "/admin/revoke-user-session",
      {
        method: "POST",
        body: z.object({ sessionToken: z.string() }),
        use: [adminSessionMiddleware],
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = ctx.context.session as SessionLike;
        requirePermission(session, { session: ["revoke"] }, "You are not allowed to revoke users sessions", "YOU_ARE_NOT_ALLOWED_TO_REVOKE_USERS_SESSIONS");
        const { sessionToken } = ctx.body;
        // Ownership is resolved from the token itself, inside the
        // transaction and before deletion; the token is never audited.
        // An already-revoked/unknown token is a no-op success with NO audit
        // event, so repeated or concurrent revokes cannot duplicate it
        // (concurrent callers also serialize on the guard lock bracket).
        // Pre-read (inside the guard bracket, before the transaction) only
        // enriches the audit snapshot; ownership and existence are
        // re-resolved authoritatively inside the transaction below.
        const preFound = await ba(ctx).internalAdapter.findSession(sessionToken).catch(() => null);
        const preTargetId = preFound ? (preFound.session.userId as string) : null;
        const preSnapshot = preTargetId ? sanitizeUser(await prismaUserSnapshot(preTargetId)) : null;
        const success = await withAdminTransaction(ctx, async () => {
          const found = await ba(ctx).internalAdapter.findSession(sessionToken);
          if (!found) return true;
          const targetId = found.session.userId as string;
          const target = await ba(ctx).internalAdapter.findUserById(targetId);
          const before = target ? (targetId === preTargetId ? preSnapshot : sanitizeUser(target)) : null;
          await ba(ctx).internalAdapter.deleteSession(sessionToken);
          const remaining = await ba(ctx).internalAdapter.findSession(sessionToken);
          if (remaining) return false;
          await writeTxAudit(ctx, {
            actorId: session.user.id, actorEmail: session.user.email, action: "SESSION_REVOKED",
            targetId,
            targetEmail: target && typeof target.email === "string" ? target.email : null,
            ...(before ? { before } : {}),
            after: { success: true },
          });
          return true;
        });
        return ctx.json({ success });
      }),
    ),
    revokeUserSessions: createAuthEndpoint(
      "/admin/revoke-user-sessions",
      {
        method: "POST",
        body: z.object({ userId: z.coerce.string() }),
        use: [adminSessionMiddleware],
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = ctx.context.session as SessionLike;
        requirePermission(session, { session: ["revoke"] }, "You are not allowed to revoke users sessions", "YOU_ARE_NOT_ALLOWED_TO_REVOKE_USERS_SESSIONS");
        const { userId } = ctx.body;
        const targetRow = await prismaUserSnapshot(userId);
        await withAdminTransaction(ctx, async () => {
          const target = await ba(ctx).internalAdapter.findUserById(userId);
          const before = target ? sanitizeUser(targetRow) : null;
          await ba(ctx).internalAdapter.deleteUserSessions(userId);
          await writeTxAudit(ctx, {
            actorId: session.user.id, actorEmail: session.user.email, action: "SESSIONS_REVOKED",
            targetId: userId,
            targetEmail: target && typeof target.email === "string" ? target.email : null,
            ...(before ? { before } : {}),
            after: { success: true },
          });
        });
        return ctx.json({ success: true });
      }),
    ),
    setUserPassword: createAuthEndpoint(
      "/admin/set-user-password",
      {
        method: "POST",
        body: z.object({
          newPassword: z.string().nonempty(),
          userId: z.coerce.string().nonempty(),
        }),
        use: [adminSessionMiddleware],
      },
      async (ctx) => withGuardRelease(ctx, async () => {
        const session = ctx.context.session as SessionLike;
        requirePermission(session, { user: ["set-password"] }, "You are not allowed to set users password", "YOU_ARE_NOT_ALLOWED_TO_SET_USERS_PASSWORD");
        const { newPassword, userId } = ctx.body;
        const context = ba(ctx);
        assertPasswordLength(context, newPassword, "short");
        assertPasswordLength(context, newPassword, "long");
        const hashedPassword = await context.password.hash(newPassword);
        const targetRow = await prismaUserSnapshot(userId);
        await withAdminTransaction(ctx, async () => {
          const target = await context.internalAdapter.findUserById(userId);
          if (!target) throw notFound();
          const before = sanitizeUser(targetRow);
          if (await context.internalAdapter.findCredentialAccount(userId)) {
            await context.internalAdapter.updatePassword(userId, hashedPassword);
          } else {
            await context.internalAdapter.createAccount({
              userId,
              providerId: "credential",
              accountId: target.id as string,
              password: hashedPassword,
            });
          }
          await writeTxAudit(ctx, {
            actorId: session.user.id, actorEmail: session.user.email, action: "PASSWORD_SET",
            targetId: userId,
            targetEmail: typeof target.email === "string" ? target.email : null,
            ...(before ? { before } : {}),
            after: { passwordSet: true }, // never the password itself
          });
        });
        return ctx.json({ status: true });
      }),
    ),
  },
};

/**
 * Database hooks mirroring production `databaseHooks` (exported so tests can
 * attach the exact wiring to a test instance). The create hook is the
 * incumbent sign-up rule; update/delete carry the ADR guards as backstops
 * behind the disabled set-role path and the endpoint checks. Inside a
 * replacement-endpoint transaction these hooks still read committed state
 * through the main client; the guard-lock bracket serializes writers, so
 * the check-then-write window cannot be raced by another administrator
 * mutation.
 */
export const sbhsDatabaseHooks = {
  user: {
    create: {
      before: async (user: Record<string, unknown>, ctx: { path?: string } | null) => {
        if (ctx?.path === "/admin/create-user") {
          // Backstop behind the endpoint check: admin-API creation is
          // Student-only; authority is granted afterward via the domain path.
          const role = typeof user.role === "string" ? user.role : null;
          if (role !== null && role !== "student") {
            throw new APIError("BAD_REQUEST", {
              message: "Accounts are created as Student. Grant Teacher or Administrator access from Administration → Users.",
            });
          }
          return role === "student" ? undefined : { data: { role: "student" } };
        }
        // The admin plugin stamps new users with `defaultRole`. Clear it for
        // sign-ups so onboarding can ask for the role.
        return { data: { role: null } };
      },
    },
    update: {
      before: async (data: Record<string, unknown>, ctx: { path?: string; body?: unknown } | null) => {
        // Inside a replacement endpoint's transaction the endpoint has
        // already enforced these guards with pre-transaction reads; querying
        // through the main client here would use a second connection while
        // the transaction connection is held.
        if (adminTxContext.getStore()) return;
        const path = ctx?.path ?? "";
        if (!path.startsWith("/admin/")) return;
        const body = bodyRecord({ body: ctx?.body });
        const targetId = typeof body.userId === "string" ? body.userId : null;
        if (!targetId) return;
        const current = await prisma.user.findUnique({ where: { id: targetId } });
        if (!current) return;

        const normalized: Record<string, unknown> = { ...data };
        let changed = false;
        if (typeof data.role === "string") {
          normalized.role = singleRole(data.role, current.teacherReview);
          changed = true;
        }

        const wasActiveAdmin = academicRoles(current).includes("admin");
        const demotesAdmin = wasActiveAdmin && "role" in normalized && normalized.role !== "admin";
        const bansAdmin = wasActiveAdmin && normalized.banned === true;
        if (demotesAdmin || bansAdmin) {
          const active = await prisma.$transaction(tx => lockActiveAdmins(tx));
          if (active <= 1) {
            throw new APIError("BAD_REQUEST", {
              message: "Cannot demote or ban the last active administrator.",
            });
          }
        }

        // Stored-state check (finding #3): banned/unverified teachers have no
        // effective roles but must still not be role-changed away with subjects.
        if ("role" in normalized && normalized.role !== "teacher") {
          const owned = await prisma.subject.count({ where: { teacherId: targetId } });
          if (owned) {
            throw new APIError("BAD_REQUEST", {
              message: "Reassign subjects first: this teacher still owns subjects.",
            });
          }
        }

        return changed ? { data: normalized } : undefined;
      },
    },
    delete: {
      before: async (entity: { id: string }, ctx: { path?: string } | null) => {
        if (adminTxContext.getStore()) return; // endpoint pre-checked (see update hook)
        // Self-service deletion is disabled in auth.ts (deleteUser.enabled:
        // false); the only remaining delete path is the guarded admin one.
        if (ctx?.path !== "/admin/remove-user") return;
        const target = await prisma.user.findUnique({ where: { id: entity.id } });
        if (target && academicRoles(target).includes("admin")) {
          const active = await prisma.$transaction(tx => lockActiveAdmins(tx));
          if (active <= 1) {
            throw new APIError("BAD_REQUEST", {
              message: "Cannot delete the last active administrator.",
            });
          }
        }
        const blockers = await deleteBlockers(prisma, entity.id);
        if (blockers.length) {
          throw new APIError("BAD_REQUEST", {
            message: `This account cannot be deleted yet: it ${blockers.join("; ")}. Ban the account instead.`,
          });
        }
      },
    },
  },
};
