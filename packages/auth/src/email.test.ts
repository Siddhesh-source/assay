import { afterEach, describe, expect, it, vi } from "vitest";
import { EmailError, resendTransport } from "./email";

const message = { to: "teammate@example.com", subject: "s", text: "t" };
const send = () => resendTransport({ apiKey: "key-for-tests", from: "Assay <hi@assay.example>" }).send(message);
afterEach(() => vi.unstubAllGlobals());

describe("resendTransport", () => {
  it.each([[403, "sender"], [401, "sender"], [422, "recipient"], [429, "unavailable"], [500, "unavailable"]] as const)("reads %i as %s, without repeating addresses", async (status, reason) => {
    vi.stubGlobal("fetch", async () => Response.json({ message: "You can only send testing emails to your own email address (me@home.example)." }, { status }));
    const error = await send().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailError);
    expect(error).toMatchObject({ reason });
    expect(String(error)).not.toMatch(/@|key-for-tests/);
  });

  it("treats no answer as worth a retry, and an accepted email as sent", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    await expect(send()).rejects.toMatchObject({ reason: "unavailable" });
    vi.stubGlobal("fetch", async () => Response.json({ id: "1" }));
    await expect(send()).resolves.toBeUndefined();
  });
});
