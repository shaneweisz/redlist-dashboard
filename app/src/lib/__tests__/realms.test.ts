import { describe, it, expect } from "vitest";
import { parseRealms, realmsQs } from "@/lib/realms";

describe("parseRealms", () => {
  it("keeps known realms in a fixed order and drops the rest", () => {
    expect(parseRealms("Marine, Terrestrial,Lava")).toEqual(["Terrestrial", "Marine"]);
  });

  it("is empty for nothing", () => {
    expect(parseRealms(null)).toEqual([]);
    expect(parseRealms("")).toEqual([]);
  });
});

describe("realmsQs", () => {
  it("builds the systems= parameter the routes read", () => {
    expect(realmsQs(new Set(["Marine", "Freshwater"]))).toBe("systems=Freshwater%2CMarine");
  });

  it("is empty when nothing known is picked", () => {
    expect(realmsQs([])).toBe("");
    expect(realmsQs(["Lava"])).toBe("");
  });
});
