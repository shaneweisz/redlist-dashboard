import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const admin = { value: true };
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
}));
vi.mock("@/lib/auth/roles", () => ({ isAdmin: async () => admin.value }));
vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: class { async send() { return { Body: { transformToString: async () => JSON.stringify({ type: "FeatureCollection" }) } }; } },
  GetObjectCommand: class {},
  ListObjectsV2Command: class {},
}));

import { GET } from "../route";

const call = (key: string) =>
  GET(new NextRequest(`http://localhost/api/species/${key}/range-map`), { params: Promise.resolve({ key }) });

describe("/api/species/[key]/range-map", () => {
  it("never marks an admin's range map as cacheable by the shared edge", async () => {
    process.env.R2_ACCOUNT_ID = "a"; process.env.R2_ACCESS_KEY_ID = "k"; process.env.R2_SECRET_ACCESS_KEY = "s";
    process.env.R2_MAPS_BUCKET_NAME = "maps";
    admin.value = true;
    // Twice: the second is answered from the in-process cache, a separate return.
    for (const res of [await call("123"), await call("123")]) {
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, max-age=3600");
      expect(res.headers.get("Cache-Control")).not.toMatch(/public|s-maxage/);
      expect(res.headers.get("Vary")).toBe("Cookie");
    }
  });

  it("refuses anyone else, including for a map already held in memory", async () => {
    admin.value = false;
    expect((await call("123")).status).toBe(403);
  });

  it("refuses an id that is not a whole number", async () => {
    admin.value = true;
    expect((await call("12abc")).status).toBe(400);
  });
});
