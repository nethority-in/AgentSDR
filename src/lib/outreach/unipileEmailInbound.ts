import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { createStepLogger } from "@/lib/debugLog";
import { inboundEvents } from "@/lib/inbox/schema";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import { failedAttemptsInDb } from "./gmailSync";
import { ingestGmailReply } from "./replyBridge";
import { mailboxes } from "./schema";
import { fetchUnipileEmail } from "./unipileEmail";
import { inboundFromUnipileEmail, isInboxArrival, type UnipileEmail } from "./unipileEmailMapping";

/**
 * One delivery of Unipile's `email` webhook, for the organization the route
 * resolved: finds the mailbox by its Unipile account, turns the email into
 * the message the Gmail path already ingests, and feeds it through the same
 * reply bridge (classification, CRM, stopping the sequence). Runs inside the
 * organization's scope.
 *
 * Returns "skipped" for anything that is not a reply to look at, and throws
 * when ingest fails so the route answers 500 and Unipile retries (five
 * times); a message that keeps failing is logged in the inbound log with its
 * error, as for Gmail.
 */
export async function handleUnipileEmailWebhook(payload: UnipileEmail & { account_id?: unknown }): Promise<"ingested" | "skipped"> {
  if (!isInboxArrival(payload)) return "skipped";
  const accountId = typeof payload.account_id === "string" ? payload.account_id : "";
  if (!accountId) return "skipped";

  const [mailbox] = await db
    .select()
    .from(mailboxes)
    .where(and(inOrg(mailboxes), eq(mailboxes.unipileAccountId, accountId)))
    .limit(1);
  if (!mailbox || mailbox.provider !== "unipile" || mailbox.status !== "connected") return "skipped";

  let email: UnipileEmail = payload;
  // The webhook body does not always carry the thread id; the email itself does.
  if (!payload.thread_id && typeof payload.email_id === "string") {
    try {
      const full = await fetchUnipileEmail(accountId, payload.email_id);
      if (full?.thread_id) email = { ...payload, thread_id: full.thread_id };
    } catch (err) {
      console.warn("[outreach/unipile-email] could not read the thread id; continuing without it:", err);
    }
  }
  const message = inboundFromUnipileEmail(email);
  if (!message) return "skipped";

  const log = createStepLogger();
  log.info(`Unipile inbound message ${message.gmailMessageId} — processing`);
  try {
    const result = await ingestGmailReply(mailbox.emailAddress, message, log);
    log.finish(result.skipped ? "skipped" : "ok");
    await db.insert(inboundEvents).values({
      organizationId: currentOrganizationId(),
      source: "gmail",
      eventType: "inbound_message",
      title: message.fromName || message.fromEmail || null,
      status: log.status,
      steps: log.steps,
      payload: message as unknown as object,
      processed: true,
    });
    return result.skipped ? "skipped" : "ingested";
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    log.error(text);
    log.finish("error");
    await db.insert(inboundEvents).values({
      organizationId: currentOrganizationId(),
      source: "gmail",
      eventType: "inbound_message",
      title: message.fromName || message.fromEmail || null,
      status: log.status,
      steps: log.steps,
      payload: message as unknown as object,
      processed: false,
      error: text,
    });
    // Give up on a message that has failed three times, so Unipile stops retrying it.
    if ((await failedAttemptsInDb(message.gmailMessageId)) >= 3) {
      console.error(`[outreach/unipile-email] gave up on ${message.gmailMessageId}: ${text}`);
      return "skipped";
    }
    throw err;
  }
}
