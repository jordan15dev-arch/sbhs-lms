import type { BetterAuthPlugin } from "@better-auth/core";
import pg from "pg";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import type { AuditAction, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/server/db/prisma";
import {
  ADMIN_GUARD_LOCK_KEY, deleteBlockers, lockActiveAdmins, writeAuditEvent,
} from "@/lib/lms/admin-domain";
import { academicRoles, singleRole } from "@/lib/roles";

/**
 * Server-side audit + guards for Better Auth admin endpoints (ADR 0001 §3–§4).
 *
 * Role *changes* do not come through here: `/admin/set-role` is disabled in
 * `auth.ts` (`disabledPaths`) and the Users UI forks to the audited
 * `changeUserRole` domain transaction. What remains on the copied UI
 * (ban/unban, impersonate, revoke sessions, set password, create/update user,
 * delete) is intercepted here: before-hooks capture the target snapshot and
 * reject role smuggles, after-hooks append one `AuditEvent` per successful
 * call. Guards that must hold even if a path is re-enabled live in
 * `sbhsDatabaseHooks` below (single-role normalization, last-admin,
 * reassign-first, guarded delete).
 *
 * Failure semantics (deliberate): if the audit write throws, the error
 * replaces the response — the admin sees a failure and can retry checking
 * History, rather than a change landing silently unaudited. Endpoint and
 * audit writes cannot be one transaction through hooks; role grants get
 * atomicity from the domain layer instead.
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

type Snapshot = {
  targetId: string | null;
  before: Record<string, unknown> | null;
  guardClient: pg.Client | null;
};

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

const snapshots = new WeakMap<object, Snapshot>();

const USER_AUDIT_FIELDS = [
  "id", "name", "email", "role", "teacherReview", "banned", "banReason", "banExpires", "emailVerified",
] as const;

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

/** Mirror of the library's internal getEndpointResponse (not a public export). */
async function endpointData(ctx: { context: { returned?: unknown } }): Promise<Record<string, unknown> | null> {
  const returned = ctx.context?.returned;
  if (!returned) return null;
  if (returned instanceof Response) {
    if (returned.status !== 200) return null;
    return (await returned.clone().json().catch(() => null)) as Record<string, unknown> | null;
  }
  if (isAPIError(returned)) return null;
  return returned as Record<string, unknown>;
}

async function resolveTargetId(path: string, body: Record<string, unknown>): Promise<string | null> {
  if (typeof body.userId === "string") return body.userId;
  if (path === "/admin/revoke-user-session" && typeof body.token === "string") {
    const session = await prisma.session.findUnique({
      where: { token: body.token }, select: { userId: true },
    });
    return session?.userId ?? null;
  }
  return null;
}

export const adminAuditPlugin: BetterAuthPlugin = {
  id: "sbhs-admin-audit",
  hooks: {
    before: [{
      matcher: ctx => !!ctx.path && adminPathToAction(ctx.path) !== null,
      handler: createAuthMiddleware(async ctx => {
        const path = ctx.path;
        const body = bodyRecord(ctx);
        const data = body.data && typeof body.data === "object"
          ? (body.data as Record<string, unknown>) : null;
        // Role smuggles: update-user/create-user accept `data.role` in the
        // library, bypassing the audited domain path. The UI never sends it.
        if (data && "role" in data && (path === "/admin/update-user" || path === "/admin/create-user")) {
          throw new APIError("BAD_REQUEST", {
            message: "Role changes must go through Administration → Users.",
          });
        }
        // Account creation is Student-only (ADR 0001 §3): teacher/admin
        // authority is granted afterward through the audited domain path
        // or Reviews approval — never minted silently at creation.
        if (path === "/admin/create-user") {
          const offered = body.role === undefined ? []
            : Array.isArray(body.role) ? body.role : [body.role];
          if (offered.some(role => typeof role !== "string" || role !== "student")) {
            throw new APIError("BAD_REQUEST", {
              message: "Accounts are created as Student. Grant Teacher or Administrator access from Administration → Users.",
            });
          }
        }
        const targetId = await resolveTargetId(path, body);
        const stash: Snapshot = { targetId, before: null, guardClient: null };
        snapshots.set(ctx.context, stash);
        // Lock BEFORE reading the snapshot so a request that waited behind a
        // concurrent mutation audits the state that mutation actually left.
        stash.guardClient = await acquireGuardClient();
        const target = targetId
          ? await prisma.user.findUnique({ where: { id: targetId } })
          : null;
        stash.before = sanitizeUser(target);
      }),
    }],
    after: [{
      matcher: ctx => !!ctx.path && adminPathToAction(ctx.path) !== null,
      handler: createAuthMiddleware(async ctx => {
        const stash = snapshots.get(ctx.context);
        try {
        const path = ctx.path;
        const action = adminPathToAction(path);
        if (!action) return;
        const data = await endpointData(ctx);
        if (!data) return; // handler failed — after-hooks still run; never audit failures
        const session = (ctx.context as { session?: {
          user?: { id: string; email: string };
          session?: { impersonatedBy?: string | null };
        } | null }).session;
        const body = bodyRecord(ctx);

        let actorId = session?.user?.id ?? null;
        let actorEmail = session?.user?.email ?? null;
        let targetId: string | null = stash?.targetId ?? null;
        let targetEmail: string | null =
          typeof stash?.before?.email === "string" ? stash.before.email : null;
        let after: Record<string, unknown> | null = null;

        const returnedUser = sanitizeUser(
          (data.user && typeof data.user === "object" ? data.user : null) ?? data,
        );

        if (path === "/admin/stop-impersonating") {
          // Actor is the impersonated-by admin; target is the restored admin.
          actorId = session?.session?.impersonatedBy ?? actorId;
          if (actorId) {
            const actor = await prisma.user.findUnique({
              where: { id: actorId }, select: { email: true },
            });
            actorEmail = actor?.email ?? actorEmail;
          }
          targetId = returnedUser && typeof returnedUser.id === "string" ? returnedUser.id : targetId;
          targetEmail = returnedUser && typeof returnedUser.email === "string"
            ? returnedUser.email : targetEmail;
          after = returnedUser;
        } else if (path === "/admin/create-user") {
          targetId = returnedUser && typeof returnedUser.id === "string" ? returnedUser.id : null;
          targetEmail = returnedUser && typeof returnedUser.email === "string"
            ? returnedUser.email : null;
          after = returnedUser;
        } else if (path === "/admin/revoke-user-session" || path === "/admin/revoke-user-sessions") {
          after = { success: true };
          if (!targetEmail && targetId) {
            const target = await prisma.user.findUnique({
              where: { id: targetId }, select: { email: true },
            });
            targetEmail = target?.email ?? null;
          }
        } else if (path === "/admin/set-user-password") {
          after = { passwordSet: true }; // never the password itself
        } else {
          targetId = typeof body.userId === "string" ? body.userId : targetId;
          after = returnedUser;
          if (!targetEmail && after && typeof after.email === "string") targetEmail = after.email;
        }

        if (!actorId || !actorEmail) return;
        await writeAuditEvent(prisma, {
          actorId,
          actorEmail,
          action,
          targetId,
          targetEmail,
          ...(stash?.before ? { before: stash.before as Prisma.InputJsonValue } : {}),
          ...(after ? { after: after as Prisma.InputJsonValue } : {}),
        });
        } finally {
          await releaseGuardClient(stash?.guardClient ?? null);
        }
      }),
    }],
  },
};

/**
 * Database hooks mirroring production `databaseHooks` (exported so tests can
 * attach the exact wiring to a test instance). The create hook is the
 * incumbent sign-up rule; update/delete carry the ADR guards as backstops
 * behind the disabled set-role path and the before-hook smuggle rejection.
 */
export const sbhsDatabaseHooks = {
  user: {
    create: {
      before: async (user: Record<string, unknown>, ctx: { path?: string } | null) => {
        if (ctx?.path === "/admin/create-user") {
          // Backstop behind the plugin before-hook: admin-API creation is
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
