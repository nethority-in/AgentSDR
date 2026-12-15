import { describe, expect, test } from "bun:test";
import {
  buildMailjetSendMessage,
  inboundFromMailjetParse,
  refusedHeaderName,
  parseAddress,
  parseMailjetSendResponse,
} from "./mailjetEmailMapping";

const sender = { email: "hello@acme.com", name: "Acme", replyTo: null };

describe("buildMailjetSendMessage", () => {
  test("maps a first email", () => {
    const message = buildMailjetSendMessage(
      { from: "hello@acme.com", to: ["a@b.com"], subject: "Hi", text: "Line1\nLine2", sendId: "send-1", unsubscribeUrl: "https://u/x" },
      sender,
    );
    expect(message.From).toEqual({ Email: "hello@acme.com", Name: "Acme" });
    expect(message.To).toEqual([{ Email: "a@b.com" }]);
    expect(message.HTMLPart).toBe("Line1<br>\nLine2");
    expect(message.CustomID).toBe("send-1");
    expect(message.Headers["Message-ID"]).toBeUndefined();
    expect(message.Headers["X-AgentSDR-Send-Id"]).toBe("send-1");
    expect(message.Headers["List-Unsubscribe"]).toBe("<https://u/x>");
    expect(message.Headers["In-Reply-To"]).toBeUndefined();
  });

  test("threads a follow-up and prefers the per-send name and the Reply-To", () => {
    const message = buildMailjetSendMessage(
      { from: "hello@acme.com", fromName: "Kuldeep", to: ["a@b.com"], cc: ["c@d.com"], subject: "Re: Hi", text: "x", inReplyTo: "<p@x>", references: ["<p@x>", "<q@x>"] },
      { ...sender, replyTo: "replies@parse.acme.com" },
    );
    expect(message.From.Name).toBe("Kuldeep");
    expect(message.ReplyTo).toEqual({ Email: "replies@parse.acme.com", Name: "Kuldeep" });
    expect(message.Cc).toEqual([{ Email: "c@d.com" }]);
    expect(message.Headers["In-Reply-To"]).toBe("<p@x>");
    expect(message.Headers.References).toBe("<p@x> <q@x>");
  });
});

describe("refusedHeaderName", () => {
  test("reads the header Mailjet names", () => {
    expect(refusedHeaderName('{"ErrorCode":"send-0011","ErrorMessage":"Header cannot be customized","ErrorRelatedTo":["Headers[\\"List-Unsubscribe\\"]"]}')).toBe("List-Unsubscribe");
    expect(refusedHeaderName("send-0011 ... Headers[Message-ID]")).toBe("Message-ID");
  });
  test("null for other errors", () => expect(refusedHeaderName("Sender not allowed")).toBeNull());
  test("a header can be dropped", () => {
    const message = buildMailjetSendMessage({ from: "a@b.com", to: ["c@d.com"], subject: "s", text: "t", sendId: "x" }, sender, ["X-AgentSDR-Send-Id"]);
    expect(message.Headers["X-AgentSDR-Send-Id"]).toBeUndefined();
  });
});

describe("parseMailjetSendResponse", () => {
  test("reads the message id", () => {
    expect(parseMailjetSendResponse({ Messages: [{ Status: "success", To: [{ MessageID: 123 }] }] })).toEqual({ id: "123", error: null });
  });
  test("reads a refusal", () => {
    const out = parseMailjetSendResponse({ Messages: [{ Status: "error", Errors: [{ ErrorMessage: "Sender not allowed" }] }] });
    expect(out.id).toBeNull();
    expect(out.error).toBe("Sender not allowed");
  });
  test("an empty answer is an error", () => {
    expect(parseMailjetSendResponse({}).error).not.toBeNull();
  });
});

describe("parseAddress", () => {
  test("name and address", () => expect(parseAddress('"Jo, B" <Jo@X.com>')).toEqual({ email: "jo@x.com", name: "Jo, B" }));
  test("bare address", () => expect(parseAddress("jo@x.com")).toEqual({ email: "jo@x.com", name: null }));
  test("not an address", () => expect(parseAddress("nope")).toBeNull());
});

describe("inboundFromMailjetParse", () => {
  test("maps a reply", () => {
    const message = inboundFromMailjetParse({
      Sender: "lead@x.com",
      From: "Lead <lead@x.com>",
      Recipient: "replies@parse.acme.com",
      Subject: "Re: Hi",
      Date: "Mon, 14 Dec 2026 10:00:00 +0000",
      Headers: { "Message-ID": "<abc@x.com>", "In-Reply-To": "<send-1@acme.com>", To: "Acme <replies@parse.acme.com>" },
      "Text-part": "Sounds good",
    });
    expect(message?.gmailMessageId).toBe("mailjet:<abc@x.com>");
    expect(message?.fromEmail).toBe("lead@x.com");
    expect(message?.inReplyTo).toBe("<send-1@acme.com>");
    expect(message?.bodyText).toBe("Sounds good");
    expect(message?.toEmail).toBe("replies@parse.acme.com");
  });
  test("needs a Message-ID", () => {
    expect(inboundFromMailjetParse({ From: "a@b.com", Headers: {} })).toBeNull();
  });
});
