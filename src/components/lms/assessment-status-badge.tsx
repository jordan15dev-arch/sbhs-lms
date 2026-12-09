import { Badge } from "@/components/ui/badge";
import {
  DISPLAY_STATUS_BADGE,
  displayStatusLabel,
  type DisplayStatus
} from "@/lib/lms/assessment-status";

/** Badge carrying the derived display status, never the stored enum. */
export function AssessmentStatusBadge({ status }: { status: DisplayStatus }) {
  return (
    <Badge variant={DISPLAY_STATUS_BADGE[status]}>
      {displayStatusLabel(status)}
    </Badge>
  );
}
