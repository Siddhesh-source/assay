import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "./field";
import { Input } from "./input";

describe("Field", () => {
  it("labels its control and links the hint", () => {
    render(
      <Field id="email" label="Work email" hint="We'll send a link.">
        <Input type="email" />
      </Field>,
    );
    const input = screen.getByLabelText("Work email");
    expect(input.getAttribute("aria-describedby")).toBe("email-hint");
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("marks the control invalid and announces the error instead of the hint", () => {
    render(
      <Field id="email" label="Work email" hint="We'll send a link." error="Enter a valid email address.">
        <Input type="email" />
      </Field>,
    );
    const input = screen.getByLabelText("Work email");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("email-error");
    expect(screen.queryByText("We'll send a link.")).toBeNull();
  });
});
