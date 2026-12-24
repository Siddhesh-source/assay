import { FAILING_HEADLINES } from "@assay/controls";
import type { findings } from "@assay/db";
import { describe, expect, it } from "vitest";
import { CATALOGUE } from "./catalogue";
import { toRow } from "./findings";

const finding = (explanation: unknown = null) =>
  ({ id: "f1", testId: "GH-06", resourceRef: "acme/api", severity: "high", status: "open", createdAt: new Date(0), explanation }) as unknown as typeof findings.$inferSelect;

describe("failing headlines", () => {
  it("exist for every control test, and never repeat its title", () => {
    expect(Object.keys(FAILING_HEADLINES).sort()).toEqual([...CATALOGUE.keys()].sort());
    for (const [id, headline] of Object.entries(FAILING_HEADLINES)) expect(headline.toLowerCase(), id).not.toBe(CATALOGUE.get(id)?.title.toLowerCase());
  });

  it("name an unexplained finding by what is wrong, and keep the test's title beside it", () => {
    expect(toRow(finding())).toMatchObject({ headline: "Secret scanning is off", title: "Secret scanning enabled", explained: false });
  });
});
