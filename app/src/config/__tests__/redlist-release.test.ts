import { describe, expect, it } from "vitest";
import { REDLIST_RELEASE, REDLIST_TABLE_1A_URL } from "../redlist-release";

describe("REDLIST_TABLE_1A_URL", () => {
  // Written out whole (IUCN's CDN path has a hash in it), so it doesn't move
  // with REDLIST_RELEASE on its own: this fails until it is pasted in again.
  it("is the Table 1a of the release the dashboard is built on", () => {
    expect(REDLIST_TABLE_1A_URL).toMatch(/^https:\/\//);
    expect(REDLIST_TABLE_1A_URL.toLowerCase()).toContain(`/${REDLIST_RELEASE}_rl_table_1a.pdf`);
  });
});
