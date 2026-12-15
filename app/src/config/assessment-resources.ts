/**
 * The Resources tab: Kew's list of sources for researching a plant's Red List
 * assessment ("Resources for IUCN conservation assessment species research",
 * issue #506), under the assessment sections it is organised by.
 *
 * Each site is defined once and listed under every section that names it.
 * `search` builds a link to the site's own search for the species, where the
 * site takes a name in its URL; the rest link to the site. `here` names where
 * the dashboard itself already shows that source. The list's sources that
 * aren't websites (experts, herbarium specimens, floras ...) are each section's
 * `offline`, so nothing in it is dropped.
 *
 * Checked 2026-12-15: WCVP and WCSP now both redirect to POWO, so they are one
 * entry; Global Forest Watch is now Global Nature Watch; DOPA Explorer
 * redirects to the JRC's Global Biodiversity Data Viewer; Falling Rain answers
 * on http only. "PAU teams collated resources" is Kew-internal and left out.
 */

/** Where in the dashboard a source already is: a tab of the species panel, and what to look for there. */
export interface InDashboard {
  tab: "gbif" | "literature" | "cites";
  label: string;
}

export interface Resource {
  name: string;
  url: string;
  /** The site's search for one species, where its URL takes a name. */
  search?: (name: string) => string;
  /** A short qualifier shown after the name. */
  note?: string;
  here?: InDashboard;
}

/** The genus and the epithet, for a site that asks for them apart. */
function genusEpithet(name: string): [string, string] {
  const [genus = "", epithet = ""] = name.trim().split(/\s+/);
  return [genus, epithet];
}

const q = encodeURIComponent;
const bgci = (page: string) => (name: string) => {
  const [g, e] = genusEpithet(name);
  return `https://tools.bgci.org/${page}?action=Find&ftrGenus=${q(g)}&ftrSpecies=${q(e)}`;
};

const MAP = (overlay: string): InDashboard => ({ tab: "gbif", label: `GBIF map, ${overlay} overlay` });

export const RESOURCES = {
  powo: {
    name: "Plants of the World Online", url: "https://powo.science.kew.org/", note: "incl. WCVP and WCSP",
    search: (n) => `https://powo.science.kew.org/results?q=${q(n)}`,
    here: { tab: "gbif", label: "GBIF map, POWO native range" },
  },
  ipni: { name: "International Plant Names Index", url: "https://www.ipni.org/", search: (n) => `https://www.ipni.org/?q=${q(n)}` },
  gbif: { name: "GBIF", url: "https://www.gbif.org/", here: { tab: "gbif", label: "GBIF tab" } },
  bhl: {
    name: "Biodiversity Heritage Library", url: "https://www.biodiversitylibrary.org/",
    search: (n) => `https://www.biodiversitylibrary.org/search?searchTerm=${q(n)}`,
    here: { tab: "literature", label: "Literature tab" },
  },
  reflora: { name: "Flora e Funga do Brasil (Reflora)", url: "https://floradobrasil.jbrj.gov.br/consulta/" },
  georeferencing: { name: "georeferencing.org", url: "https://georeferencing.org/" },
  fuzzyg: { name: "Fuzzy Gazetteer", url: "https://isodp.hof-university.de/fuzzyg/query/" },
  fallingrain: { name: "Falling Rain", url: "http://www.fallingrain.com/world/" },
  geolocate: { name: "GEOLocate", url: "https://www.geo-locate.org/" },
  geonames: { name: "GeoNames", url: "https://www.geonames.org/" },
  googleEarth: { name: "Google Earth", url: "https://earth.google.com/web/" },
  peakery: { name: "Peakery", url: "https://peakery.com/", note: "mountains" },
  malesian: { name: "Malesian collectors", url: "https://www.nationaalherbarium.nl/FMCollectors/", note: "routes" },
  pcl: { name: "Perry-Castañeda historical maps", url: "https://maps.lib.utexas.edu/maps/historical/" },
  scholar: { name: "Google Scholar", url: "https://scholar.google.com/", search: (n) => `https://scholar.google.com/scholar?q=${q(`"${n}"`)}` },
  naturemap: { name: "Nature Map Explorer", url: "https://explorer.naturemap.earth/", note: "incl. the IUCN habitat map", here: MAP("Habitat") },
  ecoregions: {
    name: "WWF Terrestrial Ecoregions", url: "https://www.worldwildlife.org/publications/terrestrial-ecoregions-of-the-world",
    here: MAP("Ecoregions"),
  },
  gfw: { name: "Global Forest Watch", url: "https://globalnaturewatch.org/", note: "now Global Nature Watch", here: MAP("Forest loss") },
  kba: { name: "Key Biodiversity Areas", url: "https://www.keybiodiversityareas.org/" },
  iba: { name: "Important Bird Areas", url: "https://datazone.birdlife.org/site/search", note: "BirdLife" },
  dopa: {
    name: "DOPA Explorer", url: "https://knowledge-for-policy.ec.europa.eu/biodiversity/gbdv_en",
    note: "now the Global Biodiversity Data Viewer",
  },
  bgciThreat: { name: "BGCI ThreatSearch", url: "https://tools.bgci.org/threat_search.php", search: bgci("threat_search.php") },
  bgciPlant: { name: "BGCI PlantSearch", url: "https://tools.bgci.org/plant_search.php", search: bgci("plant_search.php"), note: "ex situ collections" },
  glc2000: { name: "GLC 2000 land cover", url: "https://forobs.jrc.ec.europa.eu/glc2000" },
  unesco: { name: "UNESCO state of conservation reports", url: "https://whc.unesco.org/en/soc/" },
  cbd: { name: "CBD country reports", url: "https://www.cbd.int/reports" },
  protectedPlanet: {
    name: "Protected Planet", url: "https://www.protectedplanet.net/", note: "WDPA, management plans",
    here: MAP("Protected areas"),
  },
  ejatlas: { name: "EJAtlas", url: "https://ejatlas.org/", note: "environmental justice" },
  cabi: { name: "CABI Compendium", url: "https://www.cabidigitallibrary.org/product/qc" },
  mpns: { name: "Medicinal Plant Names Services", url: "https://mpns.science.kew.org/mpns-portal/" },
  usefulTropical: {
    name: "Useful Tropical Plants", url: "https://tropical.theferns.info/", note: "Ken Fern",
    search: (n) => `https://tropical.theferns.info/viewtropical.php?id=${genusEpithet(n).filter(Boolean).map(q).join("+")}`,
  },
  prota: { name: "PROTA4U", url: "https://www.prota4u.org/", note: "Africa" },
  prosea: { name: "PROSEA", url: "https://proseanet.org/", note: "South-East Asia" },
  cwr: { name: "Crop Wild Relatives", url: "https://cwr.croptrust.org/", note: "Crop Trust" },
  grinCwr: { name: "USDA GRIN: crop wild relatives", url: "https://npgsweb.ars-grin.gov/gringlobal/taxon/taxonomysearchcwr" },
  grinWep: { name: "USDA GRIN: world economic plants", url: "https://npgsweb.ars-grin.gov/gringlobal/taxon/taxonomysearchWEP" },
  grin: { name: "USDA GRIN", url: "https://npgsweb.ars-grin.gov/gringlobal/taxon/taxonomysearch", note: "seed accessions" },
  msb: { name: "Millennium Seed Bank data warehouse", url: "https://msbp.kew.org/msbp/Home" },
  speciesPlus: { name: "CITES and Species+", url: "https://speciesplus.net/", here: { tab: "cites", label: "CITES tab" } },
  genesys: { name: "Genesys", url: "https://www.genesys-pgr.org/", note: "seed accessions" },
  svalbard: { name: "Svalbard Global Seed Vault", url: "https://seedvault.nordgen.org/" },
} satisfies Record<string, Resource>;

export type ResourceId = keyof typeof RESOURCES;

export interface ResourceSection {
  title: string;
  resources: ResourceId[];
  /** The list's sources for this section that aren't websites. */
  offline?: string[];
}

export const RESOURCE_SECTIONS: ResourceSection[] = [
  { title: "Taxonomy", resources: ["powo", "ipni"], offline: ["experts"] },
  {
    title: "Distribution",
    resources: ["powo", "gbif", "bhl", "reflora", "georeferencing", "fuzzyg", "fallingrain", "geolocate", "geonames", "googleEarth", "peakery", "malesian", "pcl"],
    offline: ["experts", "herbarium specimens", "protologues", "floras and checklists"],
  },
  {
    title: "Habitat and ecology",
    resources: ["scholar", "naturemap", "ecoregions", "gfw"],
    offline: ["experts", "herbarium specimens", "floras", "protologues", "Red Data Books", "family revisions"],
  },
  {
    title: "Threats",
    resources: ["kba", "iba", "dopa", "scholar", "ecoregions", "googleEarth", "bgciThreat", "glc2000", "gfw", "unesco", "cbd", "protectedPlanet", "ejatlas"],
    offline: ["Red Data Books", "government websites"],
  },
  { title: "Population", resources: ["scholar"], offline: ["herbarium specimens", "experts"] },
  { title: "Uses", resources: ["cabi", "mpns", "usefulTropical", "prota", "prosea", "cwr", "grinCwr", "grinWep"], offline: ["herbarium specimens"] },
  {
    title: "Conservation",
    resources: ["protectedPlanet", "msb", "speciesPlus", "dopa", "bgciPlant", "bgciThreat", "cwr", "grin", "genesys", "svalbard"],
  },
];

/** The groups the list is for: vascular plants, which POWO, WCVP and IPNI cover (mosses and algae they don't). */
export const RESOURCE_TAXON_GROUPS: readonly string[] = ["flowering_plants", "gymnosperms", "ferns_and_allies"];

export const hasResources = (taxonGroup: string | null | undefined) => taxonGroup != null && RESOURCE_TAXON_GROUPS.includes(taxonGroup);
