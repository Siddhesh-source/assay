import { env } from "./env";

export type GitHubApp = { slug: string; clientId: string; clientSecret: string };

/** The GitHub App this server installs, or null when it isn't configured. */
export function githubApp(): GitHubApp | null {
  const { GITHUB_APP_SLUG: slug, GITHUB_APP_CLIENT_ID: clientId, GITHUB_APP_CLIENT_SECRET: clientSecret } = env();
  return slug && clientId && clientSecret ? { slug, clientId, clientSecret } : null;
}

export const GITHUB_INSTALL_PURPOSE = "github-install";
