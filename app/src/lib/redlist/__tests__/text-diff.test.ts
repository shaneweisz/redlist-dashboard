import { describe, expect, it } from "vitest";
import { diffText, sameText } from "@/lib/redlist/text-diff";

const join = (parts: { kind: string; text: string }[], skip: string) =>
  parts.filter((p) => p.kind !== skip).map((p) => p.text).join(" ");

describe("diffText", () => {
  it("marks the words that changed in an edited paragraph", () => {
    const [block, ...rest] = diffText(
      "The Lion is Vulnerable based on an estimated 36% decline in range.",
      "The Lion is Vulnerable based on an estimated 34% decline in range.",
    );
    expect(rest).toEqual([]);
    expect(block).toEqual({
      kind: "edited",
      parts: [
        { kind: "same", text: "The Lion is Vulnerable based on an estimated" },
        { kind: "removed", text: "36%" },
        { kind: "added", text: "34%" },
        { kind: "same", text: "decline in range." },
      ],
    });
  });

  it("ignores case, quotes and punctuation, but not signs that change a figure", () => {
    expect(sameText("The Lion, in “Africa”.", "the lion in Africa")).toBe(true);
    expect(sameText("found at .5 km", "found at 5 km")).toBe(false);
    expect(sameText("2,000 individuals", "<2,000 individuals")).toBe(false);
    expect(diffText("The Lion.", "the lion")).toEqual([{ kind: "same", text: "the lion" }]);
  });

  it("gives a rewritten paragraph whole, not as scraps of both", () => {
    expect(diffText("It is common and stable.", "Numbers fell by 40% over ten years.")).toEqual([
      { kind: "replaced", older: ["It is common and stable."], newer: ["Numbers fell by 40% over ten years."] },
    ]);
  });

  it("keeps unchanged paragraphs around an inserted and a dropped one", () => {
    expect(diffText("One stays here.\n\nTwo goes away.\n\nThree stays too.", "One stays here.\n\nThree stays too.\n\nFour is new.")).toEqual([
      { kind: "same", text: "One stays here." },
      { kind: "replaced", older: ["Two goes away."], newer: [] },
      { kind: "same", text: "Three stays too." },
      { kind: "replaced", older: [], newer: ["Four is new."] },
    ]);
  });

  it("doesn't leave a few shared words standing inside a rewritten stretch", () => {
    const shared = "this opening is long enough that the paragraph as a whole still reads as an edit of the other one";
    const [block] = diffText(`${shared} one two three four five six Riggio 2013 seven eight nine ten eleven twelve`,
      `${shared} uno dos tres cuatro cinco seis Riggio 2013 siete ocho nueve diez once doce`);
    expect(block).toMatchObject({ kind: "edited", parts: [{ kind: "same" }, { kind: "removed" }, { kind: "added" }] });
  });

  it("doesn't mark a sentence that only moved to another paragraph", () => {
    const a = "Diclofenac used to treat livestock is the main cause of the collapse.";
    const b = "Changes in the processing of dead livestock may also be a factor.";
    expect(diffText(`${a} ${b}`, `${a}\n\n${b}`).map((x) => x.kind)).toEqual(["same", "same"]);
    expect(diffText(`${a} ${b}`, `${a}\n\n${b} It is new here.`).at(-1)).toEqual({
      kind: "edited", parts: [{ kind: "same", text: b }, { kind: "added", text: "It is new here." }],
    });
  });

  it("keeps a citation whole when its sentence moved", () => {
    const a = "The drug has been identified as the cause of mortality (Green et al. 2004, S. Mahood in litt. 2012).";
    const b = "Changes in the processing of dead livestock may also be a factor (Arshad et al. 2009).";
    expect(diffText(`${a} ${b}`, `${b}\n\n${a}`).map((x) => x.kind)).toEqual(["same", "same"]);
  });

  it("loses no words of either text", () => {
    const older = "a b c d e f g\nh i j k l\nm n o p";
    const newer = "a b x d e f g\nq r s\nh i j k z l\nm n o p";
    const blocks = diffText(older, newer);
    const side = (kind: "older" | "newer") => blocks.flatMap((b) =>
      b.kind === "same" ? [b.text] : b.kind === "replaced" ? b[kind] : [join(b.parts, kind === "older" ? "added" : "removed")]).join("\n");
    expect(side("older")).toBe(older);
    expect(side("newer")).toBe(newer);
  });
});
