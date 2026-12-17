import type { Fetch } from "./client";

// Test helper (exported as "@assay/connectors/testing"): a scripted GitHub API.

export type FakeRoute = { status?: number; body?: unknown; headers?: Record<string, string> } | ((request: { body: unknown }) => { status?: number; body?: unknown });

/** Serves scripted responses by method and URL (query included); unknown URLs are a test bug. */
export function fakeGitHub(routes: Record<string, FakeRoute>) {
  const calls: { method: string; url: string; auth: string | null; body: unknown }[] = [];
  const fetchFn: Fetch = async (input, init) => {
    const url = String(input).replace("https://api.github.com", "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null;
    calls.push({ method, url, auth: new Headers(init?.headers).get("authorization"), body });
    const route = routes[`${method} ${url}`];
    if (!route) throw new Error(`unexpected ${method} ${url}`);
    const r = typeof route === "function" ? route({ body }) : route;
    const status = r.status ?? 200;
    const headers = typeof route === "function" ? undefined : route.headers;
    return new Response(status === 204 ? null : JSON.stringify(r.body ?? null), { status, headers });
  };
  return { fetchFn, calls };
}

export const b64 = (text: string) => Buffer.from(text).toString("base64");
