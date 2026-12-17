import { describe, expect, it } from "vitest";
import { branchHead, readFile, readModule, searchTerraform } from "./code";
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
});
