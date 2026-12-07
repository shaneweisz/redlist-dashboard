import { describe, expect, it, vi } from "vitest";
import { activePreview, createHoverPreviewStore, previewHighlight } from "./hover-preview";

type S = { cat: string };
const isCR = (s: S) => s.cat === "CR";

describe("createHoverPreviewStore", () => {
  it("starts empty, holds a preview, and clears on a null id", () => {
    const store = createHoverPreviewStore<S>();
    expect(store.get()).toBeNull();
    store.preview("category:CR", isCR, "taxa");
    expect(store.get()).toMatchObject({ id: "category:CR", scope: "taxa" });
    store.preview(null, undefined, "taxa");
    expect(store.get()).toBeNull();
  });
  it("clears when there is nothing to match, whatever the id", () => {
    const store = createHoverPreviewStore<S>();
    store.preview("a", isCR, 1);
    store.preview("b", undefined, 1);
    expect(store.get()).toBeNull();
  });
  it("keeps the same preview, and tells no one, for the same id under the same scope", () => {
    const store = createHoverPreviewStore<S>();
    const heard = vi.fn();
    store.subscribe(heard);
    store.preview("a", isCR, 1);
    const first = store.get();
    store.preview("a", (s) => s.cat === "EN", 1);
    expect(store.get()).toBe(first);
    expect(heard).toHaveBeenCalledTimes(1);
  });
  it("replaces a preview of the same id made under another scope", () => {
    const store = createHoverPreviewStore<S>();
    store.preview("a", isCR, 1);
    const first = store.get();
    store.preview("a", isCR, 2);
    expect(store.get()).not.toBe(first);
    expect(store.get()!.scope).toBe(2);
  });
  it("tells subscribers of each change, not of clearing what is already clear, and stops on unsubscribe", () => {
    const store = createHoverPreviewStore<S>();
    const heard = vi.fn();
    const stop = store.subscribe(heard);
    store.preview(null, undefined, 1);
    expect(heard).not.toHaveBeenCalled();
    store.preview("a", isCR, 1);
    store.preview("b", isCR, 1);
    store.preview(null, undefined, 1);
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
    store.preview("c", isCR, 1);
    expect(heard).toHaveBeenCalledTimes(3);
  });
});

describe("activePreview", () => {
  it("ignores a preview made under another selection", () => {
    const taxa = new Set(["mammals"]);
    const hover = { id: "a", match: isCR, scope: taxa };
    expect(activePreview(hover, taxa)).toBe(hover);
    expect(activePreview(hover, new Set(["mammals"]))).toBeNull();
    expect(activePreview(null, taxa)).toBeNull();
  });
});

describe("previewHighlight", () => {
  const points = [{ key: "1" }, { key: "2" }, { key: "3" }];
  const species: (S | undefined)[] = [{ cat: "CR" }, { cat: "EN" }, undefined];
  it("is null with no preview", () => {
    expect(previewHighlight(null, points, species)).toBeNull();
  });
  it("tests points by whether their species matches", () => {
    const test = previewHighlight({ id: "a", match: isCR, scope: 1 }, points, species)!;
    expect(points.map(test)).toEqual([true, false, false]);
  });
  it("is null when the preview matches none of the plotted points, so nothing dims", () => {
    expect(previewHighlight({ id: "a", match: (s: S) => s.cat === "VU", scope: 1 }, points, species)).toBeNull();
  });
});
