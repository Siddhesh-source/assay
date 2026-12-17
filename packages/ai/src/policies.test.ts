import { describe, expect, it } from "vitest";
import { citedIds, confirmMarkers, POLICIES, POLICY_KEYS } from "./policies";

describe("policy catalogue", () => {
  it("has the 12 standard policies with unique keys, an outline and criteria", () => {
    expect(POLICIES).toHaveLength(12);
    expect(new Set(POLICY_KEYS).size).toBe(12);
    for (const p of POLICIES) {
      expect(p.key).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(p.outline.length).toBeGreaterThanOrEqual(3);
      expect(p.criteria.length).toBeGreaterThan(0);
      for (const t of p.tests) expect(t).toMatch(/^(AWS|GH|GW)-\d{2}$/);
    }
  });

  it("reads confirm markers and citation ids out of a draft", () => {
    const sections = [{ heading: "Backups", body_md: "We keep backups for 7 days [E2]. Restores are tested [OWNER TO CONFIRM: how often are restores tested?]. See [E1, E3]." }];
    expect(confirmMarkers(sections)).toEqual(["how often are restores tested?"]);
    expect(citedIds(sections[0]?.body_md ?? "")).toEqual(["E2", "E1", "E3"]);
  });
});
