import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import {
  assertDeletable, changeUserRole, createAdminSubject, deleteBlockers,
  reassignSubjectTeacher, setSubjectPublished, updateAdminUserProfile,
} from "@/lib/lms/admin-domain";
import { reviewAccess } from "@/lib/lms/access-review";

test("audited admin domain: role guards, subjects, guarded delete", async () => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 0, maxConnections: 10 });
  await server.start();
  // This test file runs in its own Node test process. Never use the configured database.
  process.env.DATABASE_URL = `postgresql://postgres@${server.getServerConn()}/postgres`;
  const { prisma } = await import("@/server/db/prisma");
  try {
    const directory = "prisma/migrations";
    const migrations = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    for (const migration of migrations) {
      await db.exec(await readFile(`${directory}/${migration}/migration.sql`, "utf8"));
    }
    const user = (id: string, role: string | null, teacherReview: "APPROVED" | null = null) =>
      prisma.user.create({ data: { id, name: id, email: `${id}@example.org`, emailVerified: true, role, teacherReview } });
    await user("a1", "admin");
    await user("a2", "admin");
    const self = { targetId: "a1", expectedRole: "admin" };
    await assert.rejects(changeUserRole(prisma, "a1", { ...self, role: "student" }), /own role/);
    await assert.rejects(updateAdminUserProfile(prisma, "a1", {
      ...self, name: "Denied", desiredRole: "teacher",
    }), /own role/);
    await assert.rejects(updateAdminUserProfile(prisma, "a1", {
      ...self, name: "Denied", banned: true,
    } as never), /Unknown profile field/);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "a1" } })).name, "a1");
    assert.equal(await prisma.auditEvent.count(), 0);
    await assert.rejects(updateAdminUserProfile(prisma, "a1", {
      ...self, name: "Denied", additionalFields: { teacherReview: "APPROVED" },
    } as never), /Unknown profile field/);
    await prisma.user.update({ where: { id: "a2" }, data: { teacherReview: "PENDING" } });
    await assert.rejects(reviewAccess(prisma, "a2", {
      kind: "teacher", id: "a2", decision: "APPROVED", expected: "PENDING", reason: null,
    }), /own role/);
    await user("t1", "teacher", "APPROVED");
    await user("t2", "teacher", "APPROVED");
    await user("s1", "student");
    await user("s2", "student");
    await user("s3", "student");
    const applicant = await user("verification-applicant", "student");
    await prisma.user.update({ where: { id: applicant.id }, data: { emailVerified: false, teacherReview: "PENDING" } });
    await updateAdminUserProfile(prisma, "a1", { targetId: applicant.id, expectedRole: "student", emailVerified: true });
    const verified = await prisma.user.findUniqueOrThrow({ where: { id: applicant.id } });
    assert.equal(verified.emailVerified, true);
    assert.equal(verified.role, "student");
    assert.equal(verified.teacherReview, "PENDING");
    const verification = await prisma.auditEvent.findFirstOrThrow({ where: { targetId: applicant.id, action: "USER_UPDATED" } });
    assert.deepEqual(verification.before, { emailVerified: false });
    assert.deepEqual(verification.after, { emailVerified: true });
    await user("s4", "student");
    await prisma.subjectDefinition.create({
      data: { id: "def-shared", title: "Math", gradeLevel: { connect: { code: "GRADE_10" } } }
    });
    await prisma.subject.create({ data: { id: "sub1", title: "Math", teacherId: "t1", published: true, subjectDefinitionId: "def-shared" } });
    const term = await prisma.subjectTerm.create({ data: { id: "pre1", subjectId: "sub1", term: "PRELIM" } });
    const assessment = await prisma.assessment.create({ data: {
      id: "act1", subjectTermId: term.id, scope: "TERM", type: "EXAM", title: "Quiz", maxScore: 10, position: 1,
    } });
    await prisma.submission.create({ data: { id: "won1", assessmentId: assessment.id, studentId: "s1", content: "answer", status: "SUBMITTED" } });
    await prisma.termGrade.create({ data: { id: "gr1", subjectTermId: term.id, studentId: "s1", finalGrade: 90, weights: {}, finalizedAt: new Date() } });
    const enrollment = await prisma.enrollment.create({ data: { id: "en1", studentId: "s1", subjectId: "sub1", reviewStatus: "APPROVED" } });
    await prisma.enrollment.create({ data: { id: "en3", studentId: "s3", subjectId: "sub1", reviewStatus: "PENDING" } });
    const mod = await prisma.module.create({ data: { id: "mod1", title: "M1", position: 1, term: "PRELIM", subjectId: "sub1" } });
    const lesson = await prisma.lesson.create({ data: { id: "les1", title: "L1", position: 1, moduleId: mod.id } });
    await prisma.lessonProgress.create({ data: { enrollmentId: enrollment.id, lessonId: lesson.id } });

    // Guarded-delete blocker matrix (OPEN-4).
    assert.ok((await deleteBlockers(prisma, "t1")).some(b => /subject/.test(b)));
    const s1Blockers = await deleteBlockers(prisma, "s1");
    assert.ok(s1Blockers.some(b => /submission/.test(b)), s1Blockers.join("; "));
    assert.ok(s1Blockers.some(b => /grade/.test(b)), s1Blockers.join("; "));
    assert.ok(s1Blockers.some(b => /progress/.test(b)), s1Blockers.join("; "));
    assert.deepEqual(await deleteBlockers(prisma, "s3"), []); // bare PENDING enrollment does not block
    assert.deepEqual(await deleteBlockers(prisma, "s4"), []);
    await assert.rejects(assertDeletable(prisma, "s1"), /cannot be deleted/);

    // Reassign-subjects-first.
    await assert.rejects(
      changeUserRole(prisma, "a1", { targetId: "t1", role: "student", expectedRole: "teacher" }),
      /Reassign subjects first/);
    await assert.rejects(
      changeUserRole(prisma, "s4", { targetId: "s2", role: "teacher", expectedRole: "student" }),
      /Administrator/);
    const reassigned = await reassignSubjectTeacher(prisma, "a1", { subjectId: "sub1", teacherId: "t2" });
    assert.equal(reassigned.teacherId, "t2");
    assert.ok(await prisma.auditEvent.findFirst({ where: { action: "SUBJECT_TEACHER_REASSIGNED", subjectId: "sub1" } }));
    await changeUserRole(prisma, "a1", { targetId: "t1", role: "student", expectedRole: "teacher" });
    const t1After = await prisma.user.findUniqueOrThrow({ where: { id: "t1" } });
    assert.equal(t1After.role, "student");
    assert.equal(t1After.teacherReview, null);

    // Audited role grant to teacher sets the approval gate in the same tx.
    await changeUserRole(prisma, "a1", { targetId: "s2", role: "teacher", expectedRole: "student", reason: "Hired" });
    const s2After = await prisma.user.findUniqueOrThrow({ where: { id: "s2" } });
    assert.equal(s2After.role, "teacher");
    assert.equal(s2After.teacherReview, "APPROVED");
    const roleAudit = await prisma.auditEvent.findFirstOrThrow({ where: { action: "ROLE_CHANGED", targetId: "s2" } });
    assert.equal(roleAudit.actorId, "a1");
    assert.equal(roleAudit.reason, "Hired");
    assert.deepEqual(roleAudit.before, { role: "student", teacherReview: null });
    assert.deepEqual(roleAudit.after, { role: "teacher", teacherReview: "APPROVED" });
    await assert.rejects(
      changeUserRole(prisma, "a1", { targetId: "s2", role: "student", expectedRole: "student" }),
      /changed/);

    // Offering creation from a definition (draft minimal) + publish toggle.
    await prisma.subjectDefinition.create({
      data: { id: "def-filipino", title: "Filipino", description: "Wika", gradeLevel: { connect: { code: "GRADE_9" } } }
    });
    const created = await createAdminSubject(prisma, "a1", {
      subjectDefinitionId: "def-filipino", teacherId: "t2",
    });
    assert.equal(created.title, "Filipino");
    assert.equal(created.published, false);
    assert.equal(created.juniorHighWorkflow, false);
    assert.equal(
      (await prisma.subjectDefinition.findUniqueOrThrow({
        where: { id: created.subjectDefinitionId }, include: { gradeLevel: true }
      })).gradeLevel.code,
      "GRADE_9");
    assert.ok(await prisma.auditEvent.findFirst({ where: { action: "SUBJECT_CREATED", subjectId: created.id } }));
    await assert.rejects(createAdminSubject(prisma, "a1", {
      subjectDefinitionId: "def-filipino", teacherId: "s4",
    }), /approved teacher/);
    await assert.rejects(createAdminSubject(prisma, "a1", {
      subjectDefinitionId: "def-missing", teacherId: "t2",
    }), /found/);
    await setSubjectPublished(prisma, "a1", { subjectId: created.id, published: true });
    const pubAuditCount = await prisma.auditEvent.count({ where: { action: "SUBJECT_PUBLISHED" } });
    assert.equal(pubAuditCount, 1);
    await setSubjectPublished(prisma, "a1", { subjectId: created.id, published: true });
    assert.equal(await prisma.auditEvent.count({ where: { action: "SUBJECT_PUBLISHED" } }), 1); // no-op, no audit

    // Last-active-admin guard (last: it consumes the second admin).
    await changeUserRole(prisma, "a1", { targetId: "a2", role: "student", expectedRole: "admin" });
    await assert.rejects(updateAdminUserProfile(prisma, "a1", { ...self, emailVerified: false }), /last active administrator/);
    await assert.rejects(
      changeUserRole(prisma, "a1", { targetId: "a1", role: "student", expectedRole: "admin" }),
      /last active administrator/);

    // Teacher approval must not demote the last active administrator either:
    // allowed while another admin remains, refused when sole is the only one.
    await prisma.user.create({ data: {
      id: "sole", name: "sole", email: "sole@example.org", emailVerified: true,
      role: "admin", teacherReview: "PENDING",
    } });
    await reviewAccess(prisma, "a1", {
      kind: "teacher", id: "sole", expected: "PENDING", decision: "APPROVED", reason: null,
    });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "sole" } })).role, "teacher");
    await prisma.user.create({ data: {
      id: "sole2", name: "sole2", email: "sole2@example.org", emailVerified: true,
      role: "admin", teacherReview: "PENDING",
    } });
    await prisma.user.update({ where: { id: "a1" }, data: { banned: true } });
    await assert.rejects(
      reviewAccess(prisma, "sole2", {
        kind: "teacher", id: "sole2", expected: "PENDING", decision: "APPROVED", reason: null,
      }),
      /last active administrator/);

    // Combined profile+role save is atomic (F1). Actor sole2 is the only
    // active administrator at this point (a1 banned above, a2 demoted).
    const totalAudits = () => prisma.auditEvent.count();
    const auditsFor = (action: string, targetId: string) =>
      prisma.auditEvent.count({ where: { action: action as never, targetId } });
    let before = await totalAudits();

    // Success: profile + role + both audits commit together.
    const saved = await updateAdminUserProfile(prisma, "sole2", {
      targetId: "s4", expectedRole: "student", desiredRole: "teacher",
      name: "Renamed Four", email: "renamed4@example.org",
      additionalFields: { displayUsername: "Renamed Four" },
    });
    assert.deepEqual(saved, { profileChanged: true, roleChanged: true });
    const s4 = await prisma.user.findUniqueOrThrow({ where: { id: "s4" } });
    assert.equal(s4.role, "teacher");
    assert.equal(s4.teacherReview, "APPROVED");
    assert.equal(s4.name, "Renamed Four");
    assert.equal(s4.email, "renamed4@example.org");
    assert.equal(s4.displayUsername, "Renamed Four");
    assert.equal(await auditsFor("ROLE_CHANGED", "s4"), 1);
    const upd = await prisma.auditEvent.findFirstOrThrow({ where: { action: "USER_UPDATED", targetId: "s4" } });
    assert.deepEqual(upd.before, { name: "s4", email: "s4@example.org", displayUsername: null });
    assert.deepEqual(upd.after, { name: "Renamed Four", email: "renamed4@example.org", displayUsername: "Renamed Four" });

    // Role guard failure (reassign-first) rolls back the profile change.
    before = await totalAudits();
    await assert.rejects(
      updateAdminUserProfile(prisma, "sole2", {
        targetId: "t2", expectedRole: "teacher", desiredRole: "student", name: "Should Not Stick",
      }),
      /Reassign subjects first/);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "t2" } })).name, "t2");
    assert.equal(await totalAudits(), before);

    // Last-admin guard rolls back the profile change too.
    await assert.rejects(
      updateAdminUserProfile(prisma, "sole2", {
        targetId: "sole2", expectedRole: "admin", desiredRole: "student", name: "Should Not Stick",
      }),
      /last active administrator/);
    const sole2After = await prisma.user.findUniqueOrThrow({ where: { id: "sole2" } });
    assert.equal(sole2After.name, "sole2");
    assert.equal(sole2After.role, "admin");
    assert.equal(await totalAudits(), before);

    // Profile failure (duplicate email) rolls back the role change + audits.
    await assert.rejects(
      updateAdminUserProfile(prisma, "sole2", {
        targetId: "s3", expectedRole: "student", desiredRole: "teacher", email: "t2@example.org",
      }));
    const s3AfterDup = await prisma.user.findUniqueOrThrow({ where: { id: "s3" } });
    assert.equal(s3AfterDup.role, "student");
    assert.equal(s3AfterDup.teacherReview, null);
    assert.equal(await totalAudits(), before);

    // No-op save writes no audit events.
    const noop = await updateAdminUserProfile(prisma, "sole2", {
      targetId: "s3", expectedRole: "student", name: "s3", email: "s3@example.org",
    });
    assert.deepEqual(noop, { profileChanged: false, roleChanged: false });
    assert.equal(await totalAudits(), before);

    // Stale expected-role rejects the whole save, profile included.
    await assert.rejects(
      updateAdminUserProfile(prisma, "sole2", {
        targetId: "s3", expectedRole: "admin", desiredRole: "teacher", name: "Stale Name",
      }),
      /changed/);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "s3" } })).name, "s3");
    assert.equal(await totalAudits(), before);

    // Non-admin actor cannot save through the combined path either.
    await assert.rejects(
      updateAdminUserProfile(prisma, "s3", {
        targetId: "s3", expectedRole: "student", desiredRole: "teacher", name: "Self Promote",
      }),
      /Administrator/);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: "s3" } })).role, "student");

    // Audit-write failure rolls back the complete operation.
    const failingDb = new Proxy(prisma, {
      get(t, p) {
        if (p === "$transaction") {
          return (fn: (tx: never) => Promise<unknown>, opts?: unknown) =>
            t.$transaction(async tx => fn(new Proxy(tx, {
              get(t2, p2) {
                if (p2 === "auditEvent") {
                  return { create: async () => { throw new Error("audit boom"); } };
                }
                const v = (t2 as unknown as Record<string, unknown>)[p2 as string];
                return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t2) : v;
              },
            }) as never), opts as never);
        }
        const v = (t as unknown as Record<string, unknown>)[p as string];
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
    });
    await assert.rejects(
      updateAdminUserProfile(failingDb as never, "sole2", {
        targetId: "s3", expectedRole: "student", desiredRole: "teacher", name: "Audit Boom",
      }),
      /audit boom/);
    const s3AfterAuditFail = await prisma.user.findUniqueOrThrow({ where: { id: "s3" } });
    assert.equal(s3AfterAuditFail.role, "student");
    assert.equal(s3AfterAuditFail.name, "s3");
    assert.equal(await totalAudits(), before);

    // Concurrent combined saves must not tear profile/role/audit (PGlite
    // multiplexes connections, so this asserts consistency of the final
    // state rather than a winner count; lock contention on real Postgres
    // is covered by the PostgreSQL concurrency suite patterns).
    const results = await Promise.allSettled([
      updateAdminUserProfile(prisma, "sole2", {
        targetId: "s3", expectedRole: "student", desiredRole: "teacher", name: "Concurrent A",
      }),
      updateAdminUserProfile(prisma, "sole2", {
        targetId: "s3", expectedRole: "student", desiredRole: "teacher", name: "Concurrent B",
      }),
    ]);
    assert.ok(results.some(r => r.status === "fulfilled"));
    const s3Final = await prisma.user.findUniqueOrThrow({ where: { id: "s3" } });
    assert.equal(s3Final.role, "teacher");
    assert.equal(s3Final.teacherReview, "APPROVED");
    assert.ok(["Concurrent A", "Concurrent B"].includes(s3Final.name), s3Final.name);
    const roleAudits = await auditsFor("ROLE_CHANGED", "s3");
    assert.ok(roleAudits >= 1 && roleAudits <= 2, `role audits: ${roleAudits}`);
  } finally {
    await prisma.$disconnect();
    await server.stop();
    await db.close();
  }
});

