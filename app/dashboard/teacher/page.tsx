import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";

// Renders under the session-gated /dashboard layout, which redirects when
// signed out — opt out of instant-navigation validation like its siblings.
export const instant = false;

/**
 * Placeholder for the teacher dashboard — subject authoring lands in a later
 * iteration (see scripts/seed.ts for the subject shape it will build on).
 */
export default function TeacherDashboardPage() {
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Manage subjects</CardTitle>
        <CardDescription>
          Create subjects, add content, and review your students.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Subject management is coming in the next iteration.
      </CardContent>
    </Card>
  );
}
