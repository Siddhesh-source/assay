import { AWS_TESTS, GITHUB_TESTS, GOOGLE_TESTS, type Severity } from "@assay/controls";

export type TestMeta = { id: string; title: string; criteria: string[]; severity: Severity; connector: "aws" | "github" | "google"; fixable: boolean };

/** Every control test, by id. The registry is the source of titles and criteria. */
export const CATALOGUE: ReadonlyMap<string, TestMeta> = new Map(
  [...AWS_TESTS, ...GITHUB_TESTS, ...GOOGLE_TESTS].map((t) => [t.id, { id: t.id, title: t.title, criteria: t.criteria, severity: t.severity, connector: t.connector, fixable: t.fixable }]),
);

/** The overview's control families (TDD "Key screens"), in plain words. */
export const FAMILIES = [
  { id: "CC6", name: "Access" },
  { id: "CC7", name: "Monitoring" },
  { id: "CC8", name: "Change management" },
] as const;
export type FamilyId = (typeof FAMILIES)[number]["id"];

export function familiesOf(testId: string): FamilyId[] {
  const criteria = CATALOGUE.get(testId)?.criteria ?? [];
  return FAMILIES.filter((f) => criteria.some((c) => c.startsWith(`${f.id}.`))).map((f) => f.id);
}

export const SEVERITY_RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
