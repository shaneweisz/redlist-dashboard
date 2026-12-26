import { CATEGORY_COLORS, categoryInk, categoryName, normalizeCategory } from "@/config/taxa";

/** Dark enough to be hard to read on their own tint in dark mode: white on the colour itself, as in the species list. */
const SOLID = ["EX", "EW", "RE"];

/** A Red List category, in the species list's colours. */
export function CategoryBadge({ code, named = false, className = "px-1.5 py-0.5 text-xs" }: {
  code: string;
  /** The name after the code, for the one badge a view is about. */
  named?: boolean;
  className?: string;
}) {
  const name = categoryName(code);
  // An old code with a colour of its own (LR/nt) keeps it, as in the species list.
  const category = code in CATEGORY_COLORS ? code : normalizeCategory(code);
  const color = CATEGORY_COLORS[category] ?? CATEGORY_COLORS.NE;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded font-semibold ${className}`}
      style={SOLID.includes(category) ? { backgroundColor: color, color: "#fff" } : { backgroundColor: color + "20", color: categoryInk(category) }}
      title={name}
    >
      {code}
      {named && name !== code && <span className="font-medium">{name}</span>}
    </span>
  );
}
