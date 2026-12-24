/** Enough for every form in the app; imports that need more say so on their own route. */
export const DEFAULT_MAX_BODY_BYTES = 256_000;

/**
 * The request body as text, or null when it is over the limit. Counts bytes as they arrive and
 * stops there: a caller can't make the server hold more than the limit by lying about its length.
 */
export async function readText(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}
