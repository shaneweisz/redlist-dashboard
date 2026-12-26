import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endOverlay, leaveOverlayEntry, overlayIsOpen, overlayMark, pushDashboardUrl, pushOverlayEntry } from "./overlay-entry";

/** A browser's history, as far as the overlay uses it. */
let entries: { url: string; state: unknown }[];
let at: number;
const urls = () => entries.map((e) => e.url);

beforeEach(() => {
  entries = [{ url: "/?taxa=mammals", state: null }];
  at = 0;
  vi.stubGlobal("window", {
    location: {
      get href() { return entries[at].url; },
      get pathname() { return entries[at].url.split("?")[0]; },
      get search() { return entries[at].url.replace(/^[^?]*/, ""); },
    },
    history: {
      pushState: (state: unknown, _: string, url: string) => { entries = [...entries.slice(0, at + 1), { url, state }]; at++; },
      replaceState: (state: unknown, _: string, url: string) => { entries[at] = { url, state }; },
      back: () => { at--; },
    },
  });
});
afterEach(() => { endOverlay(); vi.unstubAllGlobals(); });

describe("an overlay's history entry", () => {
  it("is its own, and ends on the one under it", () => {
    pushOverlayEntry();
    expect(at).toBe(1);
    leaveOverlayEntry();
    leaveOverlayEntry(); // a second tap
    expect(at).toBe(0);
    expect(endOverlay(entries[at].state)).toBe(true);
    expect(overlayIsOpen()).toBe(false);
    expect(overlayMark()).toBeNull();
  });

  it("ends on no entry of its own when the page goes elsewhere, or after a reload", () => {
    pushOverlayEntry();
    expect(endOverlay(null)).toBe(false);
    // The mark is still on the entries, with no overlay open.
    expect(endOverlay(entries[0].state)).toBe(false);
  });

  it("gives its place to a view opened from it unchanged", () => {
    pushOverlayEntry();
    pushDashboardUrl("/?taxa=birds");
    expect(urls()).toEqual(["/?taxa=mammals", "/?taxa=birds"]);
  });

  it("stays behind a view opened from it with filters picked", () => {
    pushOverlayEntry();
    window.history.replaceState(overlayMark(), "", "/?taxa=mammals&categories=EN");
    pushDashboardUrl("/?taxa=birds");
    expect(urls()).toEqual(["/?taxa=mammals", "/?taxa=mammals&categories=EN", "/?taxa=birds"]);
  });

  it("adds no entry for the URL already shown", () => {
    pushDashboardUrl("/?taxa=mammals");
    expect(urls()).toEqual(["/?taxa=mammals"]);
  });

  it("leaves a push alone with no overlay open", () => {
    pushDashboardUrl("/?taxa=birds");
    expect(urls()).toEqual(["/?taxa=mammals", "/?taxa=birds"]);
  });
});
