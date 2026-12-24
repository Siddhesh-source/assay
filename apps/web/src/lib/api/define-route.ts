import { AppError, isRole, recordAuditorRequest, type ErrorCode, type Role } from "@assay/auth";
import { newId } from "@assay/db";
import type { z } from "zod";
import { DEFAULT_MAX_BODY_BYTES, readText } from "./read-body";
import { readSession, requireRecentAuth, resolveOrgContext, type OrgContext, type SignedIn } from "../server/session";

export const ROUTE_ACCESS = Symbol.for("assay.routeAccess");
export const ROUTE_RECENT_AUTH = Symbol.for("assay.routeRecentAuth");
/** Clients send this on every mutating request (TDD: same-site cookie plus custom header). */
export const CSRF_HEADER = "x-assay-request";

export type OrgRoles = readonly [Role, ...Role[]];
/**
 * Org routes list roles; routes outside an org (create org, accept invite) say "signed-in". "public"
 * is for strangers: no session is read, and routes.test.ts pins which routes may say it.
 */
export type RouteAccess = OrgRoles | "signed-in" | "public";

type Params = Record<string, string>;
/** Next omits params on routes without dynamic segments. */
type NextContext = { params?: Promise<Record<string, string | string[] | undefined>> | undefined };
export type RouteHandler = ((request: Request, context: NextContext) => Promise<Response>) & {
  readonly [ROUTE_ACCESS]: RouteAccess;
  readonly [ROUTE_RECENT_AUTH]: boolean;
};

type Args<I, C> = { input: I; params: Params; request: Request; ctx: C };

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

type Limits = {
  /** Largest request body accepted, in bytes. Raise it only on the route that needs it. */
  maxBytes?: number;
};
/** For routes that change who can get in: also needs a sign-in within the last 10 minutes. */
type Sensitive = { recentAuth?: boolean };

export function defineRoute<S extends z.ZodType>(
  def: { input: S; roles: OrgRoles } & Limits & Sensitive,
  handler: (args: Args<z.output<S>, OrgContext>) => Promise<unknown>,
): RouteHandler;
export function defineRoute<S extends z.ZodType>(
  def: { input: S; roles: "signed-in" } & Limits,
  handler: (args: Args<z.output<S>, SignedIn>) => Promise<unknown>,
): RouteHandler;
export function defineRoute<S extends z.ZodType>(
  def: { input: S; roles: "public" } & Limits,
  handler: (args: Args<z.output<S>, null>) => Promise<unknown>,
): RouteHandler;
export function defineRoute(
  def: { input: z.ZodType; roles: RouteAccess } & Limits & Sensitive,
  handler: (args: Args<unknown, never>) => Promise<unknown>,
): RouteHandler {
  const access = def.roles;
  if (access !== "signed-in" && access !== "public" && (!Array.isArray(access) || access.length === 0 || !access.every(isRole))) {
    throw new Error("defineRoute: roles must be a non-empty list of roles, \"signed-in\" or \"public\".");
  }

  const route = async (request: Request, context: NextContext): Promise<Response> => {
    const requestId = newId();
    try {
      if (MUTATING.has(request.method)) assertSameSite(request);
      const params = flatten(await context?.params);

      let ctx: OrgContext | SignedIn | null = null;
      if (access === "public") {
        // Nobody to look up.
      } else if (access === "signed-in") {
        const signedIn = await readSession(request.headers);
        if (!signedIn) throw new AppError("unauthenticated", "Sign in to continue.");
        ctx = signedIn;
      } else {
        const slug = params.org;
        if (!slug) throw new Error("defineRoute: an org route needs an [org] segment.");
        const lookup = await resolveOrgContext(request.headers, slug);
        if (lookup.status === "unauthenticated") throw new AppError("unauthenticated", "Sign in to continue.");
        if (lookup.status === "not_found") throw new AppError("not_found", "Not found.");
        // Every auditor request is on the record (TDD "Auditor access"), refused ones included.
        if (lookup.ctx.role === "auditor") {
          const url = new URL(request.url);
          await recordAuditorRequest(lookup.ctx.org.id, lookup.ctx.user.id, { method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams) });
        }
        if (!access.includes(lookup.ctx.role)) throw new AppError("forbidden", "Your role can't do this.");
        if (def.recentAuth) requireRecentAuth(lookup.ctx);
        ctx = lookup.ctx;
      }

      const raw = MUTATING.has(request.method) ? await readJson(request, def.maxBytes ?? DEFAULT_MAX_BODY_BYTES) : Object.fromEntries(new URL(request.url).searchParams);
      const parsed = def.input.safeParse(raw);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new AppError("invalid_input", issue ? `${issue.path.join(".") || "input"}: ${issue.message}` : "Invalid input.");
      }

      const result = await handler({ input: parsed.data, params, request, ctx: ctx as never });
      const response = result instanceof Response ? result : Response.json(result ?? { ok: true });
      response.headers.set("x-request-id", requestId);
      // Tenant data: never kept by a browser or proxy unless the route says otherwise.
      if (!response.headers.has("cache-control")) response.headers.set("cache-control", "no-store");
      return response;
    } catch (error) {
      return errorResponse(error, requestId);
    }
  };

  return Object.assign(route, { [ROUTE_ACCESS]: access, [ROUTE_RECENT_AUTH]: def.recentAuth ?? false }) as RouteHandler;
}

export function errorBody(code: ErrorCode, message: string, requestId: string) {
  return { error: { code, message, requestId } };
}

function errorResponse(error: unknown, requestId: string): Response {
  const known = error instanceof AppError ? error : null;
  if (!known) {
    const detail = error instanceof Error ? { error: error.message, stack: error.stack } : { error: String(error) };
    console.error(JSON.stringify({ level: "error", requestId, msg: "unhandled route error", ...detail }));
  }
  const code: ErrorCode = known?.code ?? "internal";
  const message = known?.message ?? "Something went wrong on our side. Try again.";
  return Response.json(errorBody(code, message, requestId), {
    status: known?.status ?? 500,
    headers: { "x-request-id": requestId, "cache-control": "no-store" },
  });
}

function assertSameSite(request: Request): void {
  if (request.headers.get(CSRF_HEADER) !== "1") {
    throw new AppError("forbidden", "Missing request header.");
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    throw new AppError("forbidden", "Cross-site requests are not allowed.");
  }
}

async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const text = await readText(request, maxBytes);
  if (text === null) throw new AppError("too_large", "That is too large to send. Make it smaller and try again.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("invalid_input", "Send a JSON body.");
  }
}

function flatten(params: Record<string, string | string[] | undefined> | undefined): Params {
  const out: Params = {};
  for (const [k, v] of Object.entries(params ?? {})) if (typeof v === "string") out[k] = v;
  return out;
}
