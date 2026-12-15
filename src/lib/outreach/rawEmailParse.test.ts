import { describe, expect, test } from "bun:test";
import { inboundFromMailjetParse } from "./mailjetEmailMapping";
import { parseDeliveryFromRawEmail } from "./rawEmailParse";

const RAW = [
  "From: Kuldeep Nagar <kuldeepn@example.com>",
  "To: reply@nethority.co",
  "Subject: Re: AgentSDR test email",
  "Date: Tue, 15 Dec 2026 12:56:00 +0000",
  "Message-ID: <abc123@mail.example.com>",
  "In-Reply-To: <orig@mailjet.com>",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "This is from kuldeep",
].join("\r\n");

describe("parseDeliveryFromRawEmail", () => {
  test("a raw reply reads as the message the inbound path ingests", async () => {
    const message = inboundFromMailjetParse(await parseDeliveryFromRawEmail(RAW));
    expect(message?.fromEmail).toBe("kuldeepn@example.com");
    expect(message?.fromName).toBe("Kuldeep Nagar");
    expect(message?.messageId).toBe("<abc123@mail.example.com>");
    expect(message?.inReplyTo).toBe("<orig@mailjet.com>");
    expect(message?.subject).toBe("Re: AgentSDR test email");
    expect(message?.bodyText?.trim()).toBe("This is from kuldeep");
  });
});
