/**
 * Unipile's email API, translated to and from what the rest of outreach
 * speaks. Pure: no network, no database, so every rule here is tested on its
 * own (unipileEmailMapping.test.ts). The calls themselves are in
 * unipileEmail.ts.
 *
 * Field names are Unipile's v1 API (developer.unipile.com): POST /emails,
 * the `email` webhook source (event mail_received) and GET /accounts.
 */
import type { EmailAddress } from "@/lib/email/recipients";
import { SEND_ID_HEADER } from "./sendIdHeader";
import type { InboundMessage, SendEmailParams } from "./gmail";

type Attendee = { display_name?: unknown; identifier?: unknown } | null | undefined;

function address(attendee: Attendee): EmailAddress | null {
  const email = typeof attendee?.identifier === "string" ? attendee.identifier.trim().toLowerCase() : "";
  if (!email.includes("@")) return null;
  const name = typeof attendee?.display_name === "string" && attendee.display_name.trim() ? attendee.display_name.trim() : null;
  return { email, name };
}

function addresses(list: unknown): EmailAddress[] {
  return Array.isArray(list) ? list.map((item) => address(item as Attendee)).filter((item): item is EmailAddress => item !== null) : [];
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Plain text as the HTML body Unipile expects: line breaks kept. */
export function textToHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, "<br>\n");
}

export type UnipileSendBody = {
  account_id: string;
  to: Array<{ identifier: string }>;
  cc?: Array<{ identifier: string }>;
  bcc?: Array<{ identifier: string }>;
  subject: string;
  body: string;
  from?: { identifier: string; display_name?: string };
  reply_to?: string;
  custom_headers?: Array<{ name: string; value: string }>;
};

/**
 * The POST /emails body for one send. `replyToId` is the Unipile or provider
 * id of the message being answered (see findUnipileEmailByMessageId); without
 * it the message starts a thread of its own, which Unipile's guide says to
 * title "Re: …" for a reply, as the scheduler already does.
 */
export function buildUnipileSendBody(
  accountId: string,
  params: SendEmailParams,
  replyToId?: string | null,
): UnipileSendBody {
  const identifiers = (list?: string[]) => (list ?? []).map((identifier) => ({ identifier }));
  const headers: Array<{ name: string; value: string }> = [];
  if (params.sendId) headers.push({ name: SEND_ID_HEADER, value: params.sendId });
  if (params.unsubscribeUrl) {
    headers.push({ name: "List-Unsubscribe", value: `<${params.unsubscribeUrl}>` });
    headers.push({ name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" });
  }
  return {
    account_id: accountId,
    to: identifiers(params.to),
    ...(params.cc?.length ? { cc: identifiers(params.cc) } : {}),
    ...(params.bcc?.length ? { bcc: identifiers(params.bcc) } : {}),
    subject: params.subject,
    body: params.html ?? textToHtml(params.text),
    from: { identifier: params.from, ...(params.fromName ? { display_name: params.fromName } : {}) },
    ...(replyToId ? { reply_to: replyToId } : {}),
    ...(headers.length ? { custom_headers: headers } : {}),
  };
}

/** POST /emails answers 201 { object: "EmailSent", tracking_id, provider_id }. */
export function parseUnipileSendResponse(json: unknown): { id: string | null; trackingId: string | null; providerId: string | null } {
  const body = (json && typeof json === "object" ? json : {}) as { tracking_id?: unknown; provider_id?: unknown };
  const providerId = typeof body.provider_id === "string" && body.provider_id ? body.provider_id : null;
  const trackingId = typeof body.tracking_id === "string" && body.tracking_id ? body.tracking_id : null;
  return { id: providerId ?? trackingId, trackingId, providerId };
}

/** The Unipile email object (webhook payload or GET /emails item) as the reply bridge's message. */
export type UnipileEmail = {
  id?: unknown;
  email_id?: unknown;
  event?: unknown;
  date?: unknown;
  role?: unknown;
  folders?: unknown;
  origin?: unknown;
  provider_id?: unknown;
  message_id?: unknown;
  thread_id?: unknown;
  subject?: unknown;
  body?: unknown;
  body_plain?: unknown;
  from_attendee?: Attendee;
  to_attendees?: unknown;
  cc_attendees?: unknown;
  reply_to_attendees?: unknown;
  in_reply_to?: { message_id?: unknown } | null;
};

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

/**
 * Whether a webhook delivery is mail that arrived in an inbox. Unipile also
 * posts mail_sent and mail_moved, and every folder; only an inbox arrival is
 * a reply to look at.
 */
export function isInboxArrival(payload: UnipileEmail): boolean {
  const event = str(payload.event);
  if (event && event !== "mail_received") return false;
  const role = str(payload.role);
  if (role) return role.toLowerCase() === "inbox";
  const folders = Array.isArray(payload.folders) ? payload.folders.map((folder) => String(folder).toLowerCase()) : [];
  return folders.length === 0 || folders.includes("inbox");
}

/** Null when there is no usable id or sender. */
export function inboundFromUnipileEmail(payload: UnipileEmail): InboundMessage | null {
  // For Gmail the provider id is the Gmail message id, the same id a send
  // records, so a message is one row however it is read.
  const id = str(payload.provider_id) ?? str(payload.email_id) ?? str(payload.id);
  if (!id) return null;
  const from = address(payload.from_attendee);
  const to = addresses(payload.to_attendees);
  const cc = addresses(payload.cc_attendees);
  const date = str(payload.date) ? new Date(String(payload.date)) : null;
  return {
    gmailMessageId: id,
    threadId: str(payload.thread_id),
    fromEmail: from?.email ?? null,
    fromName: from?.name ?? null,
    toEmail: to[0]?.email ?? null,
    to,
    cc,
    replyTo: addresses(payload.reply_to_attendees),
    ccEmails: cc.map((item) => item.email),
    subject: str(payload.subject),
    bodyText: str(payload.body_plain) ?? str(payload.body),
    messageId: str(payload.message_id),
    inReplyTo: str(payload.in_reply_to?.message_id),
    internalDate: date && !Number.isNaN(date.getTime()) ? date : null,
  };
}

/** Account types Unipile reports for email accounts. */
const EMAIL_ACCOUNT_TYPES = new Set(["GOOGLE", "GOOGLE_OAUTH", "OUTLOOK", "MAIL", "ICLOUD", "EXCHANGE"]);

export function isEmailAccountType(type: unknown): boolean {
  return typeof type === "string" && EMAIL_ACCOUNT_TYPES.has(type.toUpperCase());
}

type UnipileAccount = { id?: unknown; type?: unknown; name?: unknown; connection_params?: unknown; sources?: unknown };

/**
 * The mailbox address of a Unipile email account. Unipile's account object
 * carries it under connection_params (mail.username / mail.id, or imap_user
 * for IMAP); the account's name is the last resort, only when it is an address.
 */
export function emailFromUnipileAccount(account: UnipileAccount): string | null {
  const params = (account.connection_params && typeof account.connection_params === "object" ? account.connection_params : {}) as Record<string, unknown>;
  const mail = (params.mail && typeof params.mail === "object" ? params.mail : {}) as Record<string, unknown>;
  const candidates = [mail.username, mail.id, mail.email, params.imap_user, params.username, params.email, account.name];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate.trim())) return candidate.trim().toLowerCase();
  }
  return null;
}

/** Unipile's account state → ours: usable only while its source reports OK or RUNNING. */
export function unipileAccountUsable(account: UnipileAccount): boolean {
  const sources = Array.isArray(account.sources) ? account.sources : [];
  if (sources.length === 0) return true;
  return sources.some((source) => {
    const status = String((source as { status?: unknown })?.status ?? "").toUpperCase();
    return status === "OK" || status === "RUNNING";
  });
}
