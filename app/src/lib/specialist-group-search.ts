/**
 * IUCN SSC Specialist Groups by name, for the search box: "turtle" finds the
 * Tortoise and Freshwater Turtle and the Marine Turtle Specialist Groups.
 * Answered in the browser from the taxonomy the page already has.
 */
import { SPECIALIST_GROUP_IDS, findNode } from "./taxonomy-utils";
import { foldWords } from "./people-search";

// The groups people search for: the catch-alls ("No / Other SSC Group") are
// what's left over, not a group anyone would name.
const GROUPS = SPECIALIST_GROUP_IDS.flatMap((id) => {
  const node = findNode(id);
  if (!node || node.catchAll) return [];
  // "Specialist" and "Group" are every group's: matching them would offer all 119.
  const words = foldWords(node.name).filter((w) => w !== "specialist" && w !== "group");
  return [{ id, name: node.name, words }];
});

/**
 * Groups whose name has a word starting with each word of the query, best
 * first (the name's own first word matching), at most `limit`.
 */
export function suggestSpecialistGroups(query: string, limit = 3): { id: string; name: string }[] {
  // "RLA" is how the Specialist Group page shortens "Red List Authority".
  const q = foldWords(query).filter((w) => w !== "specialist" && w !== "group" && w !== "sg" && w !== "rla");
  if (q.join("").length < 2) return [];
  return GROUPS.filter((g) => q.every((w) => g.words.some((n) => n.startsWith(w))))
    .sort((a, b) => Number(b.words[0].startsWith(q[0])) - Number(a.words[0].startsWith(q[0])) || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ id, name }) => ({ id, name }));
}
