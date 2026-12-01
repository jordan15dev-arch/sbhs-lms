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
 * Placeholder for the teacher dashboard — course authoring lands in a later
 * iteration (see scripts/seed.ts for the course shape it will build on).
 */
export default function TeacherDashboardPage() {
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Manage courses</CardTitle>
        <CardDescription>
          Create courses, add content, and review your students.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Course management is coming in the next iteration.
      </CardContent>
    </Card>
  );
}
