import { describe, it, expect } from "vitest";
import { parseSavedTextSearches, toggleSavedTextSearch, MAX_SAVED_TEXT_SEARCHES } from "../useSavedTextSearches";

describe("saved text searches", () => {
  it("saves newest first, and saving a saved search removes it", () => {
    const one = toggleSavedTextSearch([], { q: "chytrid", fuzzy: false });
    const two = toggleSavedTextSearch(one, { q: '"cave roost"', fuzzy: false });
    expect(two.map((s) => s.q)).toEqual(['"cave roost"', "chytrid"]);
    expect(toggleSavedTextSearch(two, { q: "chytrid", fuzzy: false }).map((s) => s.q)).toEqual(['"cave roost"']);
  });

  it("keeps the same words with and without close spellings apart", () => {
    const list = toggleSavedTextSearch([{ q: "limstone", fuzzy: false }], { q: "limstone", fuzzy: true });
    expect(list).toHaveLength(2);
  });

  it("keeps at most the limit, dropping the oldest", () => {
    let list = [] as ReturnType<typeof parseSavedTextSearches>;
    for (let i = 0; i < MAX_SAVED_TEXT_SEARCHES + 3; i++) list = toggleSavedTextSearch(list, { q: `term${i}`, fuzzy: false });
    expect(list).toHaveLength(MAX_SAVED_TEXT_SEARCHES);
    expect(list[0].q).toBe(`term${MAX_SAVED_TEXT_SEARCHES + 2}`);
  });

  it("reads back only well-formed entries, and nothing from junk", () => {
    expect(parseSavedTextSearches('[{"q":"chytrid","fuzzy":true},{"q":1},{"q":"x"},null]')).toEqual([{ q: "chytrid", fuzzy: true }]);
    expect(parseSavedTextSearches("not json")).toEqual([]);
    expect(parseSavedTextSearches('{"q":"a"}')).toEqual([]);
    expect(parseSavedTextSearches(null)).toEqual([]);
  });
});
