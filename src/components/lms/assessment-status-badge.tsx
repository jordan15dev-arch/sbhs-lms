import { Badge } from "@/components/ui/badge";
import {
  DISPLAY_STATUS_BADGE,
  displayStatusLabel,
  type DisplayStatus
} from "@/lib/lms/assessment-status";

/** Badge carrying the derived display status, never the stored enum. */
export function AssessmentStatusBadge({ status }: { status: DisplayStatus }) {
  const variant = DISPLAY_STATUS_BADGE[status];
  return (
    <Badge
      variant={variant}
      // Destructive red at 12px on /10 tint is 4.0:1 in light mode (axe);
      // darken the light-mode text, keep the bright dark-mode token.
      className={variant === "destructive" ? "text-[#B91C1C] dark:text-destructive" : undefined}
    >
      {displayStatusLabel(status)}
    </Badge>
  );
}
