/**
 * The finer kinds a checklist can be narrowed to inside a broad group: Snakes
 * inside Reptiles, Trees inside Plants, Butterflies inside Invertebrates.
 *
 * Named for what someone out looking says they're after, not for the taxonomy:
 * nobody goes looking for Squamata, they go looking for snakes (and lizards,
 * which the same order holds). So a kind is whatever set of orders, families
 * or IUCN groups answers to that word, and a few are not taxonomic at all —
 * a tree is a way of growing, found in hundreds of families, and is read from
 * the Red List's growth forms (`form`, set by the nearby-species route).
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
  "acrochordidae", "aniliidae", "anomalepididae", "anomochilidae", "atractaspididae", "boidae", "bolyeridae", "bolyeriidae",
  "calabariidae", "calamariidae", "candoiidae", "charinaidae", "colubridae", "cyclocoridae", "cylindrophiidae",
  "dipsadidae", "elapidae", "erycidae", "gerrhopilidae", "grayiidae", "homalopsidae", "lamprophiidae",
  "leptotyphlopidae", "loxocemidae", "micrelapidae", "natricidae", "pareidae", "prosymnidae", "psammodynastidae", "psammophiidae",
  "pseudaspididae", "pseudoxenodontidae", "pseudoxyrhophiidae", "pythonidae", "sanziniidae", "sibynophiidae",
  "tropidophiidae", "typhlopidae", "ungaliophiidae", "uropeltidae", "viperidae", "xenodermidae", "xenopeltidae",
  "xenophidiidae", "xenotyphlopidae",
];
/** Worm lizards: squamates that are neither snakes nor what anyone calls a lizard. */
const AMPHISBAENIAN_FAMILIES = ["amphisbaenidae", "bipedidae", "blanidae", "cadeidae", "rhineuridae", "trogonophidae"];
/** Whales sit inside Artiodactyla in the data, next to the deer. */
const CETACEAN_FAMILIES = [
  "balaenidae", "balaenopteridae", "cetotheriidae", "delphinidae", "eschrichtiidae", "iniidae", "kogiidae", "lipotidae",
  "monodontidae", "neobalaenidae", "phocoenidae", "physeteridae", "platanistidae", "pontoporiidae", "ziphiidae",
];
/** Butterflies are a handful of Lepidoptera families; every other one is a moth. */
const BUTTERFLY_FAMILIES = ["hedylidae", "hesperiidae", "lycaenidae", "nymphalidae", "papilionidae", "pieridae", "riodinidae"];

const isSnake = inFamilies(...SNAKE_FAMILIES);
const isCetacean = inFamilies(...CETACEAN_FAMILIES);
const LICHEN_ORDERS = [
  "acarosporales", "arthoniales", "baeomycetales", "caliciales", "candelariales", "graphidales", "gyalectales",
  "lecanorales", "lecideales", "lichinales", "ostropales", "peltigerales", "pertusariales", "pyrenulales", "rhizocarpales",
  "teloschistales", "trypetheliales", "umbilicariales", "verrucariales",
];

/**
 * In the order the chips are drawn: what people come to see first (the cats
 * before the rodents, the birds of prey before the songbirds), and each in the
 * same place from one checklist to the next. A count would put Bats and Rodents
 * first on safari and Songbirds and Moths first nearly everywhere.
 */
export const CHECKLIST_KINDS: readonly Kind[] = [
  // Mammals. Not "Carnivores": that's lions and wild dogs to most people, not a
  // mongoose or an otter, so the order is split three ways the field guides split it.
  { group: "mammals", id: "cats", name: "Cats", test: inFamilies("felidae") },
  { group: "mammals", id: "dogs", name: "Dogs, foxes & hyenas", test: inFamilies("canidae", "hyaenidae") },
  { group: "mammals", id: "bears", name: "Bears", test: inFamilies("ursidae") },
  {
    group: "mammals",
    id: "hoofed",
    name: "Antelope, deer & other hoofed",
    test: (s) => inOrders("artiodactyla", "perissodactyla")(s) && !isCetacean(s),
  },
  { group: "mammals", id: "primates", name: "Monkeys & apes", test: inOrders("primates") },
  {
    group: "mammals",
    id: "small-carnivores",
    name: "Small carnivores",
    test: inFamilies("mustelidae", "herpestidae", "viverridae", "eupleridae", "nandiniidae", "procyonidae", "mephitidae", "ailuridae", "prionodontidae"),
  },
  {
    group: "mammals",
    id: "marine-mammals",
    name: "Whales, dolphins & seals",
    test: (s) => isCetacean(s) || inFamilies("phocidae", "otariidae", "odobenidae")(s),
  },
  {
    group: "mammals",
    id: "marsupials",
    name: "Marsupials",
    test: inOrders("didelphimorphia", "diprotodontia", "dasyuromorphia", "peramelemorphia", "paucituberculata", "microbiotheria", "notoryctemorphia"),
  },
  { group: "mammals", id: "rodents", name: "Rodents & rabbits", test: inOrders("rodentia", "lagomorpha") },
  { group: "mammals", id: "bats", name: "Bats", test: inOrders("chiroptera") },
  // Birds: the field guides' shape groups.
  { group: "birds", id: "raptors", name: "Birds of prey", test: inOrders("accipitriformes", "falconiformes", "cathartiformes") },
  { group: "birds", id: "owls", name: "Owls", test: inOrders("strigiformes") },
  {
    group: "birds",
    id: "herons",
    name: "Herons, storks & ibises",
    test: inFamilies("ardeidae", "ciconiidae", "threskiornithidae", "scopidae", "balaenicipitidae"),
  },
  { group: "birds", id: "waterfowl", name: "Ducks & geese", test: inOrders("anseriformes") },
  { group: "birds", id: "gamebirds", name: "Gamebirds", test: inOrders("galliformes") },
  {
    group: "birds",
    id: "kingfishers",
    name: "Kingfishers & bee-eaters",
    test: inFamilies("alcedinidae", "meropidae", "coraciidae", "brachypteraciidae", "momotidae", "todidae"),
  },
  { group: "birds", id: "parrots", name: "Parrots", test: inOrders("psittaciformes") },
  { group: "birds", id: "hummingbirds", name: "Hummingbirds", test: inFamilies("trochilidae") },
  { group: "birds", id: "woodpeckers", name: "Woodpeckers", test: inFamilies("picidae") },
  { group: "birds", id: "pigeons", name: "Pigeons & doves", test: inOrders("columbiformes") },
  {
    group: "birds",
    id: "waders",
    name: "Waders",
    test: inFamilies(
      "charadriidae", "scolopacidae", "haematopodidae", "recurvirostridae", "burhinidae", "glareolidae", "jacanidae",
      "rostratulidae", "dromadidae", "ibidorhynchidae", "chionidae", "pedionomidae", "thinocoridae",
    ),
  },
  { group: "birds", id: "gulls", name: "Gulls & terns", test: inFamilies("laridae", "stercorariidae") },
  {
    group: "birds",
    id: "seabirds",
    name: "Seabirds",
    // Not cormorants and darters: a Reed Cormorant on an inland dam is no seabird.
    test: (s) => inOrders("procellariiformes", "sphenisciformes", "phaethontiformes")(s) || inFamilies("sulidae", "fregatidae", "alcidae")(s),
  },
  { group: "birds", id: "songbirds", name: "Songbirds", test: inOrders("passeriformes") },
  // Reptiles
  { group: "reptiles", id: "snakes", name: "Snakes", test: isSnake },
  {
    group: "reptiles",
    id: "lizards",
    name: "Lizards & geckos",
    test: (s) => inOrders("squamata")(s) && !isSnake(s) && !inFamilies(...AMPHISBAENIAN_FAMILIES)(s),
  },
  { group: "reptiles", id: "turtles", name: "Turtles & tortoises", test: inOrders("testudines") },
  { group: "reptiles", id: "crocodiles", name: "Crocodiles & alligators", test: inOrders("crocodylia") },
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
      "myliobatiformes", "rajiformes", "torpediniformes", "rhinopristiformes", "chimaeriformes",
    ),
  },
  { group: "fishes", id: "salmon", name: "Salmon & trout", test: inOrders("salmoniformes") },
  { group: "fishes", id: "cichlids", name: "Cichlids", test: inFamilies("cichlidae") },
  { group: "fishes", id: "catfishes", name: "Catfishes", test: inOrders("siluriformes") },
  { group: "fishes", id: "carps", name: "Carps & minnows", test: inOrders("cypriniformes") },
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
  { group: "invertebrates", id: "dragonflies", name: "Dragonflies & damselflies", test: inGroups("dragonflies_and_damselflies") },
  {
    group: "invertebrates",
    id: "bees",
    name: "Bees & wasps",
    test: (s) => inOrders("hymenoptera")(s) && !inFamilies("formicidae")(s),
  },
  { group: "invertebrates", id: "ants", name: "Ants", test: inFamilies("formicidae") },
  { group: "invertebrates", id: "beetles", name: "Beetles", test: inGroups("beetles") },
  { group: "invertebrates", id: "ladybirds", name: "Ladybirds", test: inFamilies("coccinellidae") },
  { group: "invertebrates", id: "spiders", name: "Spiders & scorpions", test: inOrders("araneae", "scorpiones") },
  // By class: a third of the gastropods in the data have no order.
  { group: "invertebrates", id: "snails", name: "Snails & slugs", test: (s) => lower(s.className) === "gastropoda" },
  // Mostly crabs, crayfish and shrimps; lobsters are a few in every ten.
  { group: "invertebrates", id: "crabs", name: "Crabs, crayfish & shrimps", test: inOrders("decapoda") },
  // Plants: trees and shrubs by how they grow (the route's plantForm), the rest by family.
  { group: "plantae", id: "trees", name: "Trees", test: (s) => s.form === "tree" },
  { group: "plantae", id: "shrubs", name: "Shrubs", test: (s) => s.form === "shrub" },
  { group: "plantae", id: "orchids", name: "Orchids", test: inFamilies("orchidaceae") },
  { group: "plantae", id: "succulents", name: "Cacti & succulents", test: inFamilies("cactaceae", "aizoaceae", "crassulaceae") },
  { group: "plantae", id: "grasses", name: "Grasses, sedges & rushes", test: inFamilies("poaceae", "cyperaceae", "juncaceae") },
  { group: "plantae", id: "ferns", name: "Ferns", test: inGroups("ferns_and_allies") },
  { group: "plantae", id: "conifers", name: "Conifers", test: inOrders("pinales", "cupressales", "araucariales") },
  // The IUCN group holds the liverworts and hornworts too.
  { group: "plantae", id: "mosses", name: "Mosses & liverworts", test: inGroups("mosses") },
  // Fungi
  { group: "fungi", id: "mushrooms", name: "Mushrooms & toadstools", test: inOrders("agaricales", "boletales", "russulales", "cantharellales") },
  { group: "fungi", id: "brackets", name: "Bracket fungi", test: inOrders("polyporales", "hymenochaetales") },
  { group: "fungi", id: "lichens", name: "Lichens", test: inOrders(...LICHEN_ORDERS) },
];

/** Fewer than this here, and a kind isn't worth a chip: it narrows to a line or two. */
const KIND_MIN = 3;

export const kindById = (id: string | null) => (id ? CHECKLIST_KINDS.find((k) => k.id === id) : undefined);

/**
 * The kinds of a broad group worth a chip in this list, in CHECKLIST_KINDS' order:
 * those with a few species here, and not all of the group (a chip that leaves the
 * list as it was narrows nothing).
 */
export function kindCounts(group: string, species: readonly ChecklistSpecies[]): [kind: Kind, count: number][] {
  const inGroup = species.length;
  return CHECKLIST_KINDS.filter((k) => k.group === group)
    .map((k) => [k, species.filter(k.test).length] as [Kind, number])
    .filter(([, n]) => n >= KIND_MIN && n < inGroup);
}

/**
 * A list kept before the class and a plant's growth were carried, which the
 * Snails, Trees and Shrubs chips would read as having none. Every fresh row
 * has a class, if only null.
 */
export const lacksKindFields = (species: readonly ChecklistSpecies[]) =>
  species.length > 0 && species.every((s) => s.className === undefined);
