import { describe, it, expect } from "vitest";
import { childrenOf, rankValue, treeRoot, type TaxonBranch, type TreeChild, type TreeSpecies } from "../taxa-tree";

const set = (...x: string[]) => new Set(x);
const sp = (taxon_group: string, order_name: string | null, family: string | null, scientific_name: string, class_name: string | null = null): TreeSpecies =>
  ({ taxon_group, class_name, order_name, family, genus: null, scientific_name });
const label = (c: TreeChild<TreeSpecies>) => (c.kind === "taxon" ? `${c.id} ${c.rows.length}` : `· ${c.row.scientific_name}`);
const branch = (c: TreeChild<TreeSpecies>) => c as TaxonBranch<TreeSpecies>;

describe("treeRoot", () => {
  it("starts All species at the landing page's taxa, largest first", () => {
    const rows = [
      sp("reptiles", "squamata", "colubridae", "Natrix natrix"),
      sp("reptiles", "squamata", "colubridae", "Natrix maura"),
      sp("flowering_plants", "asparagales", "orchidaceae", "Cynorkis a"),
      sp("flowering_plants", "asparagales", "orchidaceae", "Cynorkis b"),
      sp("flowering_plants", "asparagales", "orchidaceae", "Cynorkis c"),
      sp("beetles", "coleoptera", "carabidae", "Carabus x"),
    ];
    const { passed, children } = treeRoot(set("all"), set(), rows);
    expect(passed).toEqual([]);
    // Plants and Reptiles are branches; Invertebrates' one beetle is that beetle.
    expect(children.map(label)).toEqual(["plantae 3", "reptiles 2", "· Carabus x"]);
  });

  it("passes through levels holding one taxon, and says which", () => {
    const rows = [
      sp("reptiles", "squamata", "colubridae", "Natrix natrix"),
      sp("reptiles", "squamata", "colubridae", "Natrix maura"),
      sp("reptiles", "squamata", "scincidae", "Scincus scincus"),
      sp("reptiles", "squamata", "scincidae", "Chalcides ocellatus"),
    ];
    const { passed, children } = treeRoot(set("reptiles"), set(), rows);
    expect(passed).toEqual(["Squamata (Squamates)"]);
    expect(children.map(label)).toEqual([
      "reptiles~order:squamata~family:colubridae 2",
      "reptiles~order:squamata~family:scincidae 2",
    ]);
    expect(branch(children[0]).rank).toBe("Family");
  });

  it("opens a level a time, down to the species, skipping one-taxon levels", () => {
    const rows = [
      sp("reptiles", "squamata", "colubridae", "Natrix natrix"),
      sp("reptiles", "squamata", "colubridae", "Natrix maura"),
      sp("reptiles", "squamata", "colubridae", "Coronella austriaca"),
      sp("reptiles", "testudines", "testudinidae", "Testudo graeca"),
      sp("reptiles", "testudines", "testudinidae", "Testudo hermanni"),
    ];
    const { children } = treeRoot(set("reptiles"), set(), rows);
    expect(children.map(label)).toEqual(["reptiles~order:squamata 3", "reptiles~order:testudines 2"]);
    // Squamata's one family is passed through to its genera; Coronella's one
    // species is the species.
    const squamata = childrenOf(branch(children[0]));
    expect(squamata.map(label)).toEqual(["reptiles~order:squamata~family:colubridae~genus:natrix 2", "· Coronella austriaca"]);
    // A genus holds species.
    expect(childrenOf(branch(squamata[0])).map(label)).toEqual(["· Natrix natrix", "· Natrix maura"]);
  });

  it("starts at a sub-group open in the page", () => {
    const rows = [
      sp("molluscs", null, "helicidae", "Helix pomatia", "gastropoda"),
      sp("molluscs", null, "unionidae", "Unio crassus", "bivalvia"),
      sp("molluscs", null, "unionidae", "Unio pictorum", "bivalvia"),
    ];
    const { children } = treeRoot(set("invertebrates"), set("inv-molluscs"), rows);
    // Molluscs drill by class first.
    expect(children.map(label)).toEqual(["inv-molluscs~class:bivalvia 2", "· Helix pomatia"]);
  });

  it("keeps species of a group the tree doesn't list, so the counts add up", () => {
    const rows = [sp("no_such_group", null, null, "A b"), sp("no_such_group", null, null, "A c"), sp("birds", "x", "y", "Z z"), sp("birds", "x", "y", "Z w"), sp("birds", "x", "y", "Z v")];
    const { children } = treeRoot(set("all"), set(), rows);
    expect(children.map(label)).toEqual(["birds 3", "all#other 2"]);
    expect(childrenOf(branch(children[1])).map(label)).toEqual(["· A b", "· A c"]);
  });

  it("is empty with no species", () => {
    expect(treeRoot(set("all"), set(), [])).toEqual({ passed: [], children: [] });
  });
});

describe("rankValue", () => {
  it("groups as the Taxa table does: lower case, aliases folded, the genus from the name", () => {
    const whale = sp("mammals", "Cetacea", "Balaenidae", "Balaena mysticetus");
    expect(rankValue(whale, "order")).toBe("artiodactyla");
    expect(rankValue(whale, "family")).toBe("balaenidae");
    expect(rankValue(whale, "genus")).toBe("balaena");
    expect(rankValue(sp("reptiles", null, "sphenodontidae", "Sphenodon punctatus"), "order")).toBe("rhynchocephalia");
    expect(rankValue(sp("fishes", null, null, "X y", "Teleostei"), "class")).toBe("actinopterygii");
  });
});
