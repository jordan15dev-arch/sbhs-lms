import { ensureSessionServer } from "@better-auth-ui/core/server";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { GraduationCapIcon, SchoolIcon } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { auth } from "@/server/auth/auth";
import { getQueryClient } from "@/lib/query-client";

import { academicRoles, onboardingGate } from "@/lib/roles";
import { prisma } from "@/server/db/prisma";
import { chooseRole, resendVerification } from "./actions";

export const metadata = { title: "Choose Your Role" };

// Reads the session cookie, so this route can't be prerendered into the
// static shell — let it block and render per request instead.
export const instant = false;

export default async function OnboardingRolePage({ searchParams }: PageProps<"/onboarding/role">) {
  // The session check reads the clock (token expiry), which is unstable
  // during prerendering — stop the static shell here.
  await connection();

  const queryClient = getQueryClient();

  const session = await ensureSessionServer(queryClient, auth, {
    headers: await headers()
  });

  if (!session) {
    redirect("/auth/sign-in?redirectTo=/onboarding/role");
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });
  if (academicRoles(user).length) {
    redirect("/home");
  }
  if (!user.emailVerified) {
    const { sent } = await searchParams;
    return <form action={resendVerification} className="space-y-3 p-6">
      <h1>Verify your email to continue</h1>
      <p>{sent ? "Check your inbox for the verification link." : user.email}</p>
      <Button type="submit">Send verification link</Button>
    </form>;
  }
  if (user.banned && (!user.banExpires || user.banExpires > new Date())) return <p>Account suspended.</p>;
  const gate = onboardingGate(user);
  if (gate.parked === "PENDING") return <div className="space-y-3 p-6">
    <p>Teacher access is awaiting administrator approval.</p>
    <Link href="/auth/sign-out" className="underline">Sign out</Link>
  </div>;

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="flex w-full max-w-2xl flex-col items-center gap-6 my-auto p-4 md:p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 className="text-2xl font-semibold">How will you use the LMS?</h1>
          <p className="text-muted-foreground">
            Student subject enrollment and teacher access require administrator approval.
          </p>
          {user.teacherReview === "REJECTED" ? (
            <p className="text-muted-foreground">
              Your teacher request was not approved. You can request teacher approval again or continue as a student.
            </p>
          ) : null}
        </div>

        <form action={chooseRole} className="grid w-full gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <GraduationCapIcon className="size-6 text-muted-foreground" />
              <CardTitle>I&apos;m a Teacher</CardTitle>
              <CardDescription>
                Create and manage subjects, and track your students.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full"
                name="role"
                type="submit"
                value="teacher"
              >
                Request teacher approval
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SchoolIcon className="size-6 text-muted-foreground" />
              <CardTitle>I&apos;m a Student</CardTitle>
              <CardDescription>
                Enroll in subjects and follow your learning progress.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full"
                name="role"
                type="submit"
                value="student"
              >
                Continue as student
              </Button>
            </CardContent>
          </Card>
        </form>
      </div>
    </HydrationBoundary>
  );
}
