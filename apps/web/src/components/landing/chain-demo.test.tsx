import { createHash, webcrypto } from "node:crypto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chainHashes } from "./chain";
import { ChainDemo } from "./chain-demo";
import { SAMPLE_GENESIS, SAMPLE_RECORDS } from "./sample";

const hashes = await chainHashes(SAMPLE_RECORDS, SAMPLE_GENESIS, (t) => createHash("sha256").update(t).digest("hex"));
const states = () => SAMPLE_RECORDS.map((r) => screen.getByTestId(`sample-${r.seq}`).dataset.state);

beforeEach(() => vi.stubGlobal("crypto", webcrypto));
afterEach(() => vi.unstubAllGlobals());

describe("ChainDemo", () => {
  it("starts verified", () => {
    render(<ChainDemo records={SAMPLE_RECORDS} hashes={hashes} />);
    expect(screen.getByRole("status").textContent).toBe("5 records verified.");
    expect(new Set(states())).toEqual(new Set(["verified"]));
  });

  it("breaks the changed record and every one after it, and mends when it's put back", async () => {
    render(<ChainDemo records={SAMPLE_RECORDS} hashes={hashes} />);
    fireEvent.change(screen.getByLabelText("Record 42"), { target: { value: "Bucket invoices blocks public access: pass" } });
    await waitFor(() => expect(states()).toEqual(["verified", "broken", "broken", "broken", "broken"]));
    expect(screen.getByRole("status").textContent).toBe("Record 42 was changed. Nothing after it matches.");
    fireEvent.click(screen.getByRole("button", { name: "Put it back" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("5 records verified."));
  });

  it("says why nothing changes when the browser can't hash", () => {
    vi.stubGlobal("crypto", {});
    render(<ChainDemo records={SAMPLE_RECORDS} hashes={hashes} />);
    fireEvent.change(screen.getByLabelText("Record 42"), { target: { value: "x" } });
    expect(screen.getByRole("status").textContent).toContain("secure (https) page");
    expect(states()[1]).toBe("verified");
  });
});
