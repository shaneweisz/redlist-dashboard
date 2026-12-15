import { describe, it, expect } from "vitest";
import { specialistGroupLabel } from "../taxonomy-utils";

describe("specialistGroupLabel", () => {
  it("names a group by its own name", () => {
    expect(specialistGroupLabel("ssc-cat")).toBe("Cat Specialist Group");
  });

  it("tells each section's catch-all apart by its species", () => {
    expect(specialistGroupLabel("ssc-other-mammals")).toBe("No / Other SSC Group (mammals)");
    expect(specialistGroupLabel("ssc-other-plants")).toBe("No / Other SSC Group (plants)");
  });

  it("gives back an id that isn't a group", () => {
    expect(specialistGroupLabel("ssc-groups")).toBe("ssc-groups");
    expect(specialistGroupLabel("mammals")).toBe("mammals");
    expect(specialistGroupLabel("ssc-nope")).toBe("ssc-nope");
  });
});
