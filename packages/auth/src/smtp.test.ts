import { createServer, type AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { smtpError, smtpTransport } from "./smtp";

const reply = (command: string, code: string, responseCode: number, response = "no me@home.example") => ({ command, code, responseCode, response, permanent: responseCode >= 500 });

describe("smtpError", () => {
  it.each([
    ["a wrong password", reply("AUTH PLAIN", "EAUTH", 535), "sender"],
    ["a refused sender", reply("MAIL FROM", "EENVELOPE", 553), "sender"],
    ["an unknown mailbox", reply("RCPT TO", "EENVELOPE", 550), "recipient"],
    ["Gmail's daily limit", reply("RCPT TO", "EENVELOPE", 550, "5.4.5 Daily user sending limit exceeded"), "unavailable"],
    ["a busy server", reply("RCPT TO", "EENVELOPE", 451), "unavailable"],
    ["no connection", { code: "ESOCKET" }, "unavailable"],
    ["anything else", "boom", "unavailable"],
  ])("reads %s, without repeating the server's words", (_, error, reason) => {
    const result = smtpError(error);
    expect(result.reason).toBe(reason);
    expect(result.message).not.toMatch(/@|limit|boom/);
  });
});

describe("smtpTransport", () => {
  it("never signs in to a server that won't encrypt", async () => {
    const heard: string[] = [];
    const server = createServer((socket) => {
      socket.write("220 test\r\n");
      socket.on("error", () => undefined);
      socket.on("data", (data) => {
        heard.push(data.toString());
        socket.write(data.toString().startsWith("EHLO") ? "250-test\r\n250 AUTH PLAIN LOGIN\r\n" : "502 no\r\n");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const transport = smtpTransport({ host: "127.0.0.1", port, user: "u", password: "test-only", from: "a@example.com" });
    await expect(transport.send({ to: "b@example.com", subject: "s", text: "t" })).rejects.toMatchObject({ reason: "unavailable" });
    expect(heard.join("")).toContain("EHLO");
    expect(heard.join("")).not.toContain("AUTH");
    server.close();
  });
});
