/** A prompt was about to carry a credential. The message names the kind, never the value. */
export class SecretInPromptError extends Error {
  constructor(readonly kind: string) {
    super(`Refused to send a prompt containing what looks like ${kind}.`);
    this.name = "SecretInPromptError";
  }
}

const PATTERNS: [kind: string, pattern: RegExp][] = [
  ["a private key", /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
  ["an AWS access key", /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/],
  ["an AWS secret key", /aws_secret_access_key\s*[:=]/i],
  ["a GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/],
  ["a Google token", /\b(?:ya29\.[\w-]{20,}|1\/\/0[\w-]{20,})/],
  ["a Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["an API key", /\b(?:sk|rk|gsk|re)_[A-Za-z0-9]{20,}/],
  ["a JSON web token", /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/],
];

/** Runs of characters a secret is made of: base64, base64url and hex. */
const TOKEN = /[A-Za-z0-9+/=_-]{32,}/g;
/**
 * Bits per character. Random base64 of this length scores about 4.8 to 5.2; hex can't exceed 4.0,
 * so sha256 hashes, UUIDs and ARNs (all normal in observed data) stay under the bar.
 */
const ENTROPY_BAR = 4.5;

export function shannonEntropy(s: string): number {
  const counts = new Map<string, number>();
  for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) {
    const p = n / s.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

/** Throws before any prompt holding a credential leaves the process. */
export function assertNoSecrets(text: string): void {
  for (const [kind, pattern] of PATTERNS) if (pattern.test(text)) throw new SecretInPromptError(kind);
  for (const [token] of text.matchAll(TOKEN)) {
    if (shannonEntropy(token) > ENTROPY_BAR) throw new SecretInPromptError("a high-entropy secret");
  }
}
