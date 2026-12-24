import { checkHealth } from "../../../lib/server/health";

export const dynamic = "force-dynamic";

/**
 * For load balancers and the deploy's smoke test: 200 when this server can reach the database, 503
 * when it can't. Open to anyone, so it says nothing else: no versions, hosts or error text.
 */
export async function GET(): Promise<Response> {
  const healthy = await checkHealth();
  return Response.json({ status: healthy ? "ok" : "unavailable" }, { status: healthy ? 200 : 503, headers: { "cache-control": "no-store" } });
}
