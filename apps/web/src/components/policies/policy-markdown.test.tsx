import type { PolicyCitation } from "@assay/ai/policies";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PolicyMarkdown } from "./policy-markdown";

const citations: PolicyCitation[] = [
  { id: "E1", summary: "Company profile entered by the owner: 18 people.", source: { kind: "profile" } },
  { id: "E2", summary: "AWS-08 passed on 2 of 2 resources.", source: { kind: "test", testId: "AWS-08", status: "pass", evidenceId: "0190f4c0-0000-7000-8000-000000000001", seq: "4" } },
];

describe("PolicyMarkdown", () => {
  it("renders paragraphs, lists, emphasis, citation chips and confirm markers", () => {
    const { container } = render(
      <PolicyMarkdown evidenceBase="/acme/evidence" citations={citations} text={"We are **18** people [E1].\n\n- Backups run daily [E2, E9].\n- Restores are tested [OWNER TO CONFIRM: how often?].\n\nUse `pg_dump` *carefully*."} />,
    );
    expect(container.querySelectorAll("p")).toHaveLength(2);
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("strong")?.textContent).toBe("18");
    expect(container.querySelector("code")?.textContent).toBe("pg_dump");
    expect(container.querySelector("em")?.textContent).toBe("carefully");
    expect(screen.getByRole("link", { name: "E2: AWS-08 passed on 2 of 2 resources." }).getAttribute("href")).toBe("/acme/evidence?r=0190f4c0-0000-7000-8000-000000000001");
    expect(screen.getByRole("link", { name: /^E1:/ }).getAttribute("href")).toBe("#citation-E1");
    expect(screen.getByText("E9").textContent).toBe("E9 (not in the evidence list)");
    expect(container.querySelector("mark[data-confirm]")?.textContent).toBe("To confirm: how often?");
  });

  it("never renders html from the text", () => {
    const { container } = render(<PolicyMarkdown evidenceBase="/acme/evidence" citations={[]} text={'<img src=x onerror="alert(1)"> <script>bad()</script>'} />);
    expect(container.querySelector("img, script")).toBeNull();
    expect(container.textContent).toContain("<img src=x");
  });
});
