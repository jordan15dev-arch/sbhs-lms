import Link from "next/link";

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
 * Placeholder for admin-only accounts — /admin is where they actually work.
 * A real admin overview can replace this later.
 */
export default function AdminDashboardPage() {
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Platform administration</CardTitle>
        <CardDescription>
          Manage users, roles, and access from the admin panel.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Link
          className="text-sm underline underline-offset-4"
          href="/admin/users"
        >
          Open admin panel
        </Link>
      </CardContent>
    </Card>
  );
}
