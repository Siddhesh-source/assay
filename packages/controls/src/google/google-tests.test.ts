import { GoogleSnapshot } from "@assay/connectors";
import { describe, expect, it } from "vitest";
import { GOOGLE_TESTS } from "../registry";
import { overallStatus } from "../types";
import compliantJson from "./fixtures/compliant.json";
import noncompliantJson from "./fixtures/noncompliant.json";
import { GW_02 } from "./gw-02-departed";
import { GW_04 } from "./gw-04-dormant";

const compliant = GoogleSnapshot.parse(compliantJson);
const noncompliant = GoogleSnapshot.parse(noncompliantJson);

describe("Google Workspace control tests", () => {
  it("cover GW-01 to GW-04 in order", () => {
    expect(GOOGLE_TESTS.map((t) => t.id)).toEqual(["GW-01", "GW-02", "GW-03", "GW-04"]);
  });

  describe.each(GOOGLE_TESTS.map((t) => [t.id, t] as const))("%s", (_id, test) => {
    it("passes the compliant fixture and fails the noncompliant one", () => {
      expect(overallStatus(test.run(compliant))).toBe("pass");
      expect(overallStatus(test.run(noncompliant))).toBe("fail");
    });

    it("is pure, never shows an address, and explains every result in one sentence", () => {
      const before = structuredClone(noncompliant);
      expect(test.run(noncompliant)).toEqual(test.run(noncompliant));
      expect(noncompliant).toEqual(before);
      const results = [...test.run(compliant), ...test.run(noncompliant)];
      expect(JSON.stringify(results)).not.toMatch(/@/);
      const reasons = results.map((r) => `${r.status} ${r.resourceRef}: ${r.reason}`);
      for (const r of reasons) expect(r).toMatch(/\.$/);
      expect(reasons).toMatchSnapshot();
    });
  });

  it("GW-02 is not applicable until the org enters a departed list, and matches aliases", () => {
    expect(GW_02.run({ ...compliant, departed: null })).toEqual([]);
    const ivy = noncompliant.users.find((u) => u.emailHashes.length > 1);
    expect(GW_02.run(noncompliant).find((r) => r.status === "fail")?.resourceRef).toBe(ivy?.ref);
  });

  it("GW-02 passes a departed person whose account is suspended", () => {
    expect(GW_02.run(compliant).map((r) => r.status)).toEqual(["pass", "pass"]);
  });

  it("GW-04 counts a never-used account from its creation, and 90 days is still fine", () => {
    const first = compliant.users[0];
    if (!first) throw new Error("fixture has no users");
    const at = (lastLoginAt: string | null, createdAt: string) => GW_04.run({ ...compliant, users: [{ ...first, lastLoginAt, createdAt }] })[0]?.status;
    expect(at(null, "2026-09-18T08:00:00.000Z")).toBe("pass");
    expect(at(null, "2026-09-17T08:00:00.000Z")).toBe("fail");
    expect(at("2026-09-18T08:00:00.000Z", "2020-01-01T00:00:00.000Z")).toBe("pass");
  });
});
