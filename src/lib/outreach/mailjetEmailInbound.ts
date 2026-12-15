import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { createStepLogger } from "@/lib/debugLog";
import { inboundEvents } from "@/lib/inbox/schema";
import { requirePlatformCredentials } from "@/lib/platform/credentials";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import { failedAttemptsInDb } from "./gmailSync";
import { inboundFromMailjetParse } from "./mailjetEmailMapping";
import { ingestGmailReply } from "./replyBridge";
import { mailboxes } from "./schema";

/**
 * One delivery of Mailjet's Parse API, for the organization the route
 * resolved: finds the Mailjet mailbox, turns the mail into the message the
 * Gmail path already ingests and feeds it through the same reply bridge.
 * Throws when ingest fails so the route answers 500 and Mailjet retries; a
 * message failing three times is logged and dropped.
 */
export async function handleMailjetInboundWebhook(payload: Record<string, unknown>): Promise<"ingested" | "skipped"> {
  const message = inboundFromMailjetParse(payload);
  if (!message) return "skipped";
  const { fromEmail: ownAddress } = await requirePlatformCredentials("mailjet");
  // The current From address first; after it was changed, the organization's other Mailjet mailbox, so a reply to an
  // older email (Reply-To stays the same) is still read.
  const mailjetMailboxes = await db
    .select()
    .from(mailboxes)
    .where(and(inOrg(mailboxes), eq(mailboxes.provider, "mailjet"), eq(mailboxes.status, "connected")))
    .orderBy(desc(mailboxes.updatedAt));
  const mailbox = mailjetMailboxes.find((candidate) => candidate.emailAddress === ownAddress) ?? mailjetMailboxes[0];
  if (!mailbox) return "skipped";
  // Mail from the mailbox itself (a bounce loop or a copy of our own send) is not a reply.
  if (message.fromEmail === mailbox.emailAddress) return "skipped";

  const log = createStepLogger();
  log.info(`Mailjet inbound message ${message.gmailMessageId} — processing`);
  const record = (extra: { processed: boolean; error?: string }) =>
    db.insert(inboundEvents).values({
      organizationId: currentOrganizationId(),
      source: "gmail",
      eventType: "inbound_message",
      title: message.fromName || message.fromEmail || null,
      status: log.status,
      steps: log.steps,
      payload: message as unknown as object,
      ...extra,
    });
  try {
    const result = await ingestGmailReply(mailbox.emailAddress, message, log);
    log.finish(result.skipped ? "skipped" : "ok");
    await record({ processed: true });
    return result.skipped ? "skipped" : "ingested";
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    log.error(text);
    log.finish("error");
    await record({ processed: false, error: text });
    if ((await failedAttemptsInDb(message.gmailMessageId)) >= 3) {
      console.error(`[outreach/mailjet-inbound] gave up on ${message.gmailMessageId}: ${text}`);
      return "skipped";
    }
    throw err;
  }
}
