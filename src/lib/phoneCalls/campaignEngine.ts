import "server-only";

import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { channelRules } from "@/lib/channels/rules.server";
import { CallApiError } from "@/lib/calls/sessions";
import { isMigrationControlPaused } from "@/lib/migration/controls";
import { currentOrganizationId, inOrg, runInOrganization } from "@/lib/tenancy/scope";
import { outcomeAfterCall, withinCallingHours } from "./campaignRules";
import { getPhoneCall, placePhoneCall } from "./phoneCalls.server";
import { isPhoneCallOpen } from "./rules";
import { phoneCallCampaignLeads, phoneCallCampaigns, phoneCalls, type PhoneCampaignLeadRow, type PhoneCampaignRow } from "./schema";

/**
 * The dialer of AI phone call campaigns, an in-process tick (production only,
 * `PAUSE_PHONE_CAMPAIGNS`; campaignScheduler.ts). Per organization with an
 * active campaign it (1) settles numbers whose call has ended, through
 * `outcomeAfterCall`, and (2) places at most ONE call: none while another
 * phone call is open, only inside the campaign's calling hours, and only after
 * its gap since the last campaign call. A number is claimed (status `calling`,
 * attempts + 1) in a transaction before the call is placed, so a number is
 * never dialed twice for one attempt; a crash between claim and call is
 * settled as a failed attempt after a couple of minutes, never re-dialed blind.
 */

/** A call open longer than this is given up on (the conversation never closed on ElevenLabs' side). */
const STUCK_CALL_MS = 30 * 60_000;
/** A claimed number with no call row after this was lost between claim and dial. */
const LOST_CLAIM_MS = 2 * 60_000;

export type PhoneCampaignTickResult = { organizations: number; placed: number; settled: number; failed: number };

export async function runPhoneCampaignTick(): Promise<PhoneCampaignTickResult> {
  const result: PhoneCampaignTickResult = { organizations: 0, placed: 0, settled: 0, failed: 0 };
  if (isMigrationControlPaused("phoneCampaigns")) return result;
  // Which organizations have a campaign to work: the one place this reads across organizations.
  const organizations = await db.selectDistinct({ organizationId: phoneCallCampaigns.organizationId }).from(phoneCallCampaigns).where(eq(phoneCallCampaigns.status, "active"));
  for (const { organizationId } of organizations) {
    result.organizations += 1;
    try {
      const done = await runInOrganization(organizationId, tickOrganization);
      result.placed += done.placed;
      result.settled += done.settled;
      result.failed += done.failed;
    } catch (error) {
      console.error(`[phoneCalls/campaignEngine] organization ${organizationId}:`, error instanceof Error ? error.message : error);
    }
  }
  return result;
}

async function tickOrganization(): Promise<Omit<PhoneCampaignTickResult, "organizations">> {
  const settled = await settleCalls();
  const placed = await placeNextCall();
  await completeFinishedCampaigns();
  return { placed: placed.placed ? 1 : 0, settled: settled.settled, failed: settled.failed + placed.failed };
}

async function retryOrEnd(lead: PhoneCampaignLeadRow, campaign: PhoneCampaignRow, call: { status: "done" | "failed"; durationSecs: number | null; summary: string | null }) {
  const outcome = outcomeAfterCall({
    callStatus: call.status,
    durationSecs: call.durationSecs,
    attempts: lead.attempts,
    maxAttempts: campaign.maxAttempts,
    retryAfterMinutes: campaign.retryAfterMinutes,
    now: new Date(),
  });
  await db
    .update(phoneCallCampaignLeads)
    .set({ status: outcome.status, nextAttemptAt: outcome.nextAttemptAt, summary: call.summary ?? lead.summary, updatedAt: new Date() })
    .where(and(inOrg(phoneCallCampaignLeads), eq(phoneCallCampaignLeads.id, lead.id), eq(phoneCallCampaignLeads.status, "calling")));
  return outcome.status;
}

/** Numbers being called whose call has ended (or never started) go to their outcome. */
async function settleCalls(): Promise<{ settled: number; failed: number }> {
  const calling = await db
    .select({ lead: phoneCallCampaignLeads, campaign: phoneCallCampaigns })
    .from(phoneCallCampaignLeads)
    .innerJoin(phoneCallCampaigns, eq(phoneCallCampaigns.id, phoneCallCampaignLeads.campaignId))
    .where(and(inOrg(phoneCallCampaignLeads), eq(phoneCallCampaignLeads.status, "calling")));
  let settled = 0;
  let failed = 0;
  for (const { lead, campaign } of calling) {
    const age = Date.now() - lead.updatedAt.getTime();
    if (!lead.lastCallId) {
      if (age > LOST_CLAIM_MS) {
        await retryOrEnd(lead, campaign, { status: "failed", durationSecs: null, summary: null });
        failed += 1;
      }
      continue;
    }
    const call = await getPhoneCall(lead.lastCallId).catch(() => null);
    if (!call) continue;
    if (isPhoneCallOpen(call.status)) {
      if (age > STUCK_CALL_MS) {
        await retryOrEnd(lead, campaign, { status: "failed", durationSecs: call.durationSecs, summary: call.summary });
        failed += 1;
      }
      continue;
    }
    await retryOrEnd(lead, campaign, { status: call.status === "failed" ? "failed" : "done", durationSecs: call.durationSecs, summary: call.summary });
    settled += 1;
  }
  return { settled, failed };
}

/** The next number due in a campaign, claimed for this dial (SKIP LOCKED, so two ticks never take the same one). */
async function claimNextLead(campaignId: string): Promise<PhoneCampaignLeadRow | null> {
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select()
      .from(phoneCallCampaignLeads)
      .where(and(
        inOrg(phoneCallCampaignLeads),
        eq(phoneCallCampaignLeads.campaignId, campaignId),
        eq(phoneCallCampaignLeads.status, "pending"),
        or(isNull(phoneCallCampaignLeads.nextAttemptAt), lte(phoneCallCampaignLeads.nextAttemptAt, new Date())),
      ))
      .orderBy(sql`${phoneCallCampaignLeads.nextAttemptAt} asc nulls first`, asc(phoneCallCampaignLeads.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [claimed] = await tx
      .update(phoneCallCampaignLeads)
      .set({ status: "calling", attempts: next.attempts + 1, updatedAt: new Date() })
      .where(eq(phoneCallCampaignLeads.id, next.id))
      .returning();
    return claimed ?? null;
  });
}

async function placeNextCall(): Promise<{ placed: boolean; failed: number }> {
  const now = new Date();
  // One phone call at a time per organization, whoever placed it.
  const [open] = await db
    .select({ id: phoneCalls.id })
    .from(phoneCalls)
    .where(and(inOrg(phoneCalls), inArray(phoneCalls.status, ["queued", "in_progress", "processing"]), gt(phoneCalls.createdAt, new Date(now.getTime() - STUCK_CALL_MS))))
    .limit(1);
  if (open) return { placed: false, failed: 0 };

  const campaigns = await db.select().from(phoneCallCampaigns).where(and(inOrg(phoneCallCampaigns), eq(phoneCallCampaigns.status, "active"))).orderBy(asc(phoneCallCampaigns.createdAt));
  if (!campaigns.length) return { placed: false, failed: 0 };
  const { timeZone } = await channelRules("general");
  for (const campaign of campaigns) {
    if (!withinCallingHours({ now, timeZone, hoursStart: campaign.hoursStart, hoursEnd: campaign.hoursEnd, weekdays: campaign.weekdays })) continue;
    const [last] = await db
      .select({ updatedAt: phoneCalls.updatedAt })
      .from(phoneCalls)
      .where(and(inOrg(phoneCalls), eq(phoneCalls.campaignId, campaign.id), isNotNull(phoneCalls.campaignLeadId)))
      .orderBy(desc(phoneCalls.createdAt))
      .limit(1);
    if (last && now.getTime() - last.updatedAt.getTime() < campaign.gapMinutes * 60_000) continue;
    const lead = await claimNextLead(campaign.id);
    if (!lead) continue;
    try {
      const call = await placePhoneCall({ to: lead.phone, contactName: lead.name, createdBy: null, campaign: { id: campaign.id, leadId: lead.id, voiceId: campaign.voiceId } });
      await db.update(phoneCallCampaignLeads).set({ lastCallId: call.id, updatedAt: new Date() }).where(and(inOrg(phoneCallCampaignLeads), eq(phoneCallCampaignLeads.id, lead.id)));
      return { placed: true, failed: 0 };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[phoneCalls/campaignEngine] campaign ${campaign.id}: could not call ${lead.phone}: ${message}`);
      await retryOrEnd(lead, campaign, { status: "failed", durationSecs: null, summary: null });
      // A setup problem (no number chosen, ElevenLabs not connected) would fail every number: stop the campaign instead.
      if (error instanceof CallApiError && (error.status === 409 || error.status === 401 || error.status === 403)) {
        await db.update(phoneCallCampaigns).set({ status: "paused", updatedAt: new Date() }).where(and(inOrg(phoneCallCampaigns), eq(phoneCallCampaigns.id, campaign.id)));
      }
      return { placed: false, failed: 1 };
    }
  }
  return { placed: false, failed: 0 };
}

/** An active campaign with nothing left to call is finished. */
async function completeFinishedCampaigns(): Promise<void> {
  await db.execute(sql`
    UPDATE phone_call_campaigns c SET status = 'completed', updated_at = now()
    WHERE c.organization_id = ${currentOrganizationId()} AND c.status = 'active'
      AND NOT EXISTS (SELECT 1 FROM phone_call_campaign_leads l WHERE l.campaign_id = c.id AND l.status IN ('pending', 'calling'))
      AND EXISTS (SELECT 1 FROM phone_call_campaign_leads l WHERE l.campaign_id = c.id)
  `);
}
