import { createAuth, type Auth } from "@assay/auth/server";
import { getDb } from "./db";
import { getEmailTransport } from "./email";
import { env, oauthCredentials } from "./env";

const store = globalThis as { __assayAuth?: Auth };

export function getAuth(): Auth {
  store.__assayAuth ??= createAuth({
    db: getDb(),
    baseURL: env().BETTER_AUTH_URL,
    secret: env().BETTER_AUTH_SECRET,
    email: getEmailTransport(),
    google: oauthCredentials("GOOGLE"),
    github: oauthCredentials("GITHUB"),
  });
  return store.__assayAuth;
}

/** Which sign-in buttons to show. */
export function enabledProviders(): { google: boolean; github: boolean } {
  return { google: Boolean(oauthCredentials("GOOGLE")), github: Boolean(oauthCredentials("GITHUB")) };
}
