import { createAuth, type Auth } from "@assay/auth/server";
import type { Db } from "@assay/db";
import { getEmailTransport } from "./email";
import { env, oauthCredentials } from "./env";

type AuthServer = ReturnType<typeof createAuth>;
const store = globalThis as { __assayAuth?: AuthServer };

/** One Better Auth instance and pool per server process (survives dev hot reloads). */
function server(): AuthServer {
  store.__assayAuth ??= createAuth({
    databaseUrl: env().DATABASE_URL,
    baseURL: env().BETTER_AUTH_URL,
    secret: env().BETTER_AUTH_SECRET,
    email: getEmailTransport(),
    google: oauthCredentials("GOOGLE"),
    github: oauthCredentials("GITHUB"),
  });
  return store.__assayAuth;
}

export function getAuth(): Auth {
  return server().auth;
}

/** Tables without org_id and the user_orgs() / invite_org_id() lookups. Tenant data: withTenant(). */
export function getGlobalDb(): Db {
  return server().db;
}

/** Which sign-in buttons to show. */
export function enabledProviders(): { google: boolean; github: boolean } {
  return { google: Boolean(oauthCredentials("GOOGLE")), github: Boolean(oauthCredentials("GITHUB")) };
}
