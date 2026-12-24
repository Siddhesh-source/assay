const isGroup = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length > 0;

function text(value: unknown): string {
  if (value === null || value === undefined) return "not set";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** Observed values as name and text, one line each: a group's settings are listed under their own names. */
export function observedFacts(values: Record<string, unknown>, prefix = ""): [name: string, value: string][] {
  return Object.entries(values).flatMap(([key, value]): [string, string][] => (isGroup(value) ? observedFacts(value, `${prefix}${key}.`) : [[`${prefix}${key}`, text(value)]]));
}
