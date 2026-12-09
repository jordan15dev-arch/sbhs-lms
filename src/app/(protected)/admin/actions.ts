"use server";

import { revalidatePath } from "next/cache";
import { academicPageSession } from "@/lib/lms/access";
import { parseReview, reviewAccess } from "@/lib/lms/access-review";
import { prisma } from "@/server/db/prisma";

export async function decideAccess(form: FormData) {
  const session = await academicPageSession(["admin"]);
  const review = parseReview(form);
  if (!review) throw new Error("Invalid access decision.");
  await reviewAccess(prisma, session.user.id, review);
  revalidatePath("/home", "layout");
}
