import { CATEGORY_COLORS, categoryName, categoryTextColor, normalizeCategory } from "@/config/taxa";

/** A Red List category on its own colour, the text black or white by which reads on it. */
export function CategoryBadge({ code, named = false, className = "px-1.5 py-0.5 text-xs" }: {
  code: string;
  /** The name after the code, for the one badge a view is about. */
  named?: boolean;
  className?: string;
}) {
  const name = categoryName(code);
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded font-semibold ${className}`}
      style={{ backgroundColor: CATEGORY_COLORS[normalizeCategory(code)] ?? "#6b7280", color: categoryTextColor(code) }}
      title={name}
    >
      {code}
      {named && name !== code && <span className="font-medium">{name}</span>}
    </span>
  );
}
