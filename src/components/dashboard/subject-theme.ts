import {
  Book,
  BookOpen,
  Calculator,
  FlaskConical,
  Globe2,
  HeartHandshake,
  Languages,
  MonitorSmartphone,
  Palette,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type SubjectTheme = {
  tint: string;
  accent: string;
  Icon: LucideIcon;
};

type ThemeRow = Omit<SubjectTheme, "Icon"> & { Icon: LucideIcon };

const PALETTE: ThemeRow[] = [
  { tint: "#E3EFFC", accent: "#1D5FC4", Icon: Calculator },
  { tint: "#E7F3EF", accent: "#0E7C66", Icon: FlaskConical },
  { tint: "#F1EAFB", accent: "#6D28D9", Icon: BookOpen },
  { tint: "#FDEBEC", accent: "#B4232A", Icon: Languages },
  { tint: "#FDEEEC", accent: "#C81E1E", Icon: Palette },
  { tint: "#E6F4F1", accent: "#0F766E", Icon: Globe2 },
  { tint: "#FEF3DC", accent: "#92580A", Icon: Wrench },
  { tint: "#FFF4E0", accent: "#9A4B00", Icon: HeartHandshake },
];

/**
 * Maps a subject title to its Day Planner tint/accent/icon.
 * Accents are the AA-verified darker hues (accent-on-tint >= 4.5:1).
 * Unknown titles fall back deterministically by index over the palette
 * (tint/accent only; the icon is always the generic Book) so a newly
 * added subject never renders blank or crashes.
 */
export function subjectTheme(title: string, index: number): SubjectTheme {
  const t = title.toLowerCase();

  if (t.includes("math")) return PALETTE[0];
  if (t.includes("science")) return PALETTE[1];
  if (t.includes("english")) return PALETTE[2];
  if (t.includes("filipino")) return PALETTE[3];
  if (t.includes("mapeh")) return PALETTE[4];
  if (t.includes("araling") || t.includes("panlipunan") || t.includes("social")) {
    return PALETTE[5];
  }
  if (t.includes("ict") || t.includes("computer")) {
    return { tint: PALETTE[6].tint, accent: PALETTE[6].accent, Icon: MonitorSmartphone };
  }
  if (t.includes("tle") || t.includes("technical")) return PALETTE[6];
  if (
    t.includes("values") ||
    t.includes("espiritual") ||
    t.includes("edukasyon sa pagpapakatao")
  ) {
    return PALETTE[7];
  }

  const row = PALETTE[Math.abs(index) % PALETTE.length];
  return { tint: row.tint, accent: row.accent, Icon: Book };
}
