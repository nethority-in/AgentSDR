import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/auth/schema";
import type { OrgContext } from "@/lib/auth/context";
import { channelRules } from "@/lib/channels/rules.server";
import { linkedInAccounts } from "@/lib/linkedin/schema";
import { isOrgMember } from "@/lib/auth/members";
import { inOrg } from "@/lib/tenancy/scope";

/**
 * Whose LinkedIn a campaign may send from. Each LinkedIn account belongs to
 * the team member who connected it ("LinkedInAccount"."connectedByUserId").
 * With the Sending rule "Members send only from their own LinkedIn" on, a
 * member chooses only their own accounts; owners and admins always choose any.
 * Runs in the organization's scope (the callers' routes and pages).
 */

type Who = Pick<OrgContext, "userId" | "roles">;

export const isOrgAdmin = (who: Pick<OrgContext, "roles">) => who.roles.includes("owner") || who.roles.includes("admin");

/** Whether this person is limited to the accounts they connected. */
export async function restrictedToOwnAccounts(who: Who): Promise<boolean> {
  if (isOrgAdmin(who)) return false;
  return (await channelRules("linkedin")).membersOwnAccountsOnly;
}

export const OWN_ACCOUNTS_ONLY_MESSAGE =
  "You can send only from the LinkedIn accounts you connected yourself. An owner or admin can change this in Settings → LinkedIn → Sending rules.";

/** Why `ids` may not be chosen as a campaign's senders, or null. Accounts already on the campaign (`keep`) stay allowed. */
export async function senderIdsError(who: Who, ids: string[], keep: string[] = []): Promise<string | null> {
  const added = [...new Set(ids)].filter((id) => !keep.includes(id));
  if (!added.length || !(await restrictedToOwnAccounts(who))) return null;
  const own = await db
    .select({ id: linkedInAccounts.id })
    .from(linkedInAccounts)
    .where(and(inOrg(linkedInAccounts), inArray(linkedInAccounts.id, added), eq(linkedInAccounts.connectedByUserId, who.userId)));
  return own.length === added.length ? null : OWN_ACCOUNTS_ONLY_MESSAGE;
}

export type SenderChoice = {
  id: string;
  username: string;
  name: string | null;
  profilePictureUrl: string | null;
  /** The member whose LinkedIn it is; null when nobody was recorded. */
  ownerName: string | null;
  /** Connected by the person looking at the list. */
  mine: boolean;
};

/** The connected accounts this person may choose as senders (their own only, when restricted), each with its owner. */
export async function loadSenderChoices(who: Who): Promise<SenderChoice[]> {
  const restricted = await restrictedToOwnAccounts(who);
  const rows = await db
    .select({
      id: linkedInAccounts.id,
      username: linkedInAccounts.username,
      name: linkedInAccounts.name,
      profilePictureUrl: linkedInAccounts.profilePictureUrl,
      connectedByUserId: linkedInAccounts.connectedByUserId,
      ownerName: users.name,
    })
    .from(linkedInAccounts)
    .leftJoin(users, eq(users.id, linkedInAccounts.connectedByUserId))
    .where(and(inOrg(linkedInAccounts), eq(linkedInAccounts.status, "CONNECTED"), restricted ? eq(linkedInAccounts.connectedByUserId, who.userId) : undefined))
    .orderBy(asc(linkedInAccounts.username));
  return rows.map(({ connectedByUserId, ...row }) => ({ ...row, mine: connectedByUserId === who.userId }));
}

/** What the hosted-auth link carries so the notify webhook knows who connected the account (Unipile hands `name` back). */
const CONNECTOR_PREFIX = "agentsdr:u:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const connectorLinkName = (userId: string) => `${CONNECTOR_PREFIX}${userId}`;
export const connectorFromLinkName = (name: unknown): string | null => {
  if (typeof name !== "string" || !name.startsWith(CONNECTOR_PREFIX)) return null;
  const id = name.slice(CONNECTOR_PREFIX.length);
  return UUID.test(id) ? id : null;
};

/** Records who connected a LinkedIn account, once: an account that already has an owner keeps it. Never throws. */
export async function recordAccountConnector(unipileAccountId: string, userId: string): Promise<void> {
  try {
    if (!(await isOrgMember(userId))) return;
    await db
      .update(linkedInAccounts)
      .set({ connectedByUserId: userId })
      .where(and(inOrg(linkedInAccounts), eq(linkedInAccounts.linkedinId, unipileAccountId), isNull(linkedInAccounts.connectedByUserId)));
  } catch (error) {
    console.warn("[linkedin] could not record who connected the account:", error instanceof Error ? error.message : error);
  }
}
