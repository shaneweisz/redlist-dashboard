/**
 * Which list each IUCN group's described species come from (docs/specs/described-lists.md).
 *
 * By default the Catalogue of Life. A group whose Red List Authority follows
 * another list, and whose list we may reuse, takes that list instead: the one
 * IUCN's Table 1a cites for the group, so # Described and the Awaiting 1st
 * Assessment list can be checked against it.
 *
 * Read by the sync (scripts/sync/link/list-species.ts builds the rows, dbt's
 * species/ keeps them) and by the app (the # Described popover names the list).
 */

/** What the app calls a list: its own words, so a new list needs no code to be named. */
interface ListNames {
  name: string;
  /** In a sentence ("Mammal Diversity Database v2.5"). */
  label: string;
  /** In a short label ("not a species in MDD"). */
  abbr: string;
  /** In a heading or title, with its version where it has one ("MDD v2.5"). */
  title: string;
  url: string;
  why: string;
}

/** How a group's described species are found. */
export type DescribedList =
  /** CoL, only the species it takes from one of its sources (a ChecklistBank source key, src/config/col-sources.json),
   *  as CoL's release holds it: `version` is that copy's (a date for a list read live, like MolluscaBase); the sync stops on another. */
  | ({ kind: "col-source"; colSource: string; version: string } & ListNames)
  /** MolluscaBase, matched to the Red List by name like MDD, but read from the rows CoL's release holds for it
   *  (scripts/sync/link/lists/molluscabase.ts): `colSource` is its ChecklistBank source key, `version` the copy CoL holds
   *  (MolluscaBase has no versions, only dated copies); the sync stops on another. */
  | ({ kind: "molluscabase"; colSource: string; version: string; /** The copy's date. */ issued: string;
      /** A species' page, `{id}` its id in the list (its AphiaID). */ speciesUrl: string } & ListNames)
  /** The Red List's own assessments are the list: every species on it is assessed.
   *  `checklist`: the list as its authority publishes it, with the subspecies and synonyms it files under each species;
   *  the sync reads those to count a CoL species the list holds as a subspecies. Saved by hand (scripts/sync/inputs/birdlife.ts). */
  | ({ kind: "redlist"; checklist?: { name: string; version: string; /** Its release month. */ issued: string; file: string; url: string;
      /** Species in it: the sync stops on any other count. */ species: number } } & ListNames)
  /** The Mammal Diversity Database, a release pinned by its Zenodo record. */
  | ({ kind: "mdd"; version: string; /** Its release date (the Zenodo record's). */ issued: string; zenodoRecord: string; doi: string; speciesFile: string; synonymsFile: string;
      /** A species' page, `{id}` its id in the list. */ speciesUrl: string;
      /** Species in the release (its species file's name says so): the sync stops on any other count. */ species: number } & ListNames)
  /** The Reptile Database, a release pinned by its checklist's file (scripts/sync/inputs/reptiledb.ts). */
  | ({ kind: "reptiledb"; /** The release, by its month ("2026-10"). */ version: string; /** Its checklist's date. */ issued: string;
      /** Where its files are, and the release's checklist there. */ dataUrl: string; checklistFile: string;
      /** The newest synonyms file, which may be an earlier release's, and the release it is of. */ synonymsFile: string; synonymsVersion: string;
      /** A species' page: `{genus}` and `{epithet}` its name's (the site has no page by id). */ speciesUrl: string;
      /** Species in the release (the site's count): the sync stops on any other. */ species: number } & ListNames)
  /** Kew's World Checklist of Vascular Plants: the release Kew serves, pinned by its date (scripts/sync/inputs/wcvp.ts). */
  | ({ kind: "wcvp"; /** The release's date (the served file's Last-Modified day): the sync stops on another. */ issued: string;
      /** Kew's current release, which has no version in its address. */ zipUrl: string;
      /** A species' page, `{id}` its id in the list (its POWO id). */ speciesUrl: string } & ListNames);

/** One list for the three groups of vascular plants. */
const WCVP: DescribedList = {
  kind: "wcvp",
  name: "World Checklist of Vascular Plants",
  label: "the World Checklist of Vascular Plants of 2026-06-04 (Kew)",
  abbr: "WCVP",
  title: "WCVP 2026-06-04",
  issued: "2026-06-04",
  zipUrl: "https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip",
  url: "https://powo.science.kew.org/about-wcvp",
  speciesUrl: "https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:{id}",
  why: "the Red List's taxonomic reference for vascular plants",
};

export const DESCRIBED_LISTS: Record<string, DescribedList> = {
  mammals: {
    kind: "mdd",
    name: "Mammal Diversity Database",
    label: "Mammal Diversity Database v2.5",
    abbr: "MDD",
    title: "MDD v2.5",
    version: "2.5",
    issued: "2026-07-28",
    zenodoRecord: "21654811",
    doi: "10.5281/zenodo.21654811",
    speciesFile: "MDD_v2.5_6904species.csv",
    species: 6904,
    synonymsFile: "Species_Syn_v2.5.csv",
    url: "https://www.mammaldiversity.org/",
    speciesUrl: "https://www.mammaldiversity.org/taxon/{id}/",
    why: "the list IUCN's Table 1a cites for mammals, and most mammal Specialist Groups follow",
  },
  birds: {
    kind: "redlist",
    name: "BirdLife International's checklist, as the Red List assesses it",
    label: "the Red List's own birds (BirdLife)",
    abbr: "the Red List",
    title: "the Red List (BirdLife)",
    url: "https://datazone.birdlife.org/about-our-science/taxonomy",
    checklist: {
      name: "BirdLife's checklist",
      version: "11",
      issued: "2026-12",
      file: "birdlife-checklist-v11.xlsx",
      url: "https://datazone.birdlife.org/about-our-science/taxonomy#birdlife-s-taxonomic-checklist",
      species: 11185,
    },
    why: "the Red List's own bird taxonomy, and every species on it is assessed",
  },
  reptiles: {
    kind: "reptiledb",
    name: "The Reptile Database",
    label: "the Reptile Database of October 2026",
    abbr: "Reptile Database",
    title: "Reptile Database 2026-10",
    version: "2026-10",
    issued: "2026-10-01",
    dataUrl: "https://www.reptile-database.org/data/",
    checklistFile: "reptile_checklist_2026_10.xlsx",
    species: 12687,
    synonymsFile: "reptile_synonyms_2026_06.xlsx",
    synonymsVersion: "2026-06",
    url: "http://www.reptile-database.org/",
    speciesUrl: "https://reptile-database.reptarium.cz/species?genus={genus}&species={epithet}",
    why: "the list IUCN's Table 1a cites for reptiles",
  },
  molluscs: {
    kind: "molluscabase",
    colSource: "1130",
    version: "2026-10-01",
    issued: "2026-10-01",
    speciesUrl: "https://www.molluscabase.org/aphia.php?p=taxdetails&id={id}",
    name: "MolluscaBase, through the Catalogue of Life",
    label: "MolluscaBase of 2026-10-01 (in the Catalogue of Life)",
    abbr: "MolluscaBase",
    title: "MolluscaBase 2026-10-01",
    url: "https://www.molluscabase.org",
    why: "the list IUCN's Table 1a cites for molluscs; the Catalogue of Life's other mollusc species are ITIS names MolluscaBase rejects or doesn't hold",
  },
  flowering_plants: WCVP,
  gymnosperms: WCVP,
  ferns_and_allies: WCVP,
};

/** The list a group's described species come from, or null for the Catalogue of Life. */
export function describedListOf(taxonGroup: string): DescribedList | null {
  return DESCRIBED_LISTS[taxonGroup] ?? null;
}

/**
 * Whether these groups' species awaiting assessment have a native range: all
 * of them WCVP's, whose distribution gives each species its countries
 * (species/.native_countries). So a country has an Awaiting list for them.
 */
export function hasNativeRange(taxonGroups: readonly string[]): boolean {
  return taxonGroups.length > 0 && taxonGroups.every((g) => describedListOf(g)?.kind === "wcvp");
}

/** The list of a kind, as a species' `list` names it ("mdd"), if a group uses one. */
export function listOfKind<K extends DescribedList["kind"]>(kind: K | string | null | undefined): Extract<DescribedList, { kind: K }> | null {
  return (Object.values(DESCRIBED_LISTS).find((l) => l.kind === kind) as Extract<DescribedList, { kind: K }> | undefined) ?? null;
}

/** A list of its own species, matched to the Red List's assessments (MDD): not the Red List's, nor a CoL source's. */
export type MatchedList = Extract<DescribedList, { speciesUrl: string }>;
export function isMatchedList(l: DescribedList | null | undefined): l is MatchedList {
  return !!l && "speciesUrl" in l;
}

/** A matched list's page for one of its species: by its id there, or (a list whose pages go by name) its name. */
export const listSpeciesUrl = (l: MatchedList, id: string, name?: string | null) => {
  const [genus = "", epithet = ""] = (name ?? "").split(" ");
  return l.speciesUrl.replace("{id}", encodeURIComponent(id)).replace("{genus}", encodeURIComponent(genus)).replace("{epithet}", encodeURIComponent(epithet));
};

/** A list as the app names it: a short label, a link, and the groups it serves. */
export interface DescribedListLabel {
  /** "col" for the Catalogue of Life as a whole. */
  kind: "col" | DescribedList["kind"];
  label: string;
  /** Its name in a short label ("not a species in MDD"), and with its version for a title ("MDD v2.5"). */
  abbr: string;
  title: string;
  url: string;
  groups: string[];
}

/**
 * The lists the described species of these groups come from, in the groups'
 * order, one entry per list; `col` labels the Catalogue of Life for groups with
 * no list of their own (the caller's release label and link).
 */
export function describedListsFor(taxonGroups: readonly string[], col: { label: string; url: string; abbr?: string; title?: string }): DescribedListLabel[] {
  const out = new Map<string, DescribedListLabel>();
  for (const g of taxonGroups) {
    const l = describedListOf(g);
    const key = l ? l.kind + ("colSource" in l ? l.colSource : "") : "col";
    const entry = out.get(key) ?? { ...(l ? { kind: l.kind, label: l.label, url: l.url, abbr: l.abbr, title: l.title }
      : { kind: "col" as const, abbr: "CoL", title: col.label, ...col }), groups: [] };
    entry.groups.push(g);
    out.set(key, entry);
  }
  return [...out.values()];
}
