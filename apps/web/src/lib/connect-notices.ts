import type { GitHubNotice } from "../components/integrations/github-section";
import type { GoogleNotice } from "../components/integrations/google-section";

type Query = Record<string, string | string[] | undefined>;
const codeOf = (query: Query) => (typeof query.code === "string" ? query.code : "unknown");

/** The ?github= query GitHub's callback sends back. */
export function githubNotice(query: Query): GitHubNotice {
  if (query.github === "connected" || query.github === "requested") return { kind: query.github };
  return query.github === "error" ? { kind: "error", code: codeOf(query) } : null;
}

/** The ?google= query Google's callback sends back. */
export function googleNotice(query: Query): GoogleNotice {
  if (query.google === "connected") return { kind: "connected" };
  return query.google === "error" ? { kind: "error", code: codeOf(query) } : null;
}
