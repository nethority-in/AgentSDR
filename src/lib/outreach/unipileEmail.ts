import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { requirePlatformCredentials } from "@/lib/platform/credentials";
import type { PlatformCredentials } from "@/lib/platform/catalog";
import { inOrg } from "@/lib/tenancy/scope";
import type { SendEmailParams, SendEmailResult, SentMessage } from "./gmail";
import { mailboxes } from "./schema";
import { EmailSendError } from "./sendErrors";
import { SEND_ID_HEADER } from "./sendIdHeader";
import {
  buildUnipileSendBody,
  parseUnipileSendResponse,
  type UnipileEmail,
} from "./unipileEmailMapping";

/**
 * Email through the organization's own Unipile workspace: the calls behind a
 * mailbox whose `provider` is "unipile" (an account linked with Unipile's
 * hosted sign-in, so no Google service account or domain-wide delegation).
 * The rules that translate fields are in unipileEmailMapping.ts.
 */

type UnipileCredentials = PlatformCredentials["unipile"];

/**
 * A refusal or failure from Unipile. `status` is set only for an answer that
 * means "not accepted" (4xx): sendErrors.ts reads it as proof nothing went
 * out. A 5xx or a timeout may have sent the message, so those keep their
 * status in `providerStatus` and classify as uncertain, to be settled by
 * looking in Sent (sendReconcile.ts), never re-sent blind.
 */
export class UnipileHttpError extends Error {
  status?: number;
  providerStatus: number;

  constructor(providerStatus: number, message: string) {
    super(message);
    this.name = "UnipileHttpError";
    this.providerStatus = providerStatus;
    if (providerStatus >= 400 && providerStatus < 500 && ![408, 429].includes(providerStatus)) this.status = providerStatus;
  }
}

async function unipileJson(
  credentials: UnipileCredentials,
  path: string,
  init: { method: "GET" | "POST"; body?: unknown; idempotencyKey?: string | null; timeoutMs?: number },
): Promise<unknown> {
  const response = await fetch(`${credentials.baseUrl}/api/v1${path}`, {
    method: init.method,
    headers: {
      "X-API-KEY": credentials.apiKey,
      accept: "application/json",
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey.slice(0, 255) } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new UnipileHttpError(
      response.status,
      `Unipile answered ${response.status} to ${init.method} ${path}${detail ? `: ${detail.slice(0, 300)}` : ""}`,
    );
  }
  return response.status === 204 ? null : response.json().catch(() => null);
}

/** The Unipile account behind a sender address, or null for a Google mailbox (or one that does not exist). */
export async function unipileAccountForSender(from: string): Promise<string | null> {
  const [mailbox] = await db
    .select({ provider: mailboxes.provider, unipileAccountId: mailboxes.unipileAccountId })
    .from(mailboxes)
    .where(and(inOrg(mailboxes), eq(mailboxes.emailAddress, from.trim().toLowerCase())))
    .limit(1);
  return mailbox?.provider === "unipile" ? mailbox.unipileAccountId : null;
}

type EmailList = { items?: UnipileEmail[]; cursor?: string | null };

/** The Unipile id of the message with this RFC Message-ID, so a reply can name it. Null when not found. */
export async function findUnipileEmailByMessageId(
  credentials: UnipileCredentials,
  accountId: string,
  rfcMessageId: string,
): Promise<string | null> {
  const query = new URLSearchParams({ account_id: accountId, message_id: rfcMessageId, limit: "1", meta_only: "true" });
  const list = (await unipileJson(credentials, `/emails?${query}`, { method: "GET", timeoutMs: 15_000 })) as EmailList | null;
  const id = list?.items?.[0]?.id;
  return typeof id === "string" && id ? id : null;
}

const normalizedSubject = (subject: unknown) => String(subject ?? "").replace(/\s+/g, " ").trim().toLowerCase();

function headerValue(item: UnipileEmail & { headers?: unknown }, name: string): string | null {
  if (!Array.isArray(item.headers)) return null;
  const found = item.headers.find((header) => String((header as { name?: unknown })?.name ?? "").toLowerCase() === name.toLowerCase());
  const value = (found as { value?: unknown } | undefined)?.value;
  return typeof value === "string" ? value : null;
}

/**
 * Looks in the account's Sent mail for the email an unsettled outreach_emails
 * row stands for. A message carrying SEND_ID_HEADER matches by it alone; else
 * by recipient, subject and time. Throws when Unipile cannot be asked; null
 * means it was asked and the message is not there.
 */
export async function findSentViaUnipile(
  credentials: UnipileCredentials,
  accountId: string,
  search: { to: string; subject: string | null; sendId: string; after: Date },
): Promise<SentMessage | null> {
  // Two minutes of slack for clock skew, as the Gmail lookup has.
  const earliest = new Date(search.after.getTime() - 2 * 60 * 1000);
  const query = new URLSearchParams({
    account_id: accountId,
    to: search.to,
    after: earliest.toISOString(),
    limit: "50",
    include_headers: "true",
  });
  const list = (await unipileJson(credentials, `/emails?${query}`, { method: "GET" })) as EmailList | null;
  const wanted = normalizedSubject(search.subject);
  for (const item of list?.items ?? []) {
    if (String(item.role ?? "").toLowerCase() !== "sent") continue;
    const sentAt = typeof item.date === "string" ? new Date(item.date) : null;
    const sendId = headerValue(item, SEND_ID_HEADER);
    const matches = sendId
      ? sendId === search.sendId
      : Boolean(wanted) && normalizedSubject(item.subject) === wanted && sentAt !== null && sentAt.getTime() >= earliest.getTime();
    if (!matches) continue;
    const id = (typeof item.provider_id === "string" && item.provider_id) || (typeof item.id === "string" ? item.id : "");
    if (!id) continue;
    return {
      id,
      threadId: typeof item.thread_id === "string" ? item.thread_id : null,
      messageId: typeof item.message_id === "string" ? item.message_id : null,
      sentAt: sentAt && !Number.isNaN(sentAt.getTime()) ? sentAt : null,
    };
  }
  return null;
}

/** Sends one email from a Unipile-linked mailbox, returning what later sends need to thread under it. */
export async function sendEmailViaUnipile(accountId: string, params: SendEmailParams): Promise<SendEmailResult> {
  let credentials: UnipileCredentials;
  try {
    credentials = await requirePlatformCredentials("unipile");
  } catch (err) {
    throw new EmailSendError("auth", err);
  }

  // A reply names the message it answers; if it cannot be found the message
  // goes out as a new thread under its "Re:" subject rather than not at all.
  let replyToId: string | null = null;
  if (params.inReplyTo) {
    try {
      replyToId = await findUnipileEmailByMessageId(credentials, accountId, params.inReplyTo);
    } catch (err) {
      console.warn("[outreach/unipile] could not find the message to reply to; sending as a new thread:", err);
    }
  }

  let body;
  try {
    body = buildUnipileSendBody(accountId, params, replyToId);
  } catch (err) {
    throw new EmailSendError("prepare", err);
  }

  const startedAt = new Date();
  let sent: ReturnType<typeof parseUnipileSendResponse>;
  try {
    // The send id as Idempotency-Key: a retry of the same claim returns the
    // original result instead of sending a second copy.
    sent = parseUnipileSendResponse(await unipileJson(credentials, "/emails", {
      method: "POST",
      body,
      idempotencyKey: params.sendId ?? null,
    }));
  } catch (err) {
    throw new EmailSendError("send", err);
  }

  // The send answer carries no RFC Message-ID or thread id. They are read back
  // so later steps can reply under this one; the message is out already, so
  // nothing here may throw.
  let messageId: string | null = null;
  let threadId: string | null = null;
  if (params.sendId) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    try {
      const found = await findSentViaUnipile(credentials, accountId, {
        to: params.to[0],
        subject: params.subject,
        sendId: params.sendId,
        after: startedAt,
      });
      messageId = found?.messageId ?? null;
      threadId = found?.threadId ?? null;
    } catch (err) {
      console.error("[outreach/unipile] failed to read back Message-Id after send:", err);
    }
  }
  return { id: sent.id, messageId, threadId };
}

/** Every email account in the organization's Unipile workspace. */
export async function listUnipileEmailAccounts(): Promise<Array<Record<string, unknown>>> {
  const credentials = await requirePlatformCredentials("unipile");
  const accounts: Array<Record<string, unknown>> = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    const query: string = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : "?limit=100";
    const body = (await unipileJson(credentials, `/accounts${query}`, { method: "GET" })) as
      | { items?: Array<Record<string, unknown>>; cursor?: string | null }
      | null;
    accounts.push(...(body?.items ?? []));
    cursor = body?.cursor ?? null;
    if (!cursor) break;
  }
  return accounts;
}

/** A single-use Unipile URL where someone signs in to Gmail, Outlook or an IMAP mailbox. */
export async function createEmailHostedAuthLink(input: {
  name: string;
  successRedirectUrl: string;
  failureRedirectUrl: string;
  notifyUrl?: string;
  expiresInMinutes?: number;
}): Promise<string> {
  const credentials = await requirePlatformCredentials("unipile");
  const body = (await unipileJson(credentials, "/hosted/accounts/link", {
    method: "POST",
    body: {
      type: "create",
      providers: ["GOOGLE", "OUTLOOK", "MAIL"],
      expiresOn: new Date(Date.now() + (input.expiresInMinutes ?? 15) * 60_000).toISOString(),
      api_url: credentials.baseUrl,
      name: input.name,
      success_redirect_url: input.successRedirectUrl,
      failure_redirect_url: input.failureRedirectUrl,
      ...(input.notifyUrl ? { notify_url: input.notifyUrl } : {}),
    },
    timeoutMs: 15_000,
  })) as { url?: unknown } | null;
  if (typeof body?.url !== "string" || !body.url) throw new Error("Unipile did not return a sign-in link");
  return body.url;
}

/** Reads one email by its Unipile id: used to fill a webhook delivery that lacks the thread id. */
export async function fetchUnipileEmail(accountId: string, emailId: string): Promise<UnipileEmail | null> {
  const credentials = await requirePlatformCredentials("unipile");
  try {
    return (await unipileJson(credentials, `/emails/${encodeURIComponent(emailId)}?account_id=${encodeURIComponent(accountId)}`, {
      method: "GET",
      timeoutMs: 15_000,
    })) as UnipileEmail | null;
  } catch (err) {
    if (err instanceof UnipileHttpError && err.providerStatus === 404) return null;
    throw err;
  }
}
