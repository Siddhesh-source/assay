import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createS3Storage, type ObjectStorage } from "./storage";

// The S3 adapter against a real S3 API. CI: Adobe S3Mock in Testcontainers (MinIO's images are no
// longer publicly pullable). Without Docker: set TEST_S3_URL to any S3-compatible endpoint, with
// credentials in the URL (http://key:secret@host:port).
const S3MOCK_IMAGE = "adobe/s3mock:4.11.0";
let storage: ObjectStorage;
let stop = async () => {};

beforeAll(async () => {
  let endpoint: URL;
  if (process.env.TEST_S3_URL) {
    endpoint = new URL(process.env.TEST_S3_URL);
  } else {
    const { GenericContainer, Wait } = await import("testcontainers");
    const container = await new GenericContainer(S3MOCK_IMAGE)
      .withExposedPorts(9090)
      .withWaitStrategy(Wait.forHttp("/", 9090))
      .start()
      .catch((error: unknown) => {
        throw new Error("The S3 test needs Docker (Testcontainers) or TEST_S3_URL.", { cause: error });
      });
    endpoint = new URL(`http://test:test@${container.getHost()}:${container.getMappedPort(9090)}`);
    stop = async () => void (await container.stop());
  }
  const credentials = { accessKeyId: decodeURIComponent(endpoint.username), secretAccessKey: decodeURIComponent(endpoint.password) };
  const base = `${endpoint.protocol}//${endpoint.host}`;
  const bucket = `assay-test-${Date.now()}`;
  await new S3Client({ endpoint: base, region: "us-east-1", forcePathStyle: true, credentials }).send(new CreateBucketCommand({ Bucket: bucket }));
  storage = createS3Storage({ bucket, endpoint: base, region: "us-east-1", forcePathStyle: true, credentials });
});
afterAll(() => stop());

describe("S3 storage", () => {
  it("writes once and never overwrites", async () => {
    const key = `org/x/evidence/${Date.now()}.json`;
    await storage.putIfAbsent(key, Buffer.from('{"a":1}'));
    await storage.putIfAbsent(key, Buffer.from('{"a":2}'));
    expect(Buffer.from((await storage.get(key)) ?? []).toString()).toBe('{"a":1}');
  });

  it("returns exact bytes, and null for a missing key", async () => {
    const bytes = Uint8Array.from([0, 255, 10, 13, 123]);
    await storage.putIfAbsent("bytes", bytes);
    expect(await storage.get("bytes")).toEqual(bytes);
    expect(await storage.get("missing")).toBeNull();
  });

  it("treats concurrent writes of the same key as one", async () => {
    const key = `race-${Date.now()}`;
    await Promise.all(Array.from({ length: 8 }, () => storage.putIfAbsent(key, Buffer.from("same"))));
    expect(Buffer.from((await storage.get(key)) ?? []).toString()).toBe("same");
  });
});
