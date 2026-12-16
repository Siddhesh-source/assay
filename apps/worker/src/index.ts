// Assay worker: runs connectors, control tests and agents (TDD "Architecture").
// T1 only boots the process; pg-boss queues and the hourly sweep arrive in T5.

function log(msg: string): void {
  process.stdout.write(`${JSON.stringify({ level: "info", service: "worker", msg, time: new Date().toISOString() })}\n`);
}

log("worker started; no queues registered yet");

// Hold the event loop open until queues exist to do it.
const keepAlive = setInterval(() => {}, 2 ** 30);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    clearInterval(keepAlive);
    log(`received ${signal}, stopping`);
    process.exit(0);
  });
}
