import { describe, expect, it } from "vitest";
import { openFixPullRequest, StaleFileError, type PullRequestPlan } from "./pull-request";
import { b64, fakeGitHub, type FakeRoute } from "./testing";

const before = 'resource "aws_s3_bucket" "exports" {}\n';
const after = `${before}\nresource "aws_s3_bucket_public_access_block" "exports" {}\n`;
const plan: PullRequestPlan = {
  repository: "acme/infra",
  base: "main",
  branch: "assay/fix-aws-05-0a1b2c3d",
  title: "fix(security): block public access to customer-exports",
  body: "## What\nBlocks public access.",
  files: [{ path: "infra/s3.tf", after, created: false, blobSha: "blob-s3" }],
};
const file = (content: string, sha: string) => ({ body: { type: "file", size: content.length, sha, encoding: "base64", content: b64(content) } });
const prs = `GET /repos/acme/infra/pulls?head=${encodeURIComponent("acme:assay/fix-aws-05-0a1b2c3d")}&state=all&per_page=1`;
const onMain = "GET /repos/acme/infra/contents/infra/s3.tf?ref=head1";
const onBranch = `GET /repos/acme/infra/contents/infra/s3.tf?ref=${encodeURIComponent("assay/fix-aws-05-0a1b2c3d")}`;

const routes = (over: Record<string, FakeRoute> = {}): Record<string, FakeRoute> => ({
  [prs]: { body: [] },
  "GET /repos/acme/infra/git/ref/heads/main": { body: { object: { sha: "head1" } } },
  [onMain]: file(before, "blob-s3"),
  "POST /repos/acme/infra/git/refs": { status: 201, body: {} },
  [onBranch]: file(before, "blob-s3"),
  "PUT /repos/acme/infra/contents/infra/s3.tf": { body: {} },
  "POST /repos/acme/infra/pulls": { status: 201, body: { number: 7, html_url: "https://github.com/acme/infra/pull/7" } },
  ...over,
});

describe("openFixPullRequest", () => {
  it("branches off the default branch, commits the approved file and opens the PR", async () => {
    const { fetchFn, calls } = fakeGitHub(routes());
    expect(await openFixPullRequest(fetchFn, "t", plan)).toEqual({ number: 7, url: "https://github.com/acme/infra/pull/7" });
    const writes = calls.filter((c) => c.method !== "GET");
    expect(writes.map((c) => `${c.method} ${c.url}`)).toEqual(["POST /repos/acme/infra/git/refs", "PUT /repos/acme/infra/contents/infra/s3.tf", "POST /repos/acme/infra/pulls"]);
    expect(writes[0]?.body).toEqual({ ref: "refs/heads/assay/fix-aws-05-0a1b2c3d", sha: "head1" });
    expect(writes[1]?.body).toEqual({ message: plan.title, content: b64(after), branch: plan.branch, sha: "blob-s3" });
    expect(writes[2]?.body).toEqual({ title: plan.title, body: plan.body, head: plan.branch, base: "main" });
  });

  it("refuses, writing nothing, when the file moved on since the draft", async () => {
    const { fetchFn, calls } = fakeGitHub(routes({ [onMain]: file(`${before}# edited\n`, "blob-new") }));
    await expect(openFixPullRequest(fetchFn, "t", plan)).rejects.toBeInstanceOf(StaleFileError);
    expect(calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("is safe to retry: reuses the branch and its commit, and returns an existing PR", async () => {
    const retry = fakeGitHub(routes({ "POST /repos/acme/infra/git/refs": { status: 422, body: {} }, "GET /repos/acme/infra/git/ref/heads/assay/fix-aws-05-0a1b2c3d": { body: {} }, [onBranch]: file(after, "blob-done") }));
    expect(await openFixPullRequest(retry.fetchFn, "t", plan)).toMatchObject({ number: 7 });
    expect(retry.calls.some((c) => c.method === "PUT")).toBe(false);

    const done = fakeGitHub({ [prs]: { body: [{ number: 7, html_url: "https://github.com/acme/infra/pull/7" }] } });
    expect(await openFixPullRequest(done.fetchFn, "t", plan)).toEqual({ number: 7, url: "https://github.com/acme/infra/pull/7" });
  });

  it("only writes to assay/fix-* branches", async () => {
    await expect(openFixPullRequest(fakeGitHub({}).fetchFn, "t", { ...plan, branch: "main" })).rejects.toThrow("assay/fix-*");
  });
});
