// Assay worker: runs connectors, control tests and agents (docs/tdd.md "Jobs, scheduling and retries").
import { z } from "zod";
import { log } from "./log";
import { startWorker } from "./worker";

const env = z.object({ DATABASE_URL: z.url() }).parse(process.env);
const worker = await startWorker(env.DATABASE_URL);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    log("info", `received ${signal}, finishing running jobs`);
    void worker.stop().then(() => process.exit(0));
  });
}
