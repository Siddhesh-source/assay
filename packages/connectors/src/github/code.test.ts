import { describe, expect, it } from "vitest";
import { branchHead, readFile, readModule, scanTerraform, searchTerraform } from "./code";
import { b64, fakeGitHub } from "./testing";

const tf = 'resource "aws_s3_bucket" "exports" {\n  bucket = "customer-exports"\n}\n';

describe("GitHub code lookups", () => {
  it("searches Terraform in the installation's account for every term", async () => {
    const q = encodeURIComponent('"customer-exports" aws_s3_bucket language:HCL org:acme');
    const { fetchFn } = fakeGitHub({ [`GET /search/code?q=${q}&per_page=20`]: { body: { items: [{ path: "infra/s3.tf", repository: { full_name: "acme/infra" } }] } } });
    expect(await searchTerraform(fetchFn, "t", { account: { login: "acme", type: "Organization" }, terms: ["customer-exports", "aws_s3_bucket"] })).toEqual([{ repository: "acme/infra", path: "infra/s3.tf" }]);
  });

  it("reads the default branch head, a file and its module", async () => {
    const { fetchFn, calls } = fakeGitHub({
      "GET /repos/acme/infra": { body: { default_branch: "main" } },
      "GET /repos/acme/infra/commits/main": { body: { sha: "abc123" } },
      "GET /repos/acme/infra/contents/infra?ref=abc123": { body: [{ type: "file", path: "infra/s3.tf" }, { type: "file", path: "infra/README.md" }, { type: "dir", path: "infra/modules" }] },
      "GET /repos/acme/infra/contents/infra/s3.tf?ref=abc123": { body: { type: "file", size: tf.length, sha: "blob1", encoding: "base64", content: b64(tf) } },
      "GET /repos/acme/infra/contents/infra/big.tf?ref=abc123": { body: { type: "file", size: 500_000, sha: "blob2", encoding: "base64", content: "" } },
      "GET /repos/acme/infra/contents/infra/gone.tf?ref=abc123": { status: 404, body: { message: "Not Found" } },
    });
    expect(await branchHead(fetchFn, "t", "acme/infra")).toEqual({ branch: "main", sha: "abc123" });
    expect(await readFile(fetchFn, "t", "acme/infra", "infra/s3.tf", "abc123")).toEqual({ path: "infra/s3.tf", content: tf, sha: "blob1" });
    expect(await readFile(fetchFn, "t", "acme/infra", "infra/big.tf", "abc123")).toBeNull();
    expect(await readFile(fetchFn, "t", "acme/infra", "infra/gone.tf", "abc123")).toBeNull();
    expect((await readModule(fetchFn, "t", "acme/infra", "infra", "abc123")).map((f) => f.path)).toEqual(["infra/s3.tf"]);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("scans allowed .tf files when code search has no index, skipping empty and archived repos", async () => {
    const file = (content: string) => ({ body: { type: "file", size: content.length, sha: "s", encoding: "base64", content: b64(content) } });
    const { fetchFn, calls } = fakeGitHub({
      "GET /installation/repositories?per_page=100": {
        body: { repositories: [{ full_name: "acme/infra", default_branch: "main" }, { full_name: "acme/empty", default_branch: "main" }, { full_name: "acme/old", default_branch: "main", archived: true }] },
      },
      "GET /repos/acme/empty/git/trees/main?recursive=1": { status: 409, body: { message: "Git Repository is empty." } },
      "GET /repos/acme/infra/git/trees/main?recursive=1": {
        body: { tree: [{ path: "infra", type: "tree" }, { path: "infra/s3.tf", type: "blob", size: 60 }, { path: "infra/other.tf", type: "blob", size: 40 }, { path: "src/app.tf", type: "blob", size: 60 }, { path: "infra/huge.tf", type: "blob", size: 500_000 }] },
      },
      "GET /repos/acme/infra/contents/infra/s3.tf?ref=main": file(tf),
      "GET /repos/acme/infra/contents/infra/other.tf?ref=main": file('resource "aws_s3_bucket" "logs" {}\n'),
    });
    const hits = await scanTerraform(fetchFn, "t", { needles: ['"customer-exports"', "aws_s3_bucket"], allowed: (_repo, path) => path.startsWith("infra/") });
    expect(hits).toEqual([{ repository: "acme/infra", path: "infra/s3.tf" }]);
    expect(calls.some((c) => c.url.includes("acme/old") || c.url.includes("src/app.tf") || c.url.includes("huge.tf"))).toBe(false);
  });
});
