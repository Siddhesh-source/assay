import { describe, expect, it } from "vitest";
import { slugSchema, suggestSlug } from "./slug";

describe("suggestSlug", () => {
  it.each([
    ["Acme, Inc.", "acme-inc"],
    ["  Café   Société ", "cafe-societe"],
    ["ACME--Infra__Team", "acme-infra-team"],
    ["x".repeat(60), "x".repeat(40)],
    [`${"a".repeat(39)} b`, "a".repeat(39)],
  ])("%s → %s", (name, slug) => {
    expect(suggestSlug(name)).toBe(slug);
  });
});

describe("slugSchema", () => {
  it.each(["acme", "acme-infra", "a1b", "x".repeat(40)])("accepts %s", (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });
  it.each(["ab", "x".repeat(41), "Acme", "-acme", "acme-", "ac--me", "ac_me", "sign-in", "api", "onboarding"])(
    "rejects %s",
    (slug) => {
      expect(slugSchema.safeParse(slug).success).toBe(false);
    },
  );
});
