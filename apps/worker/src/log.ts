/** One JSON line per event. Never log payload contents beyond ids. */
export function log(level: "info" | "warn" | "error", msg: string, fields: Record<string, unknown> = {}): void {
  process.stdout.write(`${JSON.stringify({ level, service: "worker", msg, ...fields, time: new Date().toISOString() })}\n`);
}
