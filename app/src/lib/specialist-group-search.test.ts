import { describe, expect, it } from "vitest";
import { suggestSpecialistGroups } from "./specialist-group-search";
import { shortGroupName } from "./summary/ssc";
import { findNode, SPECIALIST_GROUP_IDS } from "./taxonomy-utils";

describe("suggestSpecialistGroups", () => {
  // The Specialist Group page has no filter of its own: this is how a group is found by name.
  it("finds every named group by its full name and by the one its page lists", () => {
    const missed = SPECIALIST_GROUP_IDS.map((id) => findNode(id)!).filter((group) => !group.catchAll).flatMap(({ id, name }) =>
      [name, shortGroupName(name)].filter((query) => !suggestSpecialistGroups(query).some((found) => found.id === id)));
    expect(missed).toEqual([]);
  });
});
