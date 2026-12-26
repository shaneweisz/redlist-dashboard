import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFilterParams } from "@/hooks/useFilterParams";

/** The history writes each setter makes: one user action, one entry at most. */
let writes: string[];
let params: ReturnType<typeof useFilterParams>;

beforeEach(() => {
  writes = [];
  const location = { pathname: "/", search: "" };
  const write = (kind: string) => (_state: unknown, _: string, url: string) => {
    writes.push(`${kind} ${url}`);
    location.search = url.replace(/^[^?]*/, "");
  };
  // Rendered before `window` is there, as on the server.
  renderToString(createElement(function Probe() { params = useFilterParams(); return null; }));
  vi.stubGlobal("window", { location, history: { pushState: write("push"), replaceState: write("replace") } });
});
afterEach(() => vi.unstubAllGlobals());

describe("history entries", () => {
  it("opens a taxon in one entry", async () => {
    params.exitLayoutModeForTaxon("mammals", null);
    await Promise.resolve();
    expect(writes).toEqual(["push /?taxa=mammals"]);
  });

  it("gives each setter the state the one before it left, before any render", async () => {
    params.setSelectedCategories(new Set(["CR"]));
    params.setSelectedCategories((prev) => new Set([...prev, "EN"]));
    await Promise.resolve();
    expect(writes).toEqual(["replace /?categories=CR", "replace /?categories=CR,EN"]);
  });

  it("writes nothing for a change that changes nothing", async () => {
    params.setSpeciesParam(null);
    await Promise.resolve();
    expect(writes).toEqual([]);
  });
});
