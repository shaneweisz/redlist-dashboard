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

  it("takes the checklist's point out too", () => {
    expect(scrubLocation("/checklist?lat=-33.988&lng=18.432&r=10&name=Home")).toBe("/checklist?r=10");
    expect(scrubLocation("/checklist?area=POLYGON((0%200,1%200,1%201,0%200))&name=Kruger&made=2026-12")).toBe("/checklist?made=2026-12");
  });

  it("reads a name that isn't valid percent-encoding as written", () => {
    expect(scrubLocation("/?%=1&a%ZZ=2&place=1,2,10")).toBe("/?%=1&a%ZZ=2");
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

  it("scrubs the links autocapture records of a click", () => {
    expect(scrubLocationProperties({
      $elements: [{ tag_name: "a", attr__href: "/?layout=place&place=1,2,10" }, { tag_name: "div" }],
      $elements_chain: 'a.underline:attr__href="/checklist?lat=1&lng=2&r=10"nth-child="1";div:attr__class="x"',
    })).toEqual({
      $elements: [{ tag_name: "a", attr__href: "/?layout=place" }, { tag_name: "div" }],
      $elements_chain: 'a.underline:attr__href="/checklist?r=10"nth-child="1";div:attr__class="x"',
    });
  });
});
