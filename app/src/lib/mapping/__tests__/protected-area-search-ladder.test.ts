import { afterEach, describe, expect, it, vi } from "vitest";
import { searchProtectedAreas } from "../protected-area-search";

const row = (site_id: number, name: string, rep_area = 1) => ({ attributes: { site_id, name, name_eng: name, desig_eng: "National Park", desig_type: "National", iso3: "ESP", rep_area } });

/** Answers each request in turn, and keeps the `where` it was asked. */
function answers(...bodies: unknown[]) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(new URL(url).searchParams.get("where") ?? "");
    const body = bodies[asked.length - 1];
    if (body === undefined) throw new Error("asked more than expected");
    return { ok: true, json: async () => body };
  }));
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe("searchProtectedAreas", () => {
  it("asks nothing of a name under three characters", async () => {
    const asked = answers();
    expect(await searchProtectedAreas("kr")).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("asks once when the name as spelt is found", async () => {
    const asked = answers({ features: [row(873, "Kruger National Park")] });
    expect((await searchProtectedAreas("Kruger")).map((h) => h.siteId)).toEqual(["873"]);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("'%KR_G_R%'");
  });

  it("asks for a marked consonant only when the plain spelling finds nothing", async () => {
    const asked = answers({ features: [row(1, "Dunoon")] }, { features: [row(2, "Doñana")] });
    expect((await searchProtectedAreas("Donana")).map((h) => h.name)).toEqual(["Doñana"]);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain("'%D_Ñ_N_%'");
  });

  it("asks for the exact name when the names containing it are more than a request returns", async () => {
    const asked = answers({ features: [row(1, "Uluru Big", 900)], exceededTransferLimit: true }, { features: [row(2, "Uluru", 4)] });
    expect((await searchProtectedAreas("Uluru")).map((h) => h.siteId)).toEqual(["2", "1"]);
    expect(asked[1]).toContain("LIKE '_L_R_'");
  });

  it("asks only for the exact name when there is too little to search by", async () => {
    const asked = answers({ features: [row(2, "Eua", 4)] });
    expect((await searchProtectedAreas("Eua")).map((h) => h.siteId)).toEqual(["2"]);
    expect(asked).toEqual(["UPPER(name) LIKE '___' OR UPPER(name_eng) LIKE '___'"]);
  });

  it("fails when the service does", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
    await expect(searchProtectedAreas("Kruger")).rejects.toThrow(/503/);
  });
});
