import type { LucideIcon } from "lucide-react";

export function StatCard({ label, value, hint, icon: Icon }: {
  label: string; value: number | string; hint: string; icon: LucideIcon;
}) {
  return <div className="relative h-full min-h-[140px] rounded-2xl border bg-card p-5 shadow-xs">
    <Icon aria-hidden size={38} className="absolute top-4 right-4 rounded-lg bg-pink-100 p-2 text-blue-700" />
    <p className="pr-10 text-xs text-muted-foreground">{label}</p>
    <p className="mt-4 text-3xl font-bold tabular-nums">{value}</p>
    <p className="mt-4 text-xs text-muted-foreground">{hint}</p>
  </div>;
}
