import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createDirectoryStorage } from "./storage";

const roots: string[] = [];
afterAll(async () => Promise.all(roots.map((r) => rm(r, { recursive: true, force: true }))));

async function storage() {
  const root = await mkdtemp(join(tmpdir(), "assay-evidence-"));
  roots.push(root);
  return createDirectoryStorage(root);
}

describe("createDirectoryStorage", () => {
  it("stores nested keys, reads them back and never overwrites", async () => {
    const s = await storage();
    await s.putIfAbsent("org/ab/cd.json", new TextEncoder().encode("first"));
    await s.putIfAbsent("org/ab/cd.json", new TextEncoder().encode("second"));
    expect(new TextDecoder().decode((await s.get("org/ab/cd.json")) ?? new Uint8Array())).toBe("first");
    expect(await s.get("org/missing.json")).toBeNull();
  });

  it("refuses keys that leave the folder", async () => {
    const s = await storage();
    await expect(s.putIfAbsent("../escape.json", new Uint8Array())).rejects.toThrow(/leaves the storage folder/);
    await expect(s.get("org/../../escape.json")).rejects.toThrow(/leaves the storage folder/);
  });
});
