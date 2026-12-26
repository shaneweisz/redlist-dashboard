/**
 * The eight display groups the dashboard's taxon picker offers, and the Red
 * List categories' names, colours and order.
 *
 * Each group has:
 * - id: Unique identifier used in API routes and URLs
 * - name: Display name
 * - color: Theme color for UI elements
 *
 * Described-species estimates are not here: they are on the taxonomy tree's
 * nodes (taxonomy-groups.ts, taxonomy-tree.ts), which is what the summary table
 * reads. GBIF keys are deliberately NOT here either. They live in the generated
 * src/config/gbif-taxon-keys.json, derived from the Red List group definitions in
 * scripts/lib/taxa.ts, and are read via gbifTaxonKeysForGroup(). A second copy in
 * this file went stale when the pipeline moved to Catalogue of Life and silently
 * emptied the world map's occurrence layer.
 */

export interface TaxonConfig {
  id: string;
  name: string;
  color: string;
}

export const TAXA: TaxonConfig[] = [
  {
    id: "all",
    name: "All Species",
    color: "#dc2626", // red-600
  },
  {
    id: "mammals",
    name: "Mammals",
    color: "#f97316", // orange-500
  },
  {
    id: "birds",
    name: "Birds",
    color: "#3b82f6", // blue-500
  },
  {
    id: "reptiles",
    name: "Reptiles",
    color: "#84cc16", // lime-500
  },
  {
    id: "amphibians",
    name: "Amphibians",
    color: "#14b8a6", // teal-500
  },
  {
    id: "fishes",
    name: "Fishes",
    color: "#06b6d4", // cyan-500
  },
  {
    id: "invertebrates",
    name: "Invertebrates",
    color: "#78716c", // stone-500
  },
  {
    id: "plantae",
    name: "Plants",
    color: "#22c55e", // green-500
  },
  {
    id: "fungi",
    name: "Fungi & Protists",
    color: "#d97706", // amber-600
  },
];

// Map for quick lookup by ID
export const TAXA_BY_ID: Record<string, TaxonConfig> = Object.fromEntries(
  TAXA.map((t) => [t.id, t])
);

// IUCN category colors (shared across all taxa)
export const CATEGORY_COLORS: Record<string, string> = {
  EX: "#000000",
  EW: "#542344",
  CR: "#d81e05",
  EN: "#fc7f3f",
  VU: "#f9e814",
  NT: "#cce226",
  LC: "#60c659",
  DD: "#6b7280",
  NE: "#a3a3a3",
  // Regional assessments only (lib/region-scope.ts): Regionally Extinct (gone
  // from the region, extant elsewhere) and Not Applicable (not assessed in the
  // region: a vagrant, a recent introduction). Global data never has them.
  RE: "#6b2142",
  NA: "#d4d4d8",
  // Pre-1994 Red Data Book category: a catch-all "Threatened" verdict, predating
  // the CR/EN/VU split — not equivalent to any single modern category, so left
  // un-normalized (see normalizeCategory below) with its own color rather than
  // folded into one of them.
  T: "#ea580c",
  // The 1994 criteria's "Lower Risk" subdivisions, still the latest category of
  // species not reassessed since 2001: muted, so none reads as a modern one.
  "LR/cd": "#cbb26a",
  "LR/nt": "#a9b56b",
  "LR/lc": "#86a983",
};

/**
 * A category's colour for text on its own tint or on the page. Some can't be
 * read there: the pale ones (EN, VU, NT, LC) on white, the dark ones (EX, EW,
 * RE, CR, DD) on black. globals.css has a shade that can, for each theme
 * (--category-ink-*, a "/" in the code as "-"); the rest are as they are.
 */
export const categoryInk = (category: string): string =>
  `var(--category-ink-${category.replace("/", "-")}, ${CATEGORY_COLORS[category] ?? CATEGORY_COLORS.NE})`;

/** Text on a category's solid colour: dark on the pale ones, white on the rest. */
export const textOnCategory = (category: string): string =>
  ["VU", "NT", "LC", "NE", "LR/cd", "LR/nt", "LR/lc"].includes(category) ? "#18181b" : "#ffffff";

// Category order for sorting (most threatened first)
export const CATEGORY_ORDER: Record<string, number> = {
  EX: 0,
  EW: 1,
  RE: 1.5,
  CR: 2,
  EN: 3,
  VU: 4,
  "LR/cd": 4.5,
  NT: 5,
  "LR/nt": 5.5,
  LC: 6,
  "LR/lc": 6.5,
  DD: 7,
  NE: 8,
  NA: 9,
};

// IUCN "Threatened" categories: Critically Endangered, Endangered, Vulnerable
export const THREATENED_CATEGORIES = ["CR", "EN", "VU"] as const;

// Category full names
export const CATEGORY_NAMES: Record<string, string> = {
  EX: "Extinct",
  EW: "Extinct in the Wild",
  CR: "Critically Endangered",
  EN: "Endangered",
  VU: "Vulnerable",
  NT: "Near Threatened",
  LC: "Least Concern",
  DD: "Data Deficient",
  NE: "Not Evaluated",
  RE: "Regionally Extinct",
  NA: "Not Applicable",
  T: "Threatened (pre-1994 category)",
  "LR/cd": "Lower Risk/conservation dependent",
  "LR/nt": "Lower Risk/near threatened",
  "LR/lc": "Lower Risk/least concern",
};

// Older/historical Red List assessments sometimes use legacy category codes
// (pre-1994 system letters, or the old "LR/xx" Lower Risk subdivisions) —
// normalize those to their modern equivalent so callers can key straight
// into CATEGORY_COLORS/CATEGORY_NAMES above.
export function normalizeCategory(code: string): string {
  if (code.startsWith("LR/")) {
    const sub = code.split("/")[1];
    if (sub === "lc") return "LC";
    if (sub === "nt") return "NT";
    if (sub === "cd") return "VU"; // Conservation Dependent -> treat as VU-adjacent
    return code;
  }
  if (code === "V") return "VU";
  if (code === "E") return "EN";
  if (code === "R") return "VU";
  return code;
}

/** The names of codes the Red List no longer uses, and of its non-listings, for showing an old assessment as it was. */
const LEGACY_CATEGORY_NAMES: Record<string, string> = {
  Ex: "Extinct",
  E: "Endangered",
  V: "Vulnerable",
  R: "Rare",
  I: "Indeterminate",
  K: "Insufficiently Known",
  nt: "Not Threatened",
  NR: "Not Recognized",
  "Ex?": "Possibly Extinct",
  "Ex/E": "Extinct/Endangered",
};

/** A category's name as it was given: an old code's own name, not its modern equivalent's. */
export function categoryName(code: string): string {
  return LEGACY_CATEGORY_NAMES[code] ?? CATEGORY_NAMES[code] ?? code;
}
