"use server";

import { Prisma, type ComponentKind } from "@/generated/prisma/client";
import { isImpersonatedSession, requireSession } from "./access";
import { failure, OK } from "./action-result";
import { revalidateDashboard } from "./assessment-mutations";
import { changeCurriculum, CurriculumError, type CurriculumChange } from "./curriculum";
import { SubjectAccessError, TermFinalizedError } from "./term-write";

export async function configureCurriculum(_: unknown, form: FormData) {
  const auth = await requireSession(["teacher"]);
  if (!auth.ok) return failure("Subject manager access required.");
  const action = form.get("action");
  let change: CurriculumChange;
  if (action === "map") {
    change = { action, moduleId: String(form.get("moduleId")), kind: form.get("kind") as ComponentKind,
      target: String(form.get("target")), required: form.has("required"), published: form.has("published") };
  } else if (action === "schedule") {
    const raw = form.get("opensAt");
    if (typeof raw !== "string" || (raw && !raw.endsWith("Z"))) return failure("Invalid opening time.");
    change = { action, opensAt: raw ? new Date(raw) : null };
  } else if (action === "confirm" || action === "withdraw" || action === "designate") {
    change = { action };
  } else return failure("Unknown curriculum change.");
  try {
    await changeCurriculum(String(form.get("termId")), auth.data.user.id, Number(form.get("revision")), change, isImpersonatedSession(auth.data));
  } catch (error) {
    if (error instanceof CurriculumError || error instanceof SubjectAccessError || error instanceof TermFinalizedError) return failure(error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return failure("This content is already mapped to a slot.");
    return failure("Could not change the curriculum.");
  }
  revalidateDashboard();
  return OK;
}
