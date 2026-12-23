import { NextResponse, type NextRequest } from "next/server";
import { API_CSP, createNonce, pageCsp } from "./lib/security-headers";

const CSP = "Content-Security-Policy";

/**
 * Sets the Content-Security-Policy. Next reads the nonce back from the request header and puts it
 * on its own scripts, so a caller's own copy of either header is always overwritten. This is not an
 * access check: every page and route checks the session itself.
 */
export function proxy(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    const response = NextResponse.next();
    response.headers.set(CSP, API_CSP);
    return response;
  }
  const nonce = createNonce();
  const csp = pageCsp({
    nonce,
    dev: process.env.NODE_ENV === "development",
    https: (process.env.BETTER_AUTH_URL ?? "").startsWith("https://"),
  });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set(CSP, csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(CSP, csp);
  return response;
}

/** Everything but build assets, which carry the fixed headers from next.config.ts. */
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
