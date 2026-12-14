import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { channelRules } from "@/lib/channels/rules.server";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import { mailboxes } from "./schema";
import { listUnipileEmailAccounts } from "./unipileEmail";
import { emailFromUnipileAccount, isEmailAccountType, unipileAccountUsable } from "./unipileEmailMapping";
import { mailboxHoursFromWeekly } from "./workingHours";

export type UnipileMailboxSync = { added: string[]; updated: string[]; skipped: string[] };

/**
 * Reads the organization's Unipile workspace and makes every email account
 * in it a mailbox (provider "unipile"): new ones are added with the
 * organization's sending rules, known ones get their status refreshed. Run
 * after someone links an account (the hosted sign-in returns here), from
 * Unipile's account webhook, and from "Sync from Unipile".
 *
 * An address that is already a Google mailbox here, or any mailbox of another
 * organization, is skipped and named in `skipped` with the reason, because an
 * address belongs to one mailbox.
 */
export async function syncUnipileMailboxes(): Promise<UnipileMailboxSync> {
  const result: UnipileMailboxSync = { added: [], updated: [], skipped: [] };
  const accounts = (await listUnipileEmailAccounts()).filter((account) => isEmailAccountType(account.type));
  const rules = await channelRules("email");

  for (const account of accounts) {
    const accountId = typeof account.id === "string" ? account.id : "";
    if (!accountId) continue;
    const emailAddress = emailFromUnipileAccount(account);
    if (!emailAddress) {
      result.skipped.push(`${accountId}: Unipile did not report this account's email address`);
      continue;
    }
    const status = unipileAccountUsable(account) ? "connected" : "failed";
    const lastError = status === "failed" ? "The account is disconnected in Unipile; reconnect it there" : null;

    const [known] = await db
      .select()
      .from(mailboxes)
      .where(and(inOrg(mailboxes), eq(mailboxes.emailAddress, emailAddress)))
      .limit(1);
    if (known) {
      if (known.provider !== "unipile") {
        result.skipped.push(`${emailAddress}: already connected as a Google mailbox`);
        continue;
      }
      await db
        .update(mailboxes)
        .set({ unipileAccountId: accountId, status, lastError, lastTestedAt: new Date(), updatedAt: new Date() })
        .where(and(inOrg(mailboxes), eq(mailboxes.id, known.id)));
      result.updated.push(emailAddress);
      continue;
    }

    const [elsewhere] = await db.select({ id: mailboxes.id }).from(mailboxes).where(eq(mailboxes.emailAddress, emailAddress)).limit(1);
    if (elsewhere) {
      result.skipped.push(`${emailAddress}: already connected to another organization`);
      continue;
    }
    await db.insert(mailboxes).values({
      organizationId: currentOrganizationId(),
      emailAddress,
      provider: "unipile",
      unipileAccountId: accountId,
      status,
      lastError,
      lastTestedAt: new Date(),
      dailySendLimit: rules.dailySendLimit,
      workingHours: mailboxHoursFromWeekly(rules.sendingHours),
    });
    result.added.push(emailAddress);
  }
  return result;
}
