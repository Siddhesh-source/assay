// Better Auth instance factory. Server-only: imports the database and secrets.
import * as schema from "@assay/db/schema";
import { newId, type Db } from "@assay/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import type { EmailTransport } from "./email";
import { RECENT_AUTH_SECONDS, SESSION_IDLE_SECONDS, SESSION_REFRESH_SECONDS } from "./session-policy";

export type OAuthCredentials = { clientId: string; clientSecret: string };

export type AuthConfig = {
  db: Db;
  baseURL: string;
  secret: string;
  email: EmailTransport;
  google?: OAuthCredentials | undefined;
  github?: OAuthCredentials | undefined;
  /** Secure cookies everywhere except plain-http test servers. Default true. */
  secureCookies?: boolean;
};

export const MAGIC_LINK_TTL_SECONDS = 10 * 60;

export function createAuth(config: AuthConfig) {
  return betterAuth({
    appName: "Assay",
    baseURL: config.baseURL,
    secret: config.secret,
    database: drizzleAdapter(config.db, { provider: "pg", schema, usePlural: true }),
    user: { fields: { image: "avatarUrl" } },
    session: {
      // Database-backed and sliding: 12h idle timeout. The 30-day absolute limit
      // is enforced where the app reads the session (isWithinAbsoluteLimit).
      expiresIn: SESSION_IDLE_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
      freshAge: RECENT_AUTH_SECONDS,
      cookieCache: { enabled: false },
    },
    account: {
      encryptOAuthTokens: true,
      accountLinking: { enabled: true, trustedProviders: ["google", "github"] },
    },
    emailAndPassword: { enabled: false },
    socialProviders: {
      ...(config.google ? { google: config.google } : {}),
      ...(config.github ? { github: { ...config.github, scope: ["read:user", "user:email"] } } : {}),
    },
    plugins: [
      magicLink({
        expiresIn: MAGIC_LINK_TTL_SECONDS,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          await config.email.send({
            to: email,
            subject: "Your Assay sign-in link",
            text: `Sign in to Assay: ${url}\n\nThe link works once and expires in 10 minutes. If you didn't ask for it, ignore this email.`,
            link: url,
          });
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: { ...user, email: user.email.trim().toLowerCase() } }) },
      },
    },
    advanced: {
      useSecureCookies: config.secureCookies ?? true,
      database: { generateId: () => newId() },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
