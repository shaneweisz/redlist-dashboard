import { describe, expect, it } from "vitest";
import { pageOfIndex, speciesStep } from "./species-step";

const list = ["a", "b", "c"].map((species_key) => ({ species_key }));

describe("speciesStep", () => {
  it("gives the neighbours of a species in the middle", () => {
    expect(speciesStep(list, "b")).toEqual({ index: 1, previous: "a", next: "c" });
  });
  it("has no previous at the start and no next at the end", () => {
    expect(speciesStep(list, "a")).toEqual({ index: 0, previous: null, next: "b" });
    expect(speciesStep(list, "c")).toEqual({ index: 2, previous: "b", next: null });
  });
  it("goes nowhere from a species outside the list, or from none", () => {
    expect(speciesStep(list, "z")).toEqual({ index: -1, previous: null, next: null });
    expect(speciesStep(list, null)).toEqual({ index: -1, previous: null, next: null });
    expect(speciesStep([], "a")).toEqual({ index: -1, previous: null, next: null });
  });
  it("has neither neighbour in a list of one", () => {
    expect(speciesStep([{ species_key: "a" }], "a")).toEqual({ index: 0, previous: null, next: null });
  });
});

describe("pageOfIndex", () => {
  it("finds the page a position falls on", () => {
    expect(pageOfIndex(0, 10)).toBe(1);
    expect(pageOfIndex(9, 10)).toBe(1);
    expect(pageOfIndex(10, 10)).toBe(2);
    expect(pageOfIndex(25, 10)).toBe(3);
  });
  it("is the first page for no position", () => {
    expect(pageOfIndex(-1, 10)).toBe(1);
    expect(pageOfIndex(5, 0)).toBe(1);
  });
});
