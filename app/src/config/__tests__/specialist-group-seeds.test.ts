import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { describe, expect, it } from "vitest";
import { parseCsv, readSpecialistGroupSeeds, seedsJson, SEEDS_JSON } from "../../../scripts/lib/specialist-group-seeds";
import { NODE_INDEX, isSpecialistGroup } from "@/lib/taxonomy-utils";

describe("Specialist Group seeds", () => {
  it("the app's JSON is the seeds as they stand (run `npm run seeds:json` after editing them)", () => {
    expect(fs.readFileSync(SEEDS_JSON, "utf-8")).toBe(seedsJson(readSpecialistGroupSeeds()));
  });

  it("every group in the seeds is a Specialist Group of the tree, and no other node is", () => {
    const ids = readSpecialistGroupSeeds().groups.map((g) => g.id);
    expect([...NODE_INDEX.keys()].filter(isSpecialistGroup)).toEqual(ids);
  });

  it("leaves names, links and notes out of the rules hash, so editing them needs no resync", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-seeds-"));
    const src = readSpecialistGroupSeeds().rulesHash;
    for (const f of ["specialist_groups.csv", "specialist_group_rules.csv"]) fs.copyFileSync(`${__dirname}/../../../scripts/sync/dbt/seeds/${f}`, `${dir}/${f}`);
    const groups = fs.readFileSync(`${dir}/specialist_groups.csv`, "utf-8");
    fs.writeFileSync(`${dir}/specialist_groups.csv`, groups.replace("African Elephant Specialist Group", "Renamed"));
    expect(readSpecialistGroupSeeds(dir).rulesHash).toBe(src);
    const rules = fs.readFileSync(`${dir}/specialist_group_rules.csv`, "utf-8");
    fs.writeFileSync(`${dir}/specialist_group_rules.csv`, rules.replace("ssc-african-elephant,in,genus,loxodonta", "ssc-african-elephant,in,genus,mammuthus"));
    expect(readSpecialistGroupSeeds(dir).rulesHash).not.toBe(src);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("parseCsv", () => {
  it("reads quoted fields with commas, quotes and newlines", () => {
    expect(parseCsv('a,b\n1,"x, ""y""\nz"\r\n2,\n')).toEqual([{ a: "1", b: 'x, "y"\nz' }, { a: "2", b: "" }]);
  });

  it("refuses a row with the wrong number of fields", () => {
    expect(() => parseCsv("a,b\n1,2,3\n")).toThrow(/row 2/);
  });
});
