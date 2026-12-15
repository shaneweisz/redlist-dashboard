import { describe, it, expect, vi, afterEach } from "vitest";
import { ancestorTile, imageryTileUrl, loadImageryTile, parseImageryUrl } from "@/lib/mapping/imagery-tiles";

describe("ancestorTile", () => {
  it("is the tile itself zero levels up", () => {
    expect(ancestorTile(17, 62, 43, 0)).toEqual({ z: 17, y: 62, x: 43, left: 0, top: 0, size: 1 });
  });
  it("finds the quarter of the parent, and the sixteenth two levels up", () => {
    expect(ancestorTile(17, 63, 42, 1)).toEqual({ z: 16, y: 31, x: 21, left: 0, top: 0.5, size: 0.5 });
    expect(ancestorTile(17, 7, 13, 2)).toEqual({ z: 15, y: 1, x: 3, left: 0.25, top: 0.75, size: 0.25 });
  });
});

describe("parseImageryUrl", () => {
  it("reads z/y/x and refuses anything else", () => {
    expect(parseImageryUrl("esri-imagery://17/62/43")).toEqual({ z: 17, y: 62, x: 43 });
    expect(parseImageryUrl("https://example.org/17/62/43")).toBeNull();
  });
});

describe("loadImageryTile", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks Esri for a 404 rather than its placeholder, and returns a tile it has as is", async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const data = await loadImageryTile("esri-imagery://5/10/20");
    expect(new Uint8Array(data)).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetch).toHaveBeenCalledWith(imageryTileUrl(5, 10, 20), expect.anything());
    expect(imageryTileUrl(5, 10, 20)).toMatch(/\?blankTile=false$/);
  });

  it("goes up a level at a time to the deepest tile there is, and crops its part of it", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      return url.includes("/tile/18/") || url.includes("/tile/17/")
        ? new Response(null, { status: 404 })
        : new Response(new Uint8Array([9]), { status: 200 });
    }));
    const drawImage = vi.fn();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 256, height: 256, close() {} })));
    vi.stubGlobal("OffscreenCanvas", class {
      width: number; height: number;
      constructor(w: number, h: number) { this.width = w; this.height = h; }
      getContext() { return { drawImage, imageSmoothingQuality: "" }; }
      async convertToBlob() { return new Blob([new Uint8Array([7])]); }
    });
    const data = await loadImageryTile("esri-imagery://18/3/5");
    expect(asked.map((u) => u.match(/tile\/(\d+\/\d+\/\d+)/)![1])).toEqual(["18/3/5", "17/1/2", "16/0/1"]);
    // 16/0/1 holds 18/3/5 as the sixteenth at column 1, row 3.
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 64, 192, 64, 64, 0, 0, 256, 256);
    expect(new Uint8Array(data)).toEqual(new Uint8Array([7]));
  });

  it("takes a failed fetch (Esri's 404 has no CORS header) as missing once a tile above loads", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      if (url.includes("/tile/12/")) throw new TypeError("Failed to fetch");
      return new Response(new Uint8Array([9]), { status: 200 });
    }));
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 256, height: 256, close() {} })));
    vi.stubGlobal("OffscreenCanvas", class {
      width = 256; height = 256;
      getContext() { return { drawImage() {}, imageSmoothingQuality: "" }; }
      async convertToBlob() { return new Blob([new Uint8Array([7])]); }
    });
    await loadImageryTile("esri-imagery://12/100/200");
    await loadImageryTile("esri-imagery://12/100/200");
    // The second time the refused z12 tile isn't asked for again.
    expect(asked.filter((u) => u.includes("/tile/12/"))).toHaveLength(1);
  });

  it("fails, rather than enlarging nothing, when no level loads (no signal)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(loadImageryTile("esri-imagery://3/1/1")).rejects.toThrow(/none within/);
  });
});
