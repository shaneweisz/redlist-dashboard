import { describe, expect, it } from "vitest";
import { findNode, remitExceptions, type FilterRank } from "@/lib/taxonomy-utils";

const of = (id: string, rank: FilterRank) => remitExceptions(findNode(id)!.filter, rank);

describe("remitExceptions", () => {
  it("names what a group holds only part of, on both sides", () => {
    expect(of("ssc-polar-bear", "genus")).toEqual({ only: ["Ursus maritimus"], excludes: [] });
    expect(of("ssc-bear", "genus")).toEqual({ only: [], excludes: ["Ursus maritimus"] });
  });
  it("is empty where the table says it all", () => {
    expect(of("ssc-bat", "family")).toEqual({ only: [], excludes: [] });
  });
  it("leaves out what the table itself shows missing", () => {
    // Antelope SG is without Bos and other genera, and its table is by genus.
    expect(of("ssc-antelope", "genus").excludes).toEqual([]);
  });
  it("does not name species left out of whole orders", () => {
    expect(of("ssc-shark", "order").excludes).toEqual([]);
  });
});
