import { describe, expect, it } from "vitest";
import type { SearchResult, TaxonSuggestion } from "@/lib/data/species-duckdb";
import type { PersonSuggestion } from "../people-search";
import { arrangeItems, highlightedIndex, itemKey, startsAName } from "../search-dropdown";

const species = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ species_key: `sis-${i}`, scientific_name: `Sp ${i}`, taxon_group: "mammals" }) as SearchResult);
const taxon: TaxonSuggestion = { name: "Felidae", rank: "family", taxon: "felidae", nodeId: null };
const group = { id: "ssc-cat", name: "Cat Specialist Group" };
const person: PersonSuggestion = { name: "BirdLife International", roles: [] };
const none = { startsName: true, speciesLate: false, taxa: [], groups: [], species: [], people: [], peopleAt: "place" as const, text: "q" };
const kinds = (items: ReturnType<typeof arrangeItems>) => [...new Set(items.map((i) => i.kind))];

describe("arrangeItems", () => {
  const all = { taxa: [taxon], groups: [group], species: species(2), people: [person], peopleAt: "place" as const, text: "q", speciesLate: false };

  it("puts taxa and species first when the query starts a name", () => {
    expect(kinds(arrangeItems({ ...all, startsName: true }))).toEqual(["taxon", "group", "species", "person", "text"]);
  });

  it("puts them after groups and assessors when it starts none", () => {
    expect(kinds(arrangeItems({ ...all, startsName: false }))).toEqual(["group", "person", "taxon", "species", "text"]);
  });

  it("puts them last when they come late", () => {
    expect(kinds(arrangeItems({ ...all, startsName: false, speciesLate: true }))).toEqual(["group", "person", "text", "taxon", "species"]);
  });

  it("moves no row when late taxa and species arrive", () => {
    const before = arrangeItems({ ...all, startsName: false, speciesLate: true, taxa: [], species: [] });
    const after = arrangeItems({ ...all, startsName: false, speciesLate: true, species: species(10) });
    expect(after.slice(0, before.length)).toEqual(before);
  });

  it("lists five species beside other kinds, all of them alone", () => {
    const count = (items: ReturnType<typeof arrangeItems>) => items.filter((i) => i.kind === "species").length;
    expect(count(arrangeItems({ ...none, species: species(10), people: [person] }))).toBe(5);
    expect(count(arrangeItems({ ...none, species: species(10) }))).toBe(10);
  });

  it("puts late people under the rows showing, moving nothing", () => {
    const wait = { ...none, startsName: false, speciesLate: true, peopleAt: "pending" as const };
    const withPeople = arrangeItems({ ...wait, people: [person], peopleAt: "afterText" });
    expect(kinds(withPeople)).toEqual(["text", "person"]);
    // Species, later still, go under them.
    expect(kinds(arrangeItems({ ...wait, people: [person], peopleAt: "afterText", species: species(3) }))).toEqual(["text", "person", "species"]);

    for (const startsName of [true, false]) {
      const before = arrangeItems({ ...none, startsName, species: species(10), peopleAt: "pending" });
      const after = arrangeItems({ ...none, startsName, species: species(10), people: [person], peopleAt: "end" });
      expect(after.slice(0, before.length)).toEqual(before);
      expect(after.at(-1)?.kind).toBe("person");
    }
  });

  it("lists a species with no key once", () => {
    const twice = { ...species(1)[0], species_key: null };
    expect(arrangeItems({ ...none, species: [twice, { ...twice }], text: null })).toHaveLength(1);
  });

  it("leaves out the assessment-text row without text", () => {
    expect(arrangeItems({ ...none, text: null })).toEqual([]);
  });
});

describe("highlightedIndex", () => {
  const late = { ...none, startsName: false, speciesLate: true };

  it("is the first match by default", () => {
    expect(highlightedIndex(arrangeItems({ ...late, people: [person] }), null, true, "ordered")).toBe(0);
  });

  it("waits for a late lookup when only the assessment-text row is there, then takes its first species", () => {
    expect(highlightedIndex(arrangeItems(late), null, true, "ordered")).toBe(-1);
    expect(highlightedIndex(arrangeItems({ ...late, species: species(2) }), null, false, "ordered")).toBe(1);
  });

  it("falls to the assessment-text row once nothing matched", () => {
    expect(highlightedIndex(arrangeItems(late), null, false, "ordered")).toBe(0);
    expect(highlightedIndex([], null, false, "ordered")).toBe(-1);
  });

  it("stays on the chosen row when others arrive, and returns to the default when it goes", () => {
    const items = arrangeItems({ ...none, species: species(3), people: [person] });
    expect(items[highlightedIndex(items, itemKey({ kind: "person", p: person }), false, "ordered")].kind).toBe("person");
    expect(highlightedIndex(items, "person-Someone Else", false, "ordered")).toBe(0);
    expect(highlightedIndex(arrangeItems(late), "text", true, "ordered")).toBe(0);
  });

  it("has no default while it is not known whether the query starts a name, then takes the name", () => {
    const early = arrangeItems({ ...late, people: [person] });
    expect(highlightedIndex(early, null, true, "unknown")).toBe(-1);
    expect(highlightedIndex(early, "text", true, "unknown")).toBe(1);
    const then = arrangeItems({ ...late, people: [person], species: species(2) });
    expect(then[highlightedIndex(then, null, false, "late")].kind).toBe("species");
    expect(then[highlightedIndex(then, null, false, "ordered")].kind).toBe("person");
  });

  it("is the Specialist Group when that is the top row", () => {
    const items = arrangeItems({ ...none, groups: [group], species: species(2) });
    expect(highlightedIndex(items, null, false, "ordered")).toBe(0);
    expect(items[0].kind).toBe("group");
  });
});

describe("startsAName", () => {
  const hit = (over: Partial<SearchResult>) => ({ results: [{ scientific_name: "Panthera leo", common_name: "Lion", ...over } as SearchResult], taxa: [] });

  it("reads scientific, common and taxon names, whatever the case", () => {
    expect(startsAName("PANTH", hit({}))).toBe(true);
    expect(startsAName("lio", hit({}))).toBe(true);
    expect(startsAName("fel", { results: [], taxa: [taxon] })).toBe(true);
  });

  it("reads each word of a name, as the shards do", () => {
    expect(startsAName("leo", hit({}))).toBe(true);
    expect(startsAName("fox", hit({ common_name: "Red Fox" }))).toBe(true);
  });

  it("is false for a synonym or the middle of a word", () => {
    expect(startsAName("felis leo", hit({ matched_synonym: "Felis leo" }))).toBe(false);
    expect(startsAName("anthera", hit({}))).toBe(false);
  });
});
