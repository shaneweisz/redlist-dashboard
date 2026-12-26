/**
 * The search box's dropdown as one list: which rows, in what order, and which one
 * Enter takes until another is chosen (components/SpeciesSearchBar).
 *
 * The order depends on the query, never on which request answers first:
 *
 * - The query starts a species' or taxon's name: taxa, Specialist Groups, species,
 *   assessors, assessment text. All of these come from small static files.
 * - It starts none (an assessor, an institution, an old name): Specialist Groups,
 *   assessors, the species it is another name of, assessment text.
 *
 * The exception is a lookup still out after a second (a small file stalled, or failed and
 * left it to the route, ~20 s cold): what it finds goes under the rows then showing,
 * rather than hold back or move them.
 */
import type { SearchResult, TaxonSuggestion } from "@/lib/data/species-duckdb";
import type { PersonSuggestion } from "./people-search";

/** One row. Each kind has its heading; the arrow keys run over them all as one list. */
export type Item =
  | { kind: "taxon"; t: TaxonSuggestion }
  | { kind: "group"; id: string; name: string }
  | { kind: "species"; r: SearchResult }
  | { kind: "person"; p: PersonSuggestion }
  | { kind: "text"; q: string };

/** Species shown when other kinds of suggestion share the dropdown: enough to choose from, few enough that the rest stay in view. */
const SPECIES_WITH_OTHERS = 5;

export type PeopleAt = "place" | "pending" | "afterText" | "end";

export function arrangeItems(found: {
  /** The query starts a species' or taxon's name. */
  startsName: boolean;
  /** Taxa and species came, or are still to come, after the rest was shown. */
  speciesLate: boolean;
  taxa: TaxonSuggestion[];
  groups: { id: string; name: string }[];
  species: SearchResult[];
  people: PersonSuggestion[];
  /**
   * Where people go: in their place, or, too late for it, under the assessment-text row
   * (late taxa and species still to come) or at the end. "pending" is late and not in yet.
   */
  peopleAt: PeopleAt;
  /** What the assessment-text row would search for; null for no row. */
  text: string | null;
}): Item[] {
  const { startsName } = found;
  // Late people count before they come, or the species list would shrink when they do.
  const alone = found.taxa.length + found.groups.length + found.people.length === 0 && found.peopleAt === "place";
  const taxa = found.taxa.map((t): Item => ({ kind: "taxon", t }));
  const groups = found.groups.map((g): Item => ({ kind: "group", id: g.id, name: g.name }));
  const species = found.species.slice(0, alone ? undefined : SPECIES_WITH_OTHERS).map((r): Item => ({ kind: "species", r }));
  const people = found.people.map((p): Item => ({ kind: "person", p }));
  const text: Item[] = found.text ? [{ kind: "text", q: found.text }] : [];
  const at = (where: PeopleAt) => (found.peopleAt === where ? people : []);
  const items = startsName
    ? [...taxa, ...groups, ...species, ...at("place"), ...text, ...at("afterText"), ...at("end")]
    : found.speciesLate
      ? [...groups, ...at("place"), ...text, ...at("afterText"), ...taxa, ...species, ...at("end")]
      : [...groups, ...at("place"), ...taxa, ...species, ...text, ...at("afterText"), ...at("end")];
  // One row each: a species with no key can be found under two of its names.
  const seen = new Set<string>();
  return items.filter((it) => {
    const key = itemKey(it);
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * Whether an answer from the route holds a name the query starts, or a word of one, as
 * the shards index them ("leo" finds Panthera leo, "fox" Red fox). A synonym is not one.
 */
export function startsAName(query: string, found: { results: SearchResult[]; taxa: TaxonSuggestion[] }): boolean {
  const q = query.toLowerCase();
  const starts = (name: string | null | undefined) => !!name && ` ${name.toLowerCase().replace(/[-(]/g, " ")}`.includes(` ${q.replace(/[-(]/g, " ")}`);
  return (
    found.results.some((r) => starts(r.scientific_name) || starts(r.common_name) || starts(r.matched_common_name)) ||
    found.taxa.some((t) => starts(t.name) || starts(t.common_name))
  );
}

/** Which row an item is, whatever its place in the list. */
export function itemKey(item: Item): string {
  switch (item.kind) {
    case "taxon": return `taxon-${item.t.rank}-${item.t.taxon}`;
    case "group": return `group-${item.id}`;
    case "species": return `species-${item.r.species_key ?? item.r.scientific_name}-${item.r.taxon_group}`;
    case "person": return `person-${item.p.name}`;
    case "text": return "text";
  }
}

/**
 * The highlighted row, the one Enter takes: the chosen one while it is listed, else the
 * first match. The assessment-text row is offered for any query, so it is the default
 * only once nothing else can come; -1 until then.
 *
 * `names` is where the taxa and species the query starts are: "ordered", in their place
 * (or it starts none); "late", listed after the rest though they are what it asks for, so
 * the first of them is the default; "unknown", still to be learnt, so there is no
 * default: an assessor is not what "panthera" is for.
 */
export function highlightedIndex(items: Item[], chosen: string | null, morePending: boolean, names: "ordered" | "late" | "unknown"): number {
  const at = chosen === null ? -1 : items.findIndex((it) => itemKey(it) === chosen);
  if (at >= 0) return at;
  if (names === "unknown") return -1;
  const name = names === "late" ? items.findIndex((it) => it.kind === "taxon" || it.kind === "species") : -1;
  if (name >= 0) return name;
  const match = items.findIndex((it) => it.kind !== "text");
  if (match >= 0) return match;
  return morePending ? -1 : items.length - 1;
}
