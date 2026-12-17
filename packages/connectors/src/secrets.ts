import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { DecryptCommand, GenerateDataKeyCommand, KMSClient } from "@aws-sdk/client-kms";

/**
 * Envelope encryption for customer tokens (TDD "Secrets"). Each secret gets a fresh 256-bit data
 * key from KMS; only the KMS-wrapped copy is stored. The encryption context binds the secret to
 * its org and integration: KMS refuses to unwrap it for any other, and CloudTrail logs each decrypt
 * with that context.
 */
export type SecretContext = { orgId: string; integrationId: string };

export type KeyService = {
  generateDataKey(context: SecretContext): Promise<{ plaintext: Uint8Array; wrapped: Uint8Array }>;
  decrypt(wrapped: Uint8Array, context: SecretContext): Promise<Uint8Array>;
};

const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;

const aad = (c: SecretContext) => Buffer.from(`assay:v${VERSION}:${c.orgId}:${c.integrationId}`);

/** Layout: version (1) | wrapped key length (2) | wrapped key | iv (12) | tag (16) | ciphertext. */
export async function sealSecret(keys: KeyService, plaintext: string, context: SecretContext): Promise<Buffer> {
  const { plaintext: dataKey, wrapped } = await keys.generateDataKey(context);
  try {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", dataKey, iv).setAAD(aad(context));
    const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const header = Buffer.alloc(3);
    header.writeUInt8(VERSION, 0);
    header.writeUInt16BE(wrapped.length, 1);
    return Buffer.concat([header, wrapped, iv, cipher.getAuthTag(), body]);
  } finally {
    dataKey.fill(0);
  }
}

export async function openSecret(keys: KeyService, sealed: Uint8Array, context: SecretContext): Promise<string> {
  const buf = Buffer.from(sealed);
  if (buf.length < 3 || buf.readUInt8(0) !== VERSION) throw new Error("Unknown sealed secret format.");
  const keyLength = buf.readUInt16BE(1);
  let at = 3;
  const take = (n: number) => {
    if (at + n > buf.length) throw new Error("Sealed secret is truncated.");
    const part = buf.subarray(at, at + n);
    at += n;
    return part;
  };
  const wrapped = take(keyLength);
  const iv = take(IV_BYTES);
  const tag = take(TAG_BYTES);
  const body = buf.subarray(at);

  const dataKey = await keys.decrypt(wrapped, context);
  try {
    const decipher = createDecipheriv("aes-256-gcm", dataKey, iv).setAAD(aad(context)).setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } finally {
    dataKey.fill(0);
  }
}

/** KMS with our worker identity from the default credential chain. */
export function createKmsKeyService(options: { keyId: string; region: string }): KeyService {
  const kms = new KMSClient({ region: options.region });
  const encryptionContext = (c: SecretContext) => ({ orgId: c.orgId, integrationId: c.integrationId });
  return {
    async generateDataKey(context) {
      const out = await kms.send(new GenerateDataKeyCommand({ KeyId: options.keyId, KeySpec: "AES_256", EncryptionContext: encryptionContext(context) }));
      if (!out.Plaintext || !out.CiphertextBlob) throw new Error("KMS returned no data key.");
      return { plaintext: out.Plaintext, wrapped: out.CiphertextBlob };
    },
    async decrypt(wrapped, context) {
      const out = await kms.send(new DecryptCommand({ KeyId: options.keyId, CiphertextBlob: wrapped, EncryptionContext: encryptionContext(context) }));
      if (!out.Plaintext) throw new Error("KMS returned no plaintext.");
      return out.Plaintext;
    },
  };
}

/**
 * Tests and local development: wraps data keys with a process-local master key and enforces the
 * context the way KMS does.
 */
export function createMemoryKeyService(): KeyService & { decrypts: SecretContext[] } {
  const master = randomBytes(32);
  const decrypts: SecretContext[] = [];
  const wrap = (key: Uint8Array, context: SecretContext) => {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", master, iv).setAAD(aad(context));
    const body = Buffer.concat([cipher.update(key), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  };
  return {
    decrypts,
    async generateDataKey(context) {
      const plaintext = randomBytes(32);
      return { plaintext: Buffer.from(plaintext), wrapped: wrap(plaintext, context) };
    },
    async decrypt(wrapped, context) {
      const buf = Buffer.from(wrapped);
      const decipher = createDecipheriv("aes-256-gcm", master, buf.subarray(0, IV_BYTES))
        .setAAD(aad(context))
        .setAuthTag(buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      const key = Buffer.concat([decipher.update(buf.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
      decrypts.push(context);
      return key;
    },
  };
}
