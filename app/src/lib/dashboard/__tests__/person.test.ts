import { describe, it, expect } from "vitest";
import { initials, personSummary, singlePerson } from "../person";

const empty = () => ({ assessors: new Set<string>(), reviewers: new Set<string>(), facilitators: new Set<string>(), contributors: new Set<string>(), institutions: new Set<string>() });

describe("singlePerson", () => {
  it("is the one name on one credit line", () => {
    expect(singlePerson({ ...empty(), reviewers: new Set(["Cox, N.A."]) })).toEqual({ name: "Cox, N.A.", role: "reviewers" });
  });

  it("is nobody with no name, two names, or one name on two lines", () => {
    expect(singlePerson(empty())).toBeNull();
    expect(singlePerson({ ...empty(), reviewers: new Set(["Cox, N.A.", "Bowles, P."]) })).toBeNull();
    expect(singlePerson({ ...empty(), reviewers: new Set(["Cox, N.A."]), assessors: new Set(["Cox, N.A."]) })).toBeNull();
  });
});

describe("initials", () => {
  it("puts the given name's first", () => {
    expect(initials("Cox, N.A.")).toBe("NC");
    expect(initials("Al Abdali, F.S.H.")).toBe("FA");
    expect(initials("Müller, Ö.")).toBe("ÖM");
  });

  it("takes an institution's first two words", () => {
    expect(initials("BirdLife International")).toBe("BI");
    expect(initials("IUCN")).toBe("I");
  });
});

describe("personSummary", () => {
  const row = (over: Partial<Record<string, string | null>>) => ({
    assessment_date: "2024-01-01",
    latest_assessors: null, latest_reviewers: null, latest_facilitators: null, latest_contributors: null, latest_institutions: null,
    ...over,
  });

  it("counts each credit line, largest first, and the shown line's outdated", () => {
    const rows = [
      row({ latest_reviewers: "Cox, N.A.", assessment_date: "2008-05-01" }),
      row({ latest_reviewers: "Cox, N.A. & Bowles, P." }),
      row({ latest_facilitators: "Cox, N.A." }),
      row({ latest_reviewers: "Bowles, P." }),
    ];
    const s = personSummary(rows, "Cox, N.A.", "reviewers", new Date("2026-12-01"));
    expect(s.roles).toEqual([{ role: "reviewers", count: 2 }, { role: "facilitators", count: 1 }]);
    expect(s.outdated).toBe(1);
  });

  it("matches the name exactly, as the filter does", () => {
    const s = personSummary([row({ latest_reviewers: "Cox, N.B." }), row({ latest_reviewers: "Coxon, N.A." })], "Cox, N.A.", "reviewers");
    expect(s.roles).toEqual([]);
  });
});
