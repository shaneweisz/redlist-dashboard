/**
 * The finer kinds a checklist can be narrowed to inside a broad group: Snakes
 * inside Reptiles, Trees inside Plants, Butterflies inside Invertebrates.
 *
 * Named for what someone out looking says they're after, not for the taxonomy:
 * nobody goes looking for Squamata, they go looking for snakes (and lizards,
 * which the same order holds). So a kind is whatever set of orders, families
 * or IUCN groups answers to that word, and a few are not taxonomic at all —
 * a tree is a way of growing, found in hundreds of families, and is read from
 * the Red List's growth forms (see `tree` below).
 *
 * Deliberately a few per group, not a partition: the kinds people ask for by
 * name, each big enough to be worth a chip somewhere. A species in none of them
 * is still under its broad group's chip.
 */
import type { ChecklistSpecies } from "./checklist";

export interface Kind {
  id: string;
  /** As a chip says it, and the count after it ("3 of 12 snakes seen"). */
  name: string;
  /** The broad group (lib/mapping/explore-species TOP_LEVEL_GROUPS) it narrows. */
  group: string;
  test: (s: ChecklistSpecies) => boolean;
}

const lower = (v?: string | null) => v?.toLowerCase() ?? "";
const inOrders = (...orders: string[]) => (s: ChecklistSpecies) => orders.includes(lower(s.order));
const inFamilies = (...families: string[]) => (s: ChecklistSpecies) => families.includes(lower(s.family));
const inGroups = (...groups: string[]) => (s: ChecklistSpecies) => groups.includes(s.taxonGroup);

/** The snakes' families: Serpentes is a suborder, and the data carries orders and families only. */
const SNAKE_FAMILIES = [
  "acrochordidae", "aniliidae", "anomalepididae", "anomochilidae", "atractaspididae", "boidae", "bolyeridae",
  "calabariidae", "calamariidae", "candoiidae", "charinaidae", "colubridae", "cyclocoridae", "cylindrophiidae",
  "dipsadidae", "elapidae", "erycidae", "gerrhopilidae", "grayiidae", "homalopsidae", "lamprophiidae",
  "leptotyphlopidae", "loxocemidae", "micrelapidae", "natricidae", "pareidae", "prosymnidae", "psammophiidae",
  "pseudaspididae", "pseudoxenodontidae", "pseudoxyrhophiidae", "pythonidae", "sanziniidae", "sibynophiidae",
  "tropidophiidae", "typhlopidae", "ungaliophiidae", "uropeltidae", "viperidae", "xenodermidae", "xenopeltidae",
  "xenophidiidae", "xenotyphlopidae",
];
/** Worm lizards: squamates that are neither snakes nor what anyone calls a lizard. */
const AMPHISBAENIAN_FAMILIES = ["amphisbaenidae", "bipedidae", "blanidae", "cadeidae", "rhineuridae", "trogonophidae"];
/** Whales sit inside Artiodactyla in the data, next to the deer. */
const CETACEAN_FAMILIES = [
  "balaenidae", "balaenopteridae", "delphinidae", "eschrichtiidae", "iniidae", "kogiidae", "lipotidae",
  "monodontidae", "neobalaenidae", "phocoenidae", "physeteridae", "platanistidae", "pontoporiidae", "ziphiidae",
];
/** Butterflies are a handful of Lepidoptera families; every other one is a moth. */
const BUTTERFLY_FAMILIES = ["hedylidae", "hesperiidae", "lycaenidae", "nymphalidae", "papilionidae", "pieridae", "riodinidae"];

const isSnake = inFamilies(...SNAKE_FAMILIES);

export const CHECKLIST_KINDS: readonly Kind[] = [
  // Mammals
  { group: "mammals", id: "bats", name: "Bats", test: inOrders("chiroptera") },
  { group: "mammals", id: "rodents", name: "Rodents", test: inOrders("rodentia") },
  { group: "mammals", id: "carnivores", name: "Carnivores", test: inOrders("carnivora") },
  {
    group: "mammals",
    id: "hoofed",
    name: "Hoofed mammals",
    test: (s) => inOrders("artiodactyla", "perissodactyla")(s) && !inFamilies(...CETACEAN_FAMILIES)(s),
  },
  { group: "mammals", id: "whales", name: "Whales & dolphins", test: inFamilies(...CETACEAN_FAMILIES) },
  { group: "mammals", id: "primates", name: "Primates", test: inOrders("primates") },
  {
    group: "mammals",
    id: "marsupials",
    name: "Marsupials",
    test: inOrders("didelphimorphia", "diprotodontia", "dasyuromorphia", "peramelemorphia", "paucituberculata", "microbiotheria", "notoryctemorphia"),
  },
  // Birds
  { group: "birds", id: "songbirds", name: "Songbirds", test: inOrders("passeriformes") },
  { group: "birds", id: "raptors", name: "Birds of prey", test: inOrders("accipitriformes", "falconiformes", "cathartiformes") },
  { group: "birds", id: "owls", name: "Owls", test: inOrders("strigiformes") },
  { group: "birds", id: "waterfowl", name: "Ducks & geese", test: inOrders("anseriformes") },
  { group: "birds", id: "shorebirds", name: "Shorebirds & gulls", test: inOrders("charadriiformes") },
  { group: "birds", id: "herons", name: "Herons & storks", test: inFamilies("ardeidae", "ciconiidae", "threskiornithidae") },
  {
    group: "birds",
    id: "seabirds",
    name: "Seabirds",
    test: inOrders("procellariiformes", "sphenisciformes", "suliformes", "phaethontiformes"),
  },
  { group: "birds", id: "parrots", name: "Parrots", test: inOrders("psittaciformes") },
  { group: "birds", id: "hummingbirds", name: "Hummingbirds", test: inFamilies("trochilidae") },
  { group: "birds", id: "woodpeckers", name: "Woodpeckers", test: inFamilies("picidae") },
  // Reptiles
  { group: "reptiles", id: "snakes", name: "Snakes", test: isSnake },
  {
    group: "reptiles",
    id: "lizards",
    name: "Lizards",
    test: (s) => inOrders("squamata")(s) && !isSnake(s) && !inFamilies(...AMPHISBAENIAN_FAMILIES)(s),
  },
  { group: "reptiles", id: "turtles", name: "Turtles & tortoises", test: inOrders("testudines") },
  { group: "reptiles", id: "crocodilians", name: "Crocodilians", test: inOrders("crocodylia") },
  // Amphibians
  { group: "amphibians", id: "frogs", name: "Frogs & toads", test: inOrders("anura") },
  { group: "amphibians", id: "salamanders", name: "Salamanders & newts", test: inOrders("caudata") },
  // Fishes
  {
    group: "fishes",
    id: "sharks",
    name: "Sharks & rays",
    test: inOrders(
      "carcharhiniformes", "lamniformes", "orectolobiformes", "squaliformes", "hexanchiformes", "heterodontiformes",
      "pristiophoriformes", "squatiniformes", "echinorhiniformes",
      "myliobatiformes", "rajiformes", "torpediniformes", "rhinopristiformes",
    ),
  },
  { group: "fishes", id: "salmon", name: "Salmon & trout", test: inOrders("salmoniformes") },
  { group: "fishes", id: "carps", name: "Carps & minnows", test: inOrders("cypriniformes") },
  { group: "fishes", id: "catfishes", name: "Catfishes", test: inOrders("siluriformes") },
  { group: "fishes", id: "eels", name: "Eels", test: inOrders("anguilliformes") },
  // Invertebrates
  {
    group: "invertebrates",
    id: "butterflies",
    name: "Butterflies",
    test: (s) => s.taxonGroup === "butterflies_and_moths" && inFamilies(...BUTTERFLY_FAMILIES)(s),
  },
  {
    group: "invertebrates",
    id: "moths",
    name: "Moths",
    // A family not known isn't called a moth: it may be a butterfly.
    test: (s) => s.taxonGroup === "butterflies_and_moths" && !!s.family && !inFamilies(...BUTTERFLY_FAMILIES)(s),
  },
  { group: "invertebrates", id: "dragonflies", name: "Dragonflies", test: inGroups("dragonflies_and_damselflies") },
  { group: "invertebrates", id: "bees", name: "Bees", test: inFamilies("apidae", "megachilidae", "halictidae", "andrenidae", "colletidae", "melittidae", "stenotritidae") },
  { group: "invertebrates", id: "beetles", name: "Beetles", test: inGroups("beetles") },
  { group: "invertebrates", id: "spiders", name: "Spiders", test: inOrders("araneae") },
  { group: "invertebrates", id: "grasshoppers", name: "Grasshoppers & crickets", test: inGroups("grasshoppers_crickets_locusts") },
  { group: "invertebrates", id: "crabs", name: "Crabs & lobsters", test: inOrders("decapoda") },
  // Plants
  { group: "plantae", id: "trees", name: "Trees", test: (s) => s.tree === true },
  { group: "plantae", id: "orchids", name: "Orchids", test: inFamilies("orchidaceae") },
  { group: "plantae", id: "grasses", name: "Grasses & sedges", test: inFamilies("poaceae", "cyperaceae", "juncaceae") },
  { group: "plantae", id: "ferns", name: "Ferns", test: inGroups("ferns_and_allies") },
  { group: "plantae", id: "mosses", name: "Mosses", test: inGroups("mosses") },
  { group: "plantae", id: "conifers", name: "Conifers", test: inOrders("pinales", "cupressales", "araucariales") },
  { group: "plantae", id: "cacti", name: "Cacti", test: inFamilies("cactaceae") },
];

export const kindById = (id: string | null) => (id ? CHECKLIST_KINDS.find((k) => k.id === id) : undefined);

/**
 * The kinds of a broad group worth a chip in this list, commonest first: those
 * it has some of, and not all of (a chip that leaves the list as it was narrows nothing).
 */
export function kindCounts(group: string, species: readonly ChecklistSpecies[]): [kind: Kind, count: number][] {
  const inGroup = species.length;
  return CHECKLIST_KINDS.filter((k) => k.group === group)
    .map((k) => [k, species.filter(k.test).length] as [Kind, number])
    .filter(([, n]) => n > 0 && n < inGroup)
    .sort((a, b) => b[1] - a[1]);
}

/**
 * A list kept before trees were marked, which a Trees chip would read as having
 * none: plants in it, and not one of them asked about. (A plant nobody has
 * assessed is marked null — not known — so a fresh list always has some answer.)
 */
export const lacksGrowthForm = (species: readonly ChecklistSpecies[], isPlant: (s: ChecklistSpecies) => boolean) => {
  const plants = species.filter(isPlant);
  return plants.length > 0 && plants.every((s) => s.tree === undefined);
};
