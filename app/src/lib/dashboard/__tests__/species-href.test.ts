import { describe, it, expect } from "vitest";
import { speciesHref } from "../species-href";

const params = (href: string) => new URLSearchParams(href.slice(href.indexOf("?")));

describe("speciesHref", () => {
  it("opens an assessed species in the Assessed view, at the tab asked for", () => {
    const p = params(speciesHref({ species_key: "sis-9194", category: "LC", taxon_id: "mammals", node_id: "mammals~artiodactyla~giraffidae" }, "gbif"));
    expect(p.get("species")).toBe("sis-9194");
    expect(p.get("tab")).toBe("gbif");
    expect(p.get("view")).toBeNull();
    // Its family where the taxa tree has it loaded (in the app), else its group.
    expect(p.get("taxa")).toMatch(/^mammals/);
  });

  it("opens a species awaiting assessment in the Awaiting view, beside its group without a node", () => {
    const p = params(speciesHref({ species_key: "col-874LN", category: "NE", taxon_id: "mammals" }));
    expect(p.get("view")).toBe("new-assessments");
    expect(p.get("taxa")).toBe("mammals");
    expect(p.get("species")).toBe("col-874LN");
  });
});
