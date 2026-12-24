import { getGlobalDb } from "./auth";

const TIMEOUT_MS = 2000;
const REUSE_MS = 1000;

type Probe = () => Promise<unknown>;

/** One probe at a time, reused for a second: polling this route hard can't use up the connection pool. */
export function createHealthCheck(probe: Probe, timeoutMs = TIMEOUT_MS, reuseMs = REUSE_MS): () => Promise<boolean> {
  let last: { at: number; result: Promise<boolean> } | null = null;
  return () => {
    if (last && Date.now() - last.at < reuseMs) return last.result;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timed out")), timeoutMs);
    });
    const result = Promise.race([Promise.resolve().then(probe), timeout])
      .then(() => true)
      .catch((error: unknown) => {
        console.error(JSON.stringify({ level: "error", msg: "health check failed", error: error instanceof Error ? error.message : "unknown" }));
        return false;
      })
      .finally(() => clearTimeout(timer));
    last = { at: Date.now(), result };
    return result;
  };
}

export const checkHealth = createHealthCheck(() => getGlobalDb().execute("select 1"));
