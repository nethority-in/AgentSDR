import { SEND_ID_HEADER } from "./sendIdHeader";
import type { InboundMessage, SendEmailParams } from "./gmail";
import { textToHtml } from "./unipileEmailMapping";
import type { EmailAddress } from "@/lib/email/recipients";

/**
 * Pure translation between AgentSDR's email shapes and Mailjet's: the Send API
 * v3.1 body, its answer, and the Parse API's inbound JSON. The calls
 * themselves are in mailjetEmail.ts.
 */

export type MailjetRecipient = { Email: string; Name?: string };

export type MailjetSendMessage = {
  From: MailjetRecipient;
  To: MailjetRecipient[];
  Cc?: MailjetRecipient[];
  Bcc?: MailjetRecipient[];
  ReplyTo?: MailjetRecipient;
  Subject: string;
  TextPart: string;
  HTMLPart: string;
  CustomID?: string;
  Headers: Record<string, string>;
};

/** The header a send-0011 error says Mailjet will not let us set ("Headers[Name]"), or null. */
export function refusedHeaderName(errorText: string): string | null {
  return errorText.match(/send-0011[\s\S]*?Headers\[\\?"?([A-Za-z0-9-]+)/)?.[1] ?? errorText.match(/Headers\[\\?"?([A-Za-z0-9-]+)/)?.[1] ?? null;
}

export function buildMailjetSendMessage(
  params: SendEmailParams,
  sender: { email: string; name: string | null; replyTo: string | null },
  dropHeaders: readonly string[] = [],
): MailjetSendMessage {
  const recipients = (list?: string[]) => (list ?? []).map((Email) => ({ Email }));
  const headers: Record<string, string> = {};
  if (params.sendId) headers[SEND_ID_HEADER] = params.sendId;
  if (params.inReplyTo) headers["In-Reply-To"] = params.inReplyTo;
  if (params.references?.length) headers.References = params.references.join(" ");
  if (params.unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${params.unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  // Mailjet refuses some headers in this collection (error send-0011): the ones it names are left out on a retry.
  for (const name of dropHeaders) delete headers[name];
  const name = params.fromName?.trim() || sender.name?.trim() || undefined;
  return {
    From: { Email: sender.email, ...(name ? { Name: name } : {}) },
    To: recipients(params.to),
    ...(params.cc?.length ? { Cc: recipients(params.cc) } : {}),
    ...(params.bcc?.length ? { Bcc: recipients(params.bcc) } : {}),
    ...(sender.replyTo ? { ReplyTo: { Email: sender.replyTo, ...(name ? { Name: name } : {}) } } : {}),
    Subject: params.subject,
    TextPart: params.text,
    HTMLPart: params.html ?? textToHtml(params.text),
    ...(params.sendId ? { CustomID: params.sendId } : {}),
    Headers: headers,
  };
}

/**
 * POST /v3.1/send answers { Messages: [{ Status: "success", To: [{ MessageID, MessageUUID }] }] }.
 * Returns the first recipient's MessageID, or the error text of a refused message.
 */
export function parseMailjetSendResponse(json: unknown): { id: string | null; error: string | null } {
  const messages = (json as { Messages?: unknown } | null)?.Messages;
  const first = (Array.isArray(messages) ? messages[0] : null) as
    | { Status?: string; To?: Array<{ MessageID?: number | string }>; Errors?: Array<{ ErrorMessage?: string }> }
    | null;
  if (!first) return { id: null, error: "Mailjet's answer had no message" };
  if (first.Status !== "success") {
    const reasons = (first.Errors ?? []).map((error) => error.ErrorMessage).filter(Boolean).join("; ");
    return { id: null, error: reasons || `Mailjet refused the message (${first.Status ?? "no status"})` };
  }
  const id = first.To?.[0]?.MessageID;
  return { id: id === undefined || id === null ? null : String(id), error: null };
}

/** "Name <a@b.com>" or "a@b.com". */
export function parseAddress(value: unknown): EmailAddress | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^<>\s]+@[^<>\s]+)>\s*$/) ?? value.match(/^\s*()([^<>\s,]+@[^<>\s,]+)\s*$/);
  if (!match) return null;
  return { email: match[2].toLowerCase(), name: match[1]?.trim() || null };
}

function addressList(value: unknown): EmailAddress[] {
  if (typeof value !== "string") return [];
  return value.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(parseAddress).filter((item): item is EmailAddress => item !== null);
}

/** Header values arrive as a string, or an array when repeated. */
function header(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== "object") return null;
  for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
    if (key.toLowerCase() !== name.toLowerCase()) continue;
    const text = Array.isArray(value) ? value[0] : value;
    return typeof text === "string" && text.trim() ? text.trim() : null;
  }
  return null;
}

/** The first Message-ID in an In-Reply-To / References value. */
function firstMessageId(value: string | null): string | null {
  return value?.match(/<[^<>\s]+>/)?.[0] ?? null;
}

/**
 * A Parse API delivery (Sender, Recipient, From, Subject, Headers, Text-part…)
 * as the message the Gmail path already ingests. Null when it has no sender or
 * Message-ID to identify it by. Mailjet has no thread id: the reply bridge
 * matches by In-Reply-To and sender.
 */
export function inboundFromMailjetParse(payload: Record<string, unknown>): InboundMessage | null {
  const headers = payload.Headers;
  const messageId = firstMessageId(header(headers, "Message-ID"));
  const from = parseAddress(payload.From) ?? parseAddress(payload.Sender);
  if (!messageId || !from) return null;
  const to = addressList(header(headers, "To") ?? payload.Recipient);
  const cc = addressList(header(headers, "Cc"));
  const date = typeof payload.Date === "string" ? new Date(payload.Date) : null;
  const text = typeof payload["Text-part"] === "string" && payload["Text-part"].trim() ? (payload["Text-part"] as string) : null;
  const html = typeof payload["Html-part"] === "string" && payload["Html-part"].trim() ? (payload["Html-part"] as string) : null;
  return {
    gmailMessageId: `mailjet:${messageId}`,
    threadId: null,
    fromEmail: from.email,
    fromName: from.name,
    toEmail: to[0]?.email ?? null,
    to,
    cc,
    replyTo: addressList(header(headers, "Reply-To")),
    ccEmails: cc.map((item) => item.email),
    subject: typeof payload.Subject === "string" ? payload.Subject : null,
    bodyText: text ?? html,
    messageId,
    inReplyTo: firstMessageId(header(headers, "In-Reply-To")) ?? firstMessageId(header(headers, "References")),
    internalDate: date && !Number.isNaN(date.getTime()) ? date : null,
  };
}
