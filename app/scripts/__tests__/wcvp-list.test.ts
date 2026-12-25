/**
 * link/lists/wcvp.ts over fixture rows: WCVP as the described list of the
 * vascular plants (docs/specs/described-lists.md, "Matching: WCVP").
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DuckDBInstance } from "@duckdb/node-api";
import { buildListSpecies, type ListSpeciesSummary } from "../sync/link/list-species";
import { writeWcvpChecklist } from "../sync/link/lists/wcvp";

let tmp: string;
let summary: ListSpeciesSummary;
const rows = new Map<string, Record<string, unknown>>();
const matches = new Map<number, Record<string, unknown>>();
const native = new Map<string, string[]>();
let synonyms: Record<string, unknown>[] = [];

const NAMES = ["plant_name_id", "ipni_id", "taxon_rank", "taxon_status", "family", "genus_hybrid", "genus", "species_hybrid", "species", "infraspecific_rank",
  "infraspecies", "parenthetical_author", "primary_author", "publication_author", "place_of_publication", "volume_and_page", "first_published",
  "nomenclatural_remarks", "geographic_area", "lifeform_description", "climate_description", "taxon_name", "taxon_authors", "accepted_plant_name_id",
  "basionym_plant_name_id", "replaced_synonym_author", "homotypic_synonym", "parent_plant_name_id", "powo_id", "hybrid_formula", "reviewed"];
/** A WCVP name: id (its POWO id is p<id>), rank, status, family, name, authors, the accepted name's id. */
const name = (id: number, rank: string, status: string, family: string, taxon: string, authors: string, accepted: number | null, hybrid = "", homotypic = "") => {
  const [genus, species] = taxon.replace("× ", "").split(" ");
  const v: Record<string, string> = { plant_name_id: String(id), taxon_rank: rank, taxon_status: status, family, genus, species, species_hybrid: hybrid,
    first_published: "(1900)", homotypic_synonym: homotypic, taxon_name: taxon, taxon_authors: authors, accepted_plant_name_id: accepted == null ? "" : String(accepted), powo_id: `p${id}` };
  return NAMES.map((c) => v[c] ?? "").join("|");
};

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wcvp-list-"));
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${path.join(tmp, file)}' (FORMAT parquet)`);

  fs.writeFileSync(path.join(tmp, "names.csv"), [NAMES.join("|"),
    name(1, "Species", "Accepted", "Fagaceae", "Quercus robur", "L.", 1),
    // Homonyms: Wallich's Ilex macrophylla is I. malayana, Blume's I. latifolia.
    name(2, "Species", "Synonym", "Aquifoliaceae", "Ilex macrophylla", "Wall. ex Hook.f.", 3),
    name(3, "Species", "Accepted", "Aquifoliaceae", "Ilex malayana", "Griff.", 3),
    name(4, "Species", "Synonym", "Aquifoliaceae", "Ilex macrophylla", "Blume", 5),
    name(5, "Species", "Accepted", "Aquifoliaceae", "Ilex latifolia", "Thunb.", 5),
    // Homonyms none of which is the assessment's author's.
    name(6, "Species", "Synonym", "Fabaceae", "Acacia hirta", "Nutt.", 7),
    name(7, "Species", "Accepted", "Fabaceae", "Acaciella angustissima", "(Mill.) Britton & Rose", 7),
    name(8, "Species", "Illegitimate", "Fabaceae", "Acacia hirta", "Hook.", 9),
    name(9, "Species", "Accepted", "Fabaceae", "Acacia pilosa", "Benth.", 9),
    // A misapplied record is no candidate, even with the assessment's authors.
    name(10, "Species", "Accepted", "Viburnaceae", "Sambucus nigra", "L.", 10),
    name(11, "Species", "Misapplied", "Staphyleaceae", "Sambucus nigra", "Lour.", 12),
    name(12, "Species", "Accepted", "Staphyleaceae", "Turpinia montana", "(Blume) Kurz", 12),
    // A name WCVP holds as a variety.
    name(13, "Species", "Synonym", "Poaceae", "Poa vivipara", "(L.) Willd.", 14),
    name(14, "Variety", "Accepted", "Poaceae", "Poa alpina", "(L.) Arcang.", 14),
    name(15, "Species", "Accepted", "Poaceae", "Poa alpina", "L.", 15),
    name(16, "Species", "Unplaced", "Rosaceae", "Rosa unplaca", "Mill.", null),
    name(17, "Species", "Accepted", "Moraceae", "Parartocarpus venenosus", "Becc.", 17),
    // A hybrid is not a species of the list.
    name(18, "Species", "Accepted", "Lamiaceae", "Mentha × piperita", "L.", 18, "×"),
    name(19, "Species", "Accepted", "Cyperaceae", "Carex nova", "L.H.Bailey", 19),
    // Awaiting assessment; CoL holds it under a WCVP synonym.
    name(20, "Species", "Accepted", "Asteraceae", "Aster awaiting", "L.", 20),
    name(21, "Species", "Synonym", "Asteraceae", "Aster oldname", "Mill.", 20),
    // A homotypic synonym: the same plant under another genus.
    name(23, "Species", "Synonym", "Ericaceae", "Ledum novum", "L.", 24, "", "T"),
    name(24, "Species", "Accepted", "Ericaceae", "Rhododendron novum", "(L.) Harmaja", 24),
    // CoL species WCVP files under another species: a synonym by CoL's authors, one by others, and one of an assessed species.
    name(25, "Species", "Accepted", "Asteraceae", "Taraxacum campylodes", "G.E.Haglund", 25),
    name(26, "Species", "Synonym", "Asteraceae", "Taraxacum officinale", "F.H.Wigg.", 25),
    name(27, "Species", "Synonym", "Asteraceae", "Taraxacum vulgare", "Schrank", 25),
    name(28, "Species", "Synonym", "Fagaceae", "Quercus pedunculata", "Ehrh.", 1),
    name(29, "Subspecies", "Accepted", "Asteraceae", "Taraxacum campylodes", "(Dahlst.) Soó", 29),
    name(30, "Species", "Synonym", "Asteraceae", "Taraxacum minus", "Dahlst.", 29),
    // The assessment's authors are those of an invalid earlier record of the accepted name itself.
    name(32, "Species", "Accepted", "Rosaceae", "Rosa arabica", "(Crép. ex Boiss.) Déségl.", 32),
    name(33, "Species", "Invalid", "Rosaceae", "Rosa arabica", "Crép.", 32),
    // An Orthographic record: another spelling of an accepted name, and of a heterotypic synonym's.
    name(34, "Species", "Accepted", "Plantaginaceae", "Picrorhiza kurrooa", "Royle ex Benth.", 34),
    name(35, "Species", "Orthographic", "Plantaginaceae", "Picrorhiza kurroa", "Royle ex Benth.", 34),
    name(36, "Species", "Accepted", "Apiaceae", "Cnidium silaifolium", "(Jacq.) Simonk.", 36),
    name(37, "Species", "Orthographic", "Apiaceae", "Ligusticum apiifolium", "A.Gray", 36),
    // CoL holds it only under two WCVP synonyms; and a CoL species an assessment counts whole.
    name(38, "Species", "Accepted", "Asteraceae", "Aster twofold", "L.", 38),
    name(39, "Species", "Synonym", "Asteraceae", "Aster unus", "Mill.", 38),
    name(40, "Species", "Synonym", "Asteraceae", "Aster duo", "Mill.", 38),
    name(41, "Species", "Synonym", "Asteraceae", "Taraxacum tertium", "Schrank", 25),
    // A family CoL doesn't have: placed by its genus.
    name(22, "Species", "Accepted", "Cochlospermaceae", "Cochlospermum vitifolium", "(Willd.) Spreng.", 22),
  ].join("\n") + "\n");
  fs.writeFileSync(path.join(tmp, "distribution.csv"), ["plant_locality_id|plant_name_id|continent_code_l1|continent|region_code_l2|region|area_code_l3|area|introduced|extinct|location_doubtful",
    "1|1|1|EUROPE|12|Middle Europe|FRA|France|0|0|0", "2|1|1|EUROPE|10|Northern Europe|GRB|Great Britain|0|0|0", "3|1|1|EUROPE|10|Northern Europe|NOR|Norway|0|0|0",
    "4|1|7|N. AMERICA|75|NE U.S.A.|NWY|New York|1|0|0", "5|1|1|EUROPE|10|Northern Europe|SWE|Sweden|0|1|0", "6|14|1|EUROPE|10|Northern Europe|NOR|Norway|0|0|0",
    "7|2|1|EUROPE|10|Northern Europe|NOR|Norway|0|0|0",
    // Aster awaiting: Borneo alone (introduced elsewhere). Aster twofold: Borneo's countries, from two areas.
    "8|20|4|ASIA-TROPICAL|42|Malesia|BOR|Borneo|0|0|0", "9|20|1|EUROPE|10|Northern Europe|NOR|Norway|1|0|0",
    "10|38|4|ASIA-TROPICAL|42|Malesia|BOR|Borneo|0|0|0", "11|38|4|ASIA-TROPICAL|42|Malesia|JAW|Jawa|0|0|0",
  ].join("\n") + "\n");
  fs.writeFileSync(path.join(tmp, "areas.txt"), ["L3 code*L3 area*L2 code*L3 ISOcode*Ed2status*Notes", "FRA*France*12**", "GRB*Great Britain*10*UK*", "NOR*Norway*10*NO*",
    "NWY*New York*75*US*", "SWE*Sweden*10*SE*", "BOR*Borneo*42**", "JAW*Jawa*42*ID*"].join("\n") + "\n", "latin1");

  await copy(`SELECT sis::BIGINT AS sis_taxon_id, name AS scientific_name, 'LC' AS category, 'flowering_plants' AS taxon_group, auth AS authority,
      'PLANTAE' AS kingdom_name, 'TRACHEOPHYTA' AS phylum_name, 'MAGNOLIOPSIDA' AS class_name, 'X' AS order_name, fam AS family,
      syn::STRUCT("name" VARCHAR)[] AS synonyms, TRUE AS is_latest
    FROM (VALUES
      (1, 'Quercus robur', 'L.', 'FAGACEAE', []),
      (2, 'Ilex macrophylla', 'Wall.', 'AQUIFOLIACEAE', []),
      (3, 'Acacia hirta', 'Bojer', 'FABACEAE', []),
      (4, 'Sambucus nigra', 'Lour.', 'ADOXACEAE', []),
      (5, 'Poa vivipara', '(L.) Willd.', 'POACEAE', []),
      (6, 'Rosa unplaca', 'Mill.', 'ROSACEAE', []),
      (7, 'Parartocarpus venenosa', 'Becc.', 'MORACEAE', []),
      (8, 'Carex vetus', 'Boott', 'CYPERACEAE', [{'name': 'Carex nova'}]),
      (9, 'Planta ignota', 'Nobody', 'ROSACEAE', []),
      (10, 'Ilex malayana', 'Griff.', 'AQUIFOLIACEAE', []),
      (11, 'Ledum novum', 'L.', 'ERICACEAE', []),
      (12, 'Rosa arabica', 'Crép.', 'ROSACEAE', []),
      (13, 'Picrorhiza kurroa', 'Royle ex Benth.', 'PLANTAGINACEAE', []),
      (14, 'Ligusticum apiifolium', 'A.Gray', 'APIACEAE', [])
    ) t(sis, name, auth, fam, syn)`, "assessments.parquet");
  await copy(`SELECT col_id, name AS scientific_name, 'species' AS rank, 'accepted' AS status, 'flowering_plants' AS taxon_group,
      CASE col_id WHEN 'C20' THEN 'Mill.' WHEN 'C39' THEN 'Mill.' WHEN 'C40' THEN 'Mill.' WHEN 'C41' THEN 'Schrank' WHEN 'C26' THEN 'F.H.Wigg.' WHEN 'C27' THEN 'Lam.' WHEN 'C28' THEN 'Ehrh.' WHEN 'C30' THEN 'Dahlst.' END AS authorship, NULL::INTEGER AS described_year, 'terrestrial' AS systems, fam AS family, split_part(name, ' ', 1) AS genus,
      'Plantae' AS kingdom, 'Tracheophyta' AS phylum, 'Magnoliopsida' AS class_name, ord AS order_name
    FROM (VALUES ('C1', 'Quercus robur', 'Fagaceae', 'Fagales'), ('C3', 'Ilex malayana', 'Aquifoliaceae', 'Aquifoliales'), ('C5', 'Ilex latifolia', 'Aquifoliaceae', 'Aquifoliales'),
      ('C7', 'Acaciella angustissima', 'Fabaceae', 'Fabales'), ('C9', 'Acacia pilosa', 'Fabaceae', 'Fabales'), ('C10', 'Sambucus nigra', 'Viburnaceae', 'Dipsacales'),
      ('C12', 'Turpinia montana', 'Staphyleaceae', 'Crossosomatales'), ('C15', 'Poa alpina', 'Poaceae', 'Poales'), ('C17', 'Parartocarpus venenosa', 'Moraceae', 'Rosales'),
      ('C19', 'Carex nova', 'Cyperaceae', 'Poales'), ('C20', 'Aster oldname', 'Asteraceae', 'Asterales'), ('C22', 'Cochlospermum regium', 'Bixaceae', 'Malvales'),
      ('C24', 'Rhododendron novum', 'Ericaceae', 'Ericales'), ('C25', 'Taraxacum campylodes', 'Asteraceae', 'Asterales'), ('C26', 'Taraxacum officinale', 'Asteraceae', 'Asterales'),
      ('C27', 'Taraxacum vulgare', 'Asteraceae', 'Asterales'), ('C28', 'Quercus pedunculata', 'Fagaceae', 'Fagales'), ('C30', 'Taraxacum minus', 'Asteraceae', 'Asterales'), ('C32', 'Rosa arabica', 'Rosaceae', 'Rosales'), ('C34', 'Picrorhiza kurrooa', 'Plantaginaceae', 'Lamiales'), ('C36', 'Cnidium silaifolium', 'Apiaceae', 'Apiales'),
      ('C39', 'Aster unus', 'Asteraceae', 'Asterales'), ('C40', 'Aster duo', 'Asteraceae', 'Asterales'), ('C41', 'Taraxacum tertium', 'Asteraceae', 'Asterales'), ('C99', 'Mentha piperita', 'Lamiaceae', 'Lamiales')) t(col_id, name, fam, ord)`, "taxa.parquet");
  await copy(`SELECT 1::BIGINT AS sis_taxon_id, 'primary' AS role, 'is' AS relation, 'C1' AS col_species_id
    UNION ALL SELECT 9, 'secondary', 'split into', 'C41'`, "link.parquet");

  const out = (f: string) => path.join(tmp, "out", f);
  summary = await buildListSpecies(
    { mdd: null, wcvp: { issued: "test", names: path.join(tmp, "names.csv"), distribution: path.join(tmp, "distribution.csv"), areas: path.join(tmp, "areas.txt") },
      assessments: path.join(tmp, "assessments.parquet"), taxa: path.join(tmp, "taxa.parquet"), link: path.join(tmp, "link.parquet") },
    { listSpecies: out("list_species.parquet"), listMatches: out("list_matches.parquet"), listSynonyms: out("list_synonyms.parquet"),
      describedLists: out("described_lists.parquet"), review: out("list-matches.tsv"), nativeCountries: out("native.parquet") });
  const read = async (f: string) => (await conn.runAndReadAll(`SELECT * FROM '${out(f)}'`)).getRowObjects();
  for (const r of await read("list_species.parquet")) if (r.list === "wcvp") rows.set(String(r.scientific_name), r);
  for (const r of await read("list_matches.parquet")) if (r.list === "wcvp") matches.set(Number(r.sis_taxon_id), r);
  for (const r of await read("native.parquet")) native.set(String(r.list_id), (r.countries as unknown as { items: string[] }).items);
  synonyms = (await read("list_synonyms.parquet")).filter((r) => r.list === "wcvp");
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("WCVP's species", () => {
  it("are its accepted species, hybrids left out, keyed by POWO id", () => {
    expect([...rows.keys()].sort()).toEqual(["Acacia pilosa", "Acaciella angustissima", "Aster awaiting", "Aster twofold", "Carex nova", "Cnidium silaifolium", "Cochlospermum vitifolium", "Ilex latifolia",
      "Ilex malayana", "Parartocarpus venenosus", "Picrorhiza kurrooa", "Poa alpina", "Quercus robur", "Rhododendron novum", "Rosa arabica", "Sambucus nigra", "Taraxacum campylodes", "Turpinia montana"]);
    expect(rows.get("Quercus robur")).toMatchObject({ list: "wcvp", list_id: "p1", row_key: "col-C1", col_match: "same name", authorship: "L.", described_year: 1900, native_countries: "FR;GB;GG;IM;JE;MC;NO",
      family: "fagaceae", genus: "quercus", described: true, extinct: false, systems: "terrestrial" });
  });

  it("say whether their native range is one area, which their countries can't: Borneo alone, and Borneo with Java, are both Brunei, Indonesia and Malaysia", () => {
    expect(rows.get("Aster awaiting")).toMatchObject({ native_countries: "BN;ID;MY", native_one_area: true });
    expect(rows.get("Aster twofold")).toMatchObject({ native_countries: "BN;ID;MY", native_one_area: false });
    expect(rows.get("Quercus robur")).toMatchObject({ native_one_area: false });
    expect(rows.get("Carex nova")).toMatchObject({ native_countries: null, native_one_area: null });
  });

  it("take CoL's classification of the family, else of the genus", () => {
    expect(rows.get("Quercus robur")).toMatchObject({ kingdom: "plantae", phylum: "tracheophyta", class_name: "magnoliopsida", order_name: "fagales", taxon_group: "flowering_plants" });
    expect(rows.get("Cochlospermum vitifolium")).toMatchObject({ family: "cochlospermaceae", order_name: "malvales", taxon_group: "flowering_plants" });
  });

  it("find their CoL species by name, spelling, then a WCVP synonym; none keeps its own key", () => {
    expect(rows.get("Parartocarpus venenosus")).toMatchObject({ col_id: "C17", col_match: "spelling variant" });
    expect(rows.get("Aster awaiting")).toMatchObject({ col_id: "C20", col_match: "list synonym", row_key: "col-C20" });
    expect(rows.get("Cochlospermum vitifolium")).toMatchObject({ col_id: null, col_match: null, row_key: "wcvp-p22" });
  });

  it("name the other CoL species WCVP files under a species awaiting assessment, by CoL's authors, a subspecies' synonym too; none for an assessed species", () => {
    // Not Taraxacum tertium (C41): an assessment counts it whole.
    expect(rows.get("Taraxacum campylodes")).toMatchObject({ col_id: "C25", also_col_ids: "C26;C30" });
    // CoL holds Aster twofold only under two synonyms: one is its CoL species, the other counts beside it.
    expect(rows.get("Aster twofold")).toMatchObject({ col_id: "C39", col_match: "list synonym", also_col_ids: "C40" });
    expect(rows.get("Quercus robur")!.also_col_ids).toBeNull();
    expect(rows.get("Aster awaiting")!.also_col_ids).toBeNull();
  });

  it("gives the link the CoL species WCVP files under an assessed species, as checklist names: none for one awaiting assessment", async () => {
    const file = path.join(tmp, "out", "wcvp_checklist_names.tsv");
    const n = await writeWcvpChecklist({ issued: "test", names: path.join(tmp, "names.csv"), distribution: path.join(tmp, "distribution.csv"), areas: path.join(tmp, "areas.txt") },
      ["flowering_plants"], { assessments: path.join(tmp, "assessments.parquet"), taxa: path.join(tmp, "taxa.parquet") }, file);
    expect(n).toBe(1);
    expect(fs.readFileSync(file, "utf8")).toBe("sis_taxon_id\tname\tkind\tfamily\n1\tQuercus pedunculata\tsynonym\t\n");
  });

  it("list every other species-rank name WCVP leads to them from", () => {
    expect(synonyms.filter((s) => s.list_id === "p20").map((s) => s.name)).toEqual(["Aster oldname"]);
    expect(synonyms.filter((s) => s.list_id === "p3").map((s) => [s.name, s.authorship])).toEqual([["Ilex macrophylla", "Wall. ex Hook.f."]]);
  });
});

describe("Red List → WCVP", () => {
  it.each([
    [1, "same name", "Quercus robur"],
    // A homotypic synonym is the species under another name.
    [11, "list synonym", "Rhododendron novum"],
    // Lour.'s is WCVP's misapplied record, so the one candidate is Linnaeus's species.
    [4, "same name", "Sambucus nigra"],
    [7, "spelling variant", "Parartocarpus venenosus"],
    // WCVP's own record of another spelling of the accepted name.
    [13, "spelling variant", "Picrorhiza kurrooa"],
    [8, "red list synonym", "Carex nova"],
    [10, "same name", "Ilex malayana"],
  ])("assessment %i: %s, %s", (sis, how, list_name) => expect(matches.get(sis)).toMatchObject({ list_match: how, list_name, list_note: null }));

  it("matches no species for a homonym the authors don't settle, an unplaced name, or one WCVP doesn't hold", () => {
    for (const sis of [3, 6, 9]) expect(matches.get(sis)).toMatchObject({ list_match: "no match", list_id: null });
    // Only the unplaced name says what the list makes of it.
    expect([3, 6, 9].map((sis) => matches.get(sis)!.list_note)).toEqual([null, "unplaced", null]);
    expect(summary.wcvp!.unmatchedAssessments).toEqual({ "a heterotypic synonym": 2, "a subspecies or variety": 1, "homonym, authors unclear": 1, "not in WCVP": 1, unplaced: 1 });
  });

  it("matches no species for a heterotypic synonym, and says which species WCVP lumps it into: the authors pick Wallich's homonym, not Blume's", () => {
    expect(matches.get(2)).toMatchObject({ list_match: "no match", list_id: null, list_note: "synonym of", list_related: "Ilex malayana", list_related_ids: "p3" });
  });

  it("reads another spelling of a synonym's name as that synonym", () => {
    expect(matches.get(14)).toMatchObject({ list_match: "no match", list_id: null, list_note: "synonym of", list_related: "Cnidium silaifolium" });
  });

  it("matches the species when the assessment's authors are those of another record of its own name", () => {
    expect(matches.get(12)).toMatchObject({ list_id: "p32", list_match: "same name", list_note: null });
  });

  it("says which species a name WCVP holds as a variety is one of", () => {
    expect(matches.get(5)).toMatchObject({ list_match: "no match", list_id: null, list_note: "subspecies of", list_related: "Poa alpina", list_related_ids: "p15" });
  });

  it("counts each species once, however many assessments match it, and the one matched against other authors", () => {
    expect(summary.wcvp).toMatchObject({ species: 18, described: 18, assessed: 8, otherAuthors: 1 });
  });
});

describe("WCVP's native countries", () => {
  it("are each accepted taxon's, a variety's own too: no introduced or extinct area, and every country of an area that spans several", () => {
    // France is France, the Channel Is. and Monaco; Great Britain has the Isle of Man.
    expect(native.get("p1")).toEqual(["FR", "GB", "GG", "IM", "JE", "MC", "NO"]);
    expect(native.get("p14")).toEqual(["NO"]);
    // A synonym has none of its own.
    expect(native.has("p2")).toBe(false);
  });
});
