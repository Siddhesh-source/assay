/** Demo evidence can never be deleted, so it only ever goes into a database on this machine. */
export function assertLocal(url: string | undefined, nodeEnv: string | undefined): void {
  if (!url) throw new Error("DATABASE_URL isn't set.");
  if (nodeEnv === "production" || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) throw new Error("Demo data only goes into a local development database.");
}
