import type { CSSProperties } from "react";
import { CATEGORY_COLORS, categoryName, normalizeCategory } from "@/config/taxa";

/**
 * A Red List category on a tint of its colour, the text a dark shade of it (a
 * light one in dark mode): the colour itself doesn't read on its tint, yellow
 * least of all.
 */
export function CategoryBadge({ code, named = false, className = "px-1.5 py-0.5 text-xs" }: {
  code: string;
  /** The name after the code, for the one badge a view is about. */
  named?: boolean;
  className?: string;
}) {
  const name = categoryName(code);
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-[color-mix(in_srgb,var(--category)_22%,white)] font-semibold text-[color-mix(in_srgb,var(--category)_40%,black)] dark:bg-[color-mix(in_srgb,var(--category)_30%,#18181b)] dark:text-[color-mix(in_srgb,var(--category)_45%,white)] ${className}`}
      style={{ "--category": CATEGORY_COLORS[normalizeCategory(code)] ?? "#6b7280" } as CSSProperties}
      title={name}
    >
      {code}
      {named && name !== code && <span className="font-medium">{name}</span>}
    </span>
  );
}
