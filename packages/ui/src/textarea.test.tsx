import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "./field";
import { Textarea } from "./textarea";

describe("Textarea", () => {
  it("is labelled and described by Field like Input", () => {
    render(
      <Field id="notes" label="Notes" hint="One per line.">
        <Textarea rows={3} />
      </Field>,
    );
    const box = screen.getByRole("textbox", { name: "Notes" });
    expect(box.tagName).toBe("TEXTAREA");
    expect(box.getAttribute("aria-describedby")).toBe("notes-hint");
  });
});
