import { describe, expect, it } from "vitest";
import { scrubLocation, scrubLocationProperties } from "@/lib/analytics/scrub-location";

describe("scrubLocation", () => {
  it("takes place and placeName out, and leaves the rest as written", () => {
    expect(scrubLocation("https://x.org/?taxa=amphibians&place=-33.988,18.432,10&placeName=Home&categories=EN#top"))
      .toBe("https://x.org/?taxa=amphibians&categories=EN#top");
  });

  it("drops the question mark when nothing is left", () => {
    expect(scrubLocation("https://x.org/?place=-33.988,18.432,10")).toBe("https://x.org/");
  });

  it("leaves a URL without a place alone", () => {
    expect(scrubLocation("https://x.org/?taxa=birds&text=a%20b")).toBe("https://x.org/?taxa=birds&text=a%20b");
    expect(scrubLocation("https://x.org/")).toBe("https://x.org/");
    expect(scrubLocation("$direct")).toBe("$direct");
  });

  it("does not take a parameter that merely starts the same", () => {
    expect(scrubLocation("/?places=1&place=1,2,10")).toBe("/?places=1");
  });
});

describe("scrubLocationProperties", () => {
  it("scrubs every URL property and leaves the others", () => {
    expect(scrubLocationProperties({
      $current_url: "https://x.org/?place=1,2,10&taxa=birds",
      $referrer: "https://x.org/?layout=place&place=1,2,10",
      filter: "place",
    })).toEqual({ $current_url: "https://x.org/?taxa=birds", $referrer: "https://x.org/?layout=place", filter: "place" });
  });
});
