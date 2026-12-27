import { describe, it, expect } from "vitest";
import { buildBreakdownCorrectionBody, buildBreakdownCorrectionMailto, CORRECTIONS_EMAIL } from "@/lib/correction-email";

const input = {
  groupLabel: "Raptor Specialist Group",
  lists: [{ label: "Orders", names: ["Accipitriformes", "Strigiformes"] }, { label: "Excluding", names: ["Cathartidae"] }],
  pageUrl: "https://www.dashforlife.org/?taxa=ssc-raptor",
};

function parse(link: string) {
  const [to, query] = link.replace(/^mailto:/, "").split("?");
  const params = Object.fromEntries(query.split("&").map((kv) => {
    const [k, v] = kv.split("=");
    return [k, decodeURIComponent(v)];
  }));
  return { to, subject: params.subject, body: params.body };
}

describe("buildBreakdownCorrectionBody", () => {
  it("says what the dashboard has, a name to a line, then asks what it should be", () => {
    expect(buildBreakdownCorrectionBody(input)).toContain(
      "According to the dashboard, the Raptor Specialist Group covers:\n\nOrders:\n- Accipitriformes\n- Strigiformes\n\nExcluding:\n- Cathartidae\n\nIt should actually be:");
  });

  it("describes a catch-all group by its scope, since it has no list of names", () => {
    const body = buildBreakdownCorrectionBody({ ...input, groupLabel: "Lizard and Tuatara Red List Authority", lists: [], scopeText: "Lizards not claimed by any other group." });
    expect(body).toContain("According to the dashboard, the Lizard and Tuatara Red List Authority covers: Lizards not claimed by any other group.");
  });

  it("records the page the report came from, and omits it when there isn't one", () => {
    expect(buildBreakdownCorrectionBody(input)).toContain("Reported from https://www.dashforlife.org/?taxa=ssc-raptor");
    expect(buildBreakdownCorrectionBody({ ...input, pageUrl: undefined })).not.toContain("Reported from");
  });
});

describe("buildBreakdownCorrectionMailto", () => {
  it("addresses the maintainer with a 'Suggested correction' subject", () => {
    const { to, subject, body } = parse(buildBreakdownCorrectionMailto(input));
    expect(to).toBe(CORRECTIONS_EMAIL);
    expect(subject).toBe("Suggested correction for the Raptor Specialist Group");
    expect(body).toContain("- Accipitriformes\n- Strigiformes");
  });

  // "&" would end the subject early, and "+" would show literally in most mail
  // clients, if the query weren't percent-encoded.
  it("percent-encodes the subject and body", () => {
    const link = buildBreakdownCorrectionMailto({ ...input, groupLabel: "Seahorses & Pipefishes" });
    expect(link).not.toContain("Seahorses & Pipefishes");
    expect(link).not.toContain("+");
  });

  it("cuts long lists to fit the mailto length budget and says how many names it left out", () => {
    const names = Array.from({ length: 300 }, (_, i) => `Familyname${i}`);
    const link = buildBreakdownCorrectionMailto({ ...input, lists: [{ label: "Families", names }, input.lists[1]] });
    expect(link.length).toBeLessThanOrEqual(1900);
    const { body } = parse(link);
    expect(body).toMatch(/Families:\n- Familyname0\n[^]*\n- and \d+ more\n\nExcluding:\n- Cathartidae\n/);
    expect(body).toContain("Thanks!");
  });

  it("opens with a greeting and closes with thanks, around the blank to fill in", () => {
    const body = buildBreakdownCorrectionBody(input);
    expect(body.startsWith("Hi Shane,\n\nAccording to the dashboard")).toBe(true);
    expect(body).toContain("It should actually be: \n\nThanks!");
  });
});
