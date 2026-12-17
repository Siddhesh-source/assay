import { GetObjectCommand, PutObjectCommand, S3Client, type S3ClientConfig } from "@aws-sdk/client-s3";

/** Where evidence payloads live. Keys are content-addressed, so a key never changes meaning. */
export type ObjectStorage = {
  /** Writes `body` unless `key` already exists; never overwrites. */
  putIfAbsent(key: string, body: Uint8Array): Promise<void>;
  /** The stored bytes, or null if there is no such key. */
  get(key: string): Promise<Uint8Array | null>;
};

/** S3 API: R2 in production, MinIO in tests. Conditional writes (If-None-Match: *) keep it write-once. */
export function createS3Storage(options: { bucket: string } & Pick<S3ClientConfig, "endpoint" | "region" | "credentials" | "forcePathStyle">): ObjectStorage {
  const { bucket, ...config } = options;
  const client = new S3Client(config);
  return {
    async putIfAbsent(key, body) {
      try {
        await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, IfNoneMatch: "*", ContentType: "application/json" }));
      } catch (error) {
        // 412: already there. 409: a concurrent write of the same key; content-addressed, so the same bytes.
        const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status !== 412 && status !== 409) throw error;
      }
    },
    async get(key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return out.Body ? await out.Body.transformToByteArray() : null;
      } catch (error) {
        if ((error as { name?: string }).name === "NoSuchKey") return null;
        throw error;
      }
    },
  };
}

/** Process-local storage for tests and local development. */
export function createMemoryStorage(): ObjectStorage & { objects: Map<string, Uint8Array> } {
  const objects = new Map<string, Uint8Array>();
  return {
    objects,
    async putIfAbsent(key, body) {
      if (!objects.has(key)) objects.set(key, Uint8Array.from(body));
    },
    async get(key) {
      const body = objects.get(key);
      return body ? Uint8Array.from(body) : null;
    },
  };
}
