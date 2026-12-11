import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("fs", async (orig) => {
  const real = await orig<typeof import("fs")>();
  const readFileSync = (p: unknown, ...rest: unknown[]) => {
    if (String(p).endsWith(".env.local")) return "PINNED_ON_CLI=file\nONLY_IN_FILE=file\n";
    if (String(p).endsWith(".env")) throw new Error("ENOENT");
    return (real.readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
  };
  return { ...real, default: { ...real, readFileSync }, readFileSync };
});

describe("loadEnvFiles", () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });

  it("fills in what isn't set, and leaves a variable set on the command line alone", async () => {
    process.env.PINNED_ON_CLI = "cli";
    delete process.env.ONLY_IN_FILE;
    const { loadEnvFiles } = await import("../lib/utils");
    loadEnvFiles();
    expect(process.env.PINNED_ON_CLI).toBe("cli");
    expect(process.env.ONLY_IN_FILE).toBe("file");
  });
});
