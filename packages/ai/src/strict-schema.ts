import { z } from "zod";

type Node = { [key: string]: unknown };
const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Array.isArray(v);

// Kept: what shapes the structure. Dropped: limits (lengths, counts, patterns), which constrained
// decoding may not support and which Zod still checks on the reply.
const KEEP = new Set(["type", "properties", "items", "required", "enum", "const", "anyOf", "additionalProperties", "description"]);

function strictify(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strictify);
  if (!isNode(node)) return node;
  const out: Node = {};
  for (const [k, v] of Object.entries(node)) {
    if (!KEEP.has(k)) continue;
    out[k] = k === "properties" && isNode(v) ? Object.fromEntries(Object.entries(v).map(([p, s]) => [p, strictify(s)])) : strictify(v);
  }
  if (out.type === "object" || isNode(out.properties)) {
    // Strict mode: every property required, nothing extra. A field Zod treats as optional becomes
    // required; one that was nullish already allows null, so the model can still leave it empty.
    out.required = Object.keys(isNode(out.properties) ? out.properties : {});
    out.additionalProperties = false;
  }
  return out;
}

/**
 * The JSON Schema of what an agent must reply, in the form constrained decoding takes
 * (Groq / OpenAI `strict: true`): the reply's shape is enforced while it's written, so a
 * reply can't come back as the wrong structure. Zod still validates everything after.
 */
export function strictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "input", target: "draft-07", unrepresentable: "any" });
  return strictify(json) as Record<string, unknown>;
}
