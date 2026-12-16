export function subjectStatusLabel(
  percent: number,
): "Not started" | "In progress" | "Term complete" {
  if (percent <= 0) return "Not started";
  if (percent >= 100) return "Term complete";
  return "In progress";
}
