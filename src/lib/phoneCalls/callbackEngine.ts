import "server-only";

import { and, asc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { channelRules } from "@/lib/channels/rules.server";
import { isMigrationControlPaused } from "@/lib/migration/controls";
import { runInOrganization, inOrg } from "@/lib/tenancy/scope";
import { withinCallingHours } from "./campaignRules";
import { outcomeAfterCallback } from "./callbackRules";
import { callbackSettingsOf } from "./callbacks.server";
import { openCallThemYourselfTask } from "./crmFollowUp.server";
import { getPhoneCall, getPhoneCallSettings, placePhoneCall } from "./phoneCalls.server";
import { isPhoneCallOpen } from "./rules";
import { phoneCallCallbacks, phoneCalls, type PhoneCallbackRow } from "./schema";

/**
 * The dialer of approved follow-ups, run by the same in-process tick as the
 * campaign dialer (campaignScheduler.ts, production only,
 * `PAUSE_PHONE_CAMPAIGNS`). Per organization with an approved follow-up it
 * (1) settles call-backs whose call ended, through `outcomeAfterCallback`, and
 * (2) places at most one: none while another phone call is open, only inside
 * the Phone calls settings' call-back hours. A call-back is claimed (status
 * `calling`, attempts + 1) before it is dialed, so it is never dialed twice
 * for one attempt; one lost between claim and dial counts as a failed attempt.
 */

const STUCK_CALL_MS = 30 * 60_000;
const LOST_CLAIM_MS = 2 * 60_000;

export type PhoneCallbackTickResult = { organizations: number; placed: number; settled: number };

export async function runPhoneCallbackTick(): Promise<PhoneCallbackTickResult> {
  const result: PhoneCallbackTickResult = { organizations: 0, placed: 0, settled: 0 };
  if (isMigrationControlPaused("phoneCampaigns")) return result;
  // Which organizations have a follow-up to work: the one place this reads across organizations.
  const withFollowUps = await db.selectDistinct({ organizationId: phoneCallCallbacks.organizationId }).from(phoneCallCallbacks).where(inArray(phoneCallCallbacks.status, ["approved", "calling"]));
  // …and with a call that is still open: its hand-off may fail while nobody has the page open.
  const withOpenCalls = await db
    .selectDistinct({ organizationId: phoneCalls.organizationId })
    .from(phoneCalls)
    .where(and(inArray(phoneCalls.status, ["queued", "in_progress", "processing"]), gt(phoneCalls.createdAt, new Date(Date.now() - STUCK_CALL_MS))));
  const organizations = [...new Map([...withFollowUps, ...withOpenCalls].map((row) => [row.organizationId, row])).values()];
  for (const { organizationId } of organizations) {
    result.organizations += 1;
    try {
      const done = await runInOrganization(organizationId, tickOrganization);
      result.placed += done.placed;
      result.settled += done.settled;
    } catch (error) {
      console.error(`[phoneCalls/callbackEngine] organization ${organizationId}:`, error instanceof Error ? error.message : error);
    }
  }
  return result;
}

/** Reads the organization's open calls from ElevenLabs, so a hand-off that failed is noticed (and queued for approval) promptly. */
async function readOpenCalls(): Promise<void> {
  const open = await db
    .select({ id: phoneCalls.id })
    .from(phoneCalls)
    .where(and(inOrg(phoneCalls), inArray(phoneCalls.status, ["queued", "in_progress", "processing"]), gt(phoneCalls.createdAt, new Date(Date.now() - STUCK_CALL_MS))))
    .limit(5);
  for (const { id } of open) await getPhoneCall(id).catch(() => null);
}

async function tickOrganization(): Promise<{ placed: number; settled: number }> {
  await readOpenCalls();
  const settled = await settleCallbacks();
  const placed = await placeNextCallback();
  return { placed: placed ? 1 : 0, settled };
}

async function finish(callback: PhoneCallbackRow, transferStatus: "transferred" | "failed" | null, summary: string | null) {
  const settings = callbackSettingsOf(await getPhoneCallSettings());
  const { timeZone } = await channelRules("general");
  const outcome = outcomeAfterCallback({ transferStatus, attempts: callback.attempts, maxAttempts: settings.maxAttempts, now: new Date(), delayMinutes: settings.delayMinutes, timeZone, hoursStart: settings.hoursStart, hoursEnd: settings.hoursEnd, weekdays: settings.weekdays });
  await db
    .update(phoneCallCallbacks)
    .set({ status: outcome.status, dueAt: outcome.dueAt, summary: summary ?? callback.summary, updatedAt: new Date() })
    .where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.id, callback.id), eq(phoneCallCallbacks.status, "calling")));
  // Out of tries: a person has to call them, and it is on their desk in Action required again.
  if (outcome.status === "gave_up") await openCallThemYourselfTask(callback);
}

async function settleCallbacks(): Promise<number> {
  const calling = await db.select().from(phoneCallCallbacks).where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.status, "calling")));
  let settled = 0;
  for (const callback of calling) {
    const age = Date.now() - callback.updatedAt.getTime();
    if (!callback.lastCallId) {
      if (age > LOST_CLAIM_MS) {
        await finish(callback, null, null);
        settled += 1;
      }
      continue;
    }
    const call = await getPhoneCall(callback.lastCallId).catch(() => null);
    if (!call) continue;
    if (isPhoneCallOpen(call.status)) {
      if (age > STUCK_CALL_MS) {
        await finish(callback, call.transferStatus, call.summary);
        settled += 1;
      }
      continue;
    }
    await finish(callback, call.transferStatus, call.summary);
    settled += 1;
  }
  return settled;
}

async function placeNextCallback(): Promise<boolean> {
  const now = new Date();
  // One phone call at a time per organization, whoever placed it.
  const [open] = await db
    .select({ id: phoneCalls.id })
    .from(phoneCalls)
    .where(and(inOrg(phoneCalls), inArray(phoneCalls.status, ["queued", "in_progress", "processing"]), gt(phoneCalls.createdAt, new Date(now.getTime() - STUCK_CALL_MS))))
    .limit(1);
  if (open) return false;
  const settings = callbackSettingsOf(await getPhoneCallSettings());
  const { timeZone } = await channelRules("general");
  if (!withinCallingHours({ now, timeZone, hoursStart: settings.hoursStart, hoursEnd: settings.hoursEnd, weekdays: settings.weekdays })) return false;

  const claimed = await db.transaction(async (tx) => {
    const [next] = await tx
      .select()
      .from(phoneCallCallbacks)
      .where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.status, "approved"), or(isNull(phoneCallCallbacks.dueAt), lte(phoneCallCallbacks.dueAt, now))))
      .orderBy(asc(phoneCallCallbacks.dueAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [row] = await tx.update(phoneCallCallbacks).set({ status: "calling", attempts: next.attempts + 1, updatedAt: new Date() }).where(eq(phoneCallCallbacks.id, next.id)).returning();
    return row ?? null;
  });
  if (!claimed) return false;
  try {
    const call = await placePhoneCall({ to: claimed.phone, contactName: claimed.name, createdBy: null, callback: { id: claimed.id, summary: claimed.summary } });
    await db.update(phoneCallCallbacks).set({ lastCallId: call.id, updatedAt: new Date() }).where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.id, claimed.id)));
    return true;
  } catch (error) {
    console.warn(`[phoneCalls/callbackEngine] could not call ${claimed.phone}: ${error instanceof Error ? error.message : error}`);
    await finish(claimed, null, null);
    return false;
  }
}
