import { describe, expect, test } from "bun:test";
import {
  buildUnipileSendBody,
  emailFromUnipileAccount,
  inboundFromUnipileEmail,
  isEmailAccountType,
  isInboxArrival,
  parseUnipileSendResponse,
  textToHtml,
  unipileAccountUsable,
} from "./unipileEmailMapping";

const params = {
  from: "rep@acme.com",
  fromName: "Rep Name",
  to: ["lead@x.com"],
  subject: "Hello",
  text: "Hi\nthere & <you>",
  sendId: "send-1",
};

describe("buildUnipileSendBody", () => {
  test("a first email: account, recipients, HTML body, sender and our send id header", () => {
    const body = buildUnipileSendBody("acc1", params);
    expect(body.account_id).toBe("acc1");
    expect(body.to).toEqual([{ identifier: "lead@x.com" }]);
    expect(body.subject).toBe("Hello");
    expect(body.from).toEqual({ identifier: "rep@acme.com", display_name: "Rep Name" });
    expect(body.body).toBe("Hi<br>\nthere &amp; &lt;you&gt;");
    expect(body.custom_headers).toEqual([{ name: "X-AgentSDR-Send-Id", value: "send-1" }]);
    expect(body.reply_to).toBeUndefined();
    expect(body.cc).toBeUndefined();
  });

  test("keeps real HTML, copies and the unsubscribe headers, and names the message it replies to", () => {
    const body = buildUnipileSendBody(
      "acc1",
      { ...params, html: "<p>Hi</p>", cc: ["a@x.com"], bcc: ["b@x.com"], unsubscribeUrl: "https://app/u/1" },
      "unipile-email-9",
    );
    expect(body.body).toBe("<p>Hi</p>");
    expect(body.cc).toEqual([{ identifier: "a@x.com" }]);
    expect(body.bcc).toEqual([{ identifier: "b@x.com" }]);
    expect(body.reply_to).toBe("unipile-email-9");
    expect(body.custom_headers?.map((header) => header.name)).toEqual(["X-AgentSDR-Send-Id", "List-Unsubscribe", "List-Unsubscribe-Post"]);
  });

  test("every custom header is one Unipile accepts (X-… or List-Unsubscribe…)", () => {
    const body = buildUnipileSendBody("a", { ...params, unsubscribeUrl: "https://u" });
    for (const header of body.custom_headers ?? []) expect(/^(x-|list-unsubscribe)/i.test(header.name)).toBe(true);
  });
});

describe("parseUnipileSendResponse", () => {
  test("prefers the provider id (the Gmail message id), else the tracking id", () => {
    expect(parseUnipileSendResponse({ object: "EmailSent", tracking_id: "t1", provider_id: "g1" }).id).toBe("g1");
    expect(parseUnipileSendResponse({ tracking_id: "t1", provider_id: null }).id).toBe("t1");
    expect(parseUnipileSendResponse(null).id).toBeNull();
  });
});

describe("textToHtml", () => {
  test("escapes and keeps line breaks", () => {
    expect(textToHtml("a<b\r\nc")).toBe("a&lt;b<br>\nc");
  });
});

const arrival = {
  email_id: "e1",
  account_id: "acc1",
  event: "mail_received",
  role: "inbox",
  date: "2026-12-14T10:00:00.000Z",
  provider_id: "gmail-77",
  message_id: "<abc@mail.x.com>",
  thread_id: "thr-1",
  subject: "Re: Hello",
  body: "<p>Sounds good</p>",
  body_plain: "Sounds good",
  from_attendee: { display_name: "Lee Lead", identifier: "Lee@X.com" },
  to_attendees: [{ display_name: "Rep", identifier: "rep@acme.com" }],
  cc_attendees: [{ identifier: "boss@x.com" }],
  in_reply_to: { message_id: "<ours@acme.com>", id: "u1" },
};

describe("inboundFromUnipileEmail", () => {
  test("maps a delivery to the message the Gmail path ingests", () => {
    const message = inboundFromUnipileEmail(arrival)!;
    expect(message.gmailMessageId).toBe("gmail-77");
    expect(message.threadId).toBe("thr-1");
    expect(message.fromEmail).toBe("lee@x.com");
    expect(message.fromName).toBe("Lee Lead");
    expect(message.toEmail).toBe("rep@acme.com");
    expect(message.ccEmails).toEqual(["boss@x.com"]);
    expect(message.bodyText).toBe("Sounds good");
    expect(message.messageId).toBe("<abc@mail.x.com>");
    expect(message.inReplyTo).toBe("<ours@acme.com>");
    expect(message.internalDate?.toISOString()).toBe("2026-12-14T10:00:00.000Z");
  });

  test("falls back to the email id and the HTML body, and drops an unreadable date", () => {
    const message = inboundFromUnipileEmail({ ...arrival, provider_id: undefined, body_plain: undefined, date: "nope" })!;
    expect(message.gmailMessageId).toBe("e1");
    expect(message.bodyText).toBe("<p>Sounds good</p>");
    expect(message.internalDate).toBeNull();
  });

  test("nothing without an id", () => {
    expect(inboundFromUnipileEmail({ from_attendee: { identifier: "a@b.co" } })).toBeNull();
  });
});

describe("isInboxArrival", () => {
  test("only mail_received into the inbox counts", () => {
    expect(isInboxArrival(arrival)).toBe(true);
    expect(isInboxArrival({ ...arrival, event: "mail_sent" })).toBe(false);
    expect(isInboxArrival({ ...arrival, event: "mail_moved" })).toBe(false);
    expect(isInboxArrival({ ...arrival, role: "sent" })).toBe(false);
    expect(isInboxArrival({ ...arrival, role: undefined, folders: ["Inbox"] })).toBe(true);
    expect(isInboxArrival({ ...arrival, role: undefined, folders: ["Spam"] })).toBe(false);
  });
});

describe("accounts", () => {
  test("email account types", () => {
    for (const type of ["GOOGLE_OAUTH", "OUTLOOK", "MAIL", "google"]) expect(isEmailAccountType(type)).toBe(true);
    for (const type of ["LINKEDIN", "WHATSAPP", undefined]) expect(isEmailAccountType(type)).toBe(false);
  });

  test("the address is read from connection_params, else the name when it is one", () => {
    expect(emailFromUnipileAccount({ connection_params: { mail: { username: "Rep@Acme.com" } } })).toBe("rep@acme.com");
    expect(emailFromUnipileAccount({ connection_params: { imap_user: "x@y.io" } })).toBe("x@y.io");
    expect(emailFromUnipileAccount({ name: "rep@acme.com" })).toBe("rep@acme.com");
    expect(emailFromUnipileAccount({ name: "Rep's mailbox" })).toBeNull();
  });

  test("usable while a source is OK or RUNNING", () => {
    expect(unipileAccountUsable({ sources: [{ status: "OK" }] })).toBe(true);
    expect(unipileAccountUsable({ sources: [{ status: "CREDENTIALS" }] })).toBe(false);
    expect(unipileAccountUsable({})).toBe(true);
  });
});
