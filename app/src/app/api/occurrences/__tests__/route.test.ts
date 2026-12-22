import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/data/occurrence-taxa", () => ({ occurrenceTaxa: vi.fn() }));
vi.mock("@/lib/gbif-live-keys", () => ({ liveGbifKeys: vi.fn(), setKeys: vi.fn() }));

import { GET } from "../route";
import { occurrenceTaxa } from "@/lib/data/occurrence-taxa";

const status = async (qs: string) => (await GET(new NextRequest(`http://localhost/api/occurrences?${qs}`))).status;

describe("/api/occurrences parameters", () => {
  it("answers 400 for a limit or offset that is not a usable number", async () => {
    // These used to fetch nothing and come back 200 with total: 0, cacheable:
    // "this species has no records".
    for (const qs of ["limit=abc", "limit=-5", "limit=0", "limit=1.5", "offset=abc", "offset=-1"]) {
      expect(await status(`speciesKey=3Y3C6&${qs}`), qs).toBe(400);
    }
    expect(occurrenceTaxa).not.toHaveBeenCalled();
  });

  it("answers 400 for an area that is not one, rather than the whole species", async () => {
    expect(await status("speciesKey=3Y3C6&area=1,2,3")).toBe(400);
    expect(await status("speciesKey=3Y3C6&area=")).toBe(400);
  });

  it("answers 400 for a species key that is not one", async () => {
    expect(await status("limit=10")).toBe(400);
    expect(await status("speciesKey=a%20b")).toBe(400);
  });
});
