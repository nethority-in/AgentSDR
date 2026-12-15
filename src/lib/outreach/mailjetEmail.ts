import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { channelRules } from "@/lib/channels/rules.server";
import { requirePlatformCredentials } from "@/lib/platform/credentials";
import type { PlatformCredentials } from "@/lib/platform/catalog";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import type { SendEmailParams, SendEmailResult, SentMessage } from "./gmail";
import { buildMailjetSendMessage, parseMailjetSendResponse, refusedHeaderName } from "./mailjetEmailMapping";
import { mailboxes } from "./schema";
import { EmailSendError } from "./sendErrors";
import { mailboxHoursFromWeekly } from "./workingHours";

/**
 * Email through the organization's Mailjet account: the calls behind a
 * mailbox whose `provider` is "mailjet". Mailjet only sends, from the one
 * verified From address of the integration; replies come back through its
 * Parse API (app/api/webhooks/mailjet-inbound). The field translation is in
 * mailjetEmailMapping.ts.
 */

type MailjetCredentials = PlatformCredentials["mailjet"];

/** status is set only for an answer that means "not accepted" (4xx), as for Unipile: a 5xx or timeout stays uncertain. */
export class MailjetHttpError extends Error {
  status?: number;
  providerStatus: number;

  constructor(providerStatus: number, message: string) {
    super(message);
    this.name = "MailjetHttpError";
    this.providerStatus = providerStatus;
    if (providerStatus >= 400 && providerStatus < 500 && ![408, 429].includes(providerStatus)) this.status = providerStatus;
  }
}

async function mailjetJson(
  credentials: MailjetCredentials,
  path: string,
  init: { method: "GET" | "POST"; body?: unknown; timeoutMs?: number },
): Promise<unknown> {
  const response = await fetch(`https://api.mailjet.com${path}`, {
    method: init.method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${credentials.apiKey}:${credentials.secretKey}`).toString("base64")}`,
      accept: "application/json",
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
  });
  const text = await response.text().catch(() => "");
  if (!response.ok) {
    throw new MailjetHttpError(response.status, `Mailjet answered ${response.status} to ${init.method} ${path}${text ? `: ${text.slice(0, 1200)}` : ""}`);
  }
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** True when `from` is this organization's Mailjet mailbox. */
export async function isMailjetSender(from: string): Promise<boolean> {
  const [mailbox] = await db
    .select({ provider: mailboxes.provider })
    .from(mailboxes)
    .where(and(inOrg(mailboxes), eq(mailboxes.emailAddress, from.trim().toLowerCase())))
    .limit(1);
  return mailbox?.provider === "mailjet";
}

export async function sendEmailViaMailjet(params: SendEmailParams): Promise<SendEmailResult> {
  let credentials: MailjetCredentials;
  try {
    credentials = await requirePlatformCredentials("mailjet");
  } catch (err) {
    throw new EmailSendError("auth", err);
  }
  // Mailjet sets the RFC Message-ID itself and refuses some headers; both are
  // fine for a first send. A header it names (send-0011) is dropped and the
  // send retried: a 4xx refusal proves nothing went out.
  const dropped: string[] = [];
  for (let attempt = 0; ; attempt++) {
    let message;
    try {
      message = buildMailjetSendMessage(
        params,
        { email: credentials.fromEmail, name: credentials.fromName || null, replyTo: credentials.replyToEmail || null },
        dropped,
      );
    } catch (err) {
      throw new EmailSendError("prepare", err);
    }
    try {
      const parsed = parseMailjetSendResponse(await mailjetJson(credentials, "/v3.1/send", { method: "POST", body: { Messages: [message] } }));
      // A 200 with an error inside is a refusal: nothing went out.
      if (parsed.error) throw new MailjetHttpError(400, parsed.error);
      return { id: parsed.id, messageId: null, threadId: null };
    } catch (err) {
      const refused = err instanceof MailjetHttpError ? refusedHeaderName(err.message) : null;
      if (refused && attempt < 3 && !dropped.some((name) => name.toLowerCase() === refused.toLowerCase())) {
        console.warn(`[outreach/mailjet] Mailjet refuses the ${refused} header; sending without it`);
        dropped.push(refused);
        continue;
      }
      throw new EmailSendError("send", err);
    }
  }
}

/** Looks the send up by the CustomID it carried. Throws when Mailjet cannot be asked; null means it is not there. */
export async function findSentViaMailjet(search: { sendId: string }): Promise<SentMessage | null> {
  const credentials = await requirePlatformCredentials("mailjet");
  const body = (await mailjetJson(credentials, `/v3/REST/message?CustomID=${encodeURIComponent(search.sendId)}&Limit=1`, {
    method: "GET",
    timeoutMs: 15_000,
  })) as { Data?: Array<{ ID?: number | string; ArrivedAt?: string }> } | null;
  const found = body?.Data?.[0];
  if (!found || found.ID === undefined) return null;
  const arrived = found.ArrivedAt ? new Date(found.ArrivedAt) : null;
  return {
    id: String(found.ID),
    threadId: null,
    messageId: null,
    sentAt: arrived && !Number.isNaN(arrived.getTime()) ? arrived : null,
  };
}

export type MailjetMailboxResult = { emailAddress: string; created: boolean };

/**
 * Makes the integration's From address a mailbox (provider "mailjet") with the
 * organization's sending rules, or refreshes it. One Mailjet integration is
 * one mailbox; changing the From address on the integration adds another.
 */
export async function ensureMailjetMailbox(): Promise<MailjetMailboxResult> {
  const credentials = await requirePlatformCredentials("mailjet");
  const emailAddress = credentials.fromEmail;
  const [known] = await db.select().from(mailboxes).where(and(inOrg(mailboxes), eq(mailboxes.emailAddress, emailAddress))).limit(1);
  if (known) {
    if (known.provider !== "mailjet") throw new Error(`${emailAddress} is already connected as a ${known.provider === "google" ? "Google" : "Unipile"} mailbox`);
    await db
      .update(mailboxes)
      .set({ status: "connected", lastError: null, lastTestedAt: new Date(), displayName: credentials.fromName || known.displayName, updatedAt: new Date() })
      .where(and(inOrg(mailboxes), eq(mailboxes.id, known.id)));
    return { emailAddress, created: false };
  }
  const [elsewhere] = await db.select({ id: mailboxes.id }).from(mailboxes).where(eq(mailboxes.emailAddress, emailAddress)).limit(1);
  if (elsewhere) throw new Error(`${emailAddress} is already connected to another organization`);
  const rules = await channelRules("email");
  await db.insert(mailboxes).values({
    organizationId: currentOrganizationId(),
    emailAddress,
    displayName: credentials.fromName || null,
    provider: "mailjet",
    status: "connected",
    lastTestedAt: new Date(),
    dailySendLimit: rules.dailySendLimit,
    workingHours: mailboxHoursFromWeekly(rules.sendingHours),
  });
  return { emailAddress, created: true };
}
