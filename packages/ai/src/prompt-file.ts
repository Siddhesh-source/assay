import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type PromptFile = { agent: string; version: string; system: string; user: string };

const PROMPTS_DIR = fileURLToPath(new URL("../prompts/", import.meta.url));

/** Reads prompts/<name>.md: front matter (agent, version), then "# SYSTEM" and "# USER" sections. */
export function parsePromptFile(text: string): PromptFile {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n# SYSTEM\r?\n([\s\S]*?)\r?\n# USER\r?\n([\s\S]*?)\s*$/.exec(text);
  if (!m) throw new Error("A prompt file needs front matter, then # SYSTEM and # USER sections.");
  const meta = Object.fromEntries((m[1] ?? "").split(/\r?\n/).map((l) => l.split(/:\s*/, 2) as [string, string]));
  if (!meta.agent || !meta.version) throw new Error("A prompt file's front matter needs agent and version.");
  return { agent: meta.agent, version: meta.version, system: (m[2] ?? "").trim(), user: (m[3] ?? "").trim() };
}

export function loadPrompt(name: string): PromptFile {
  return parsePromptFile(readFileSync(`${PROMPTS_DIR}${name}.md`, "utf8"));
}

/**
 * {{a.b}} inserts a value (arrays joined with ", "); {{a.b | json}} inserts it as JSON;
 * {{#each list}}…{{/each}} repeats its body with each item's fields in scope. Unknown paths throw.
 */
export function renderTemplate(template: string, vars: Record<string, unknown>): string {
  // One pass over the template: inserted values are never read again, so a repo file that
  // contains "{{template}}" stays text.
  return template.replace(TOKEN, (_, eachPath: string | undefined, body: string | undefined, path: string | undefined, json: string | undefined) => {
    if (eachPath !== undefined) {
      const list = lookup(vars, eachPath);
      if (!Array.isArray(list)) throw new Error(`The prompt repeats {{#each ${eachPath}}}, which isn't a list in the input.`);
      return list.map((item: unknown) => renderTemplate(body ?? "", { ...vars, ...(item !== null && typeof item === "object" ? item : {}) })).join("");
    }
    const value = lookup(vars, path ?? "");
    if (json) return JSON.stringify(value);
    return Array.isArray(value) ? value.join(", ") : String(value);
  });
}

const TOKEN = /\{\{#each\s+([\w.]+)\s*\}\}([\s\S]*?)\{\{\/each\}\}|\{\{\s*([\w.]+)\s*(\|\s*json\s*)?\}\}/g;

function lookup(vars: Record<string, unknown>, path: string): unknown {
  let value: unknown = vars;
  for (const key of path.split(".")) {
    if (value === null || typeof value !== "object" || !(key in value)) throw new Error(`The prompt uses {{${path}}}, which the input doesn't have.`);
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
