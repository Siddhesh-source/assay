import { describe, expect, it } from "vitest";
import { z } from "zod";
import { strictJsonSchema } from "./strict-schema";

describe("strictJsonSchema", () => {
  it("requires every field, forbids extras, keeps nullability, and leaves limits to Zod", () => {
    const schema = z.object({
      title: z.string().max(10),
      note: z.string().nullish(),
      reason: z.string().default(""),
      items: z.array(z.object({ kind: z.enum(["a", "b"]) })).min(1).max(3),
      tag: z.string().transform((s) => s.toUpperCase()),
    });
    expect(strictJsonSchema(schema)).toEqual({
      type: "object",
      properties: {
        title: { type: "string" },
        note: { type: ["string", "null"] },
        reason: { type: "string" },
        items: { type: "array", items: { type: "object", properties: { kind: { type: "string", enum: ["a", "b"] } }, required: ["kind"], additionalProperties: false } },
        tag: { type: "string" },
      },
      required: ["title", "note", "reason", "items", "tag"],
      additionalProperties: false,
    });
  });

  it("produces replies Zod accepts: a strict reply with nulls still parses", () => {
    const schema = z.object({ note: z.string().nullish(), reason: z.string().default("") });
    expect(schema.parse({ note: null, reason: "x" })).toEqual({ note: null, reason: "x" });
  });
});
