import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { channelRules } from "@/lib/channels/rules.server";
import { CallApiError } from "@/lib/calls/sessions";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import { completeCallbackTask, linkCallbackToCrm } from "./crmFollowUp.server";
import { callbackDueAt, callbackSettingsError, type CallbackSettings } from "./callbackRules";
import { phoneCallCallbacks, phoneCallSettings, type PhoneCallRow, type PhoneCallbackRow, type PhoneCallSettingsRow } from "./schema";

/**
 * The follow-up when the sales team could not take a call: a person who said
 * yes to being connected is queued here (pending). A person approves it with
 * a time, and the AI calls back and tries the hand-off again
 * (callbackEngine.ts). The rules are callbackRules.ts; the delay, tries,
 * hours and days are the organization's Phone calls settings.
 */

export const callbackSettingsOf = (settings: PhoneCallSettingsRow | null): CallbackSettings => ({
  delayMinutes: settings?.callbackDelayMinutes ?? 15,
  maxAttempts: settings?.callbackMaxAttempts ?? 2,
  hoursStart: settings?.callbackHoursStart ?? "10:00",
  hoursEnd: settings?.callbackHoursEnd ?? "18:00",
  weekdays: settings?.callbackWeekdays ?? [1, 2, 3, 4, 5],
});

async function loadSettings(): Promise<CallbackSettings> {
  const [row] = await db.select().from(phoneCallSettings).where(inOrg(phoneCallSettings)).limit(1);
  return callbackSettingsOf(row ?? null);
}

export { callbackSettingsError };

/** A call whose hand-off failed is queued for a person to approve. One per call; a call-back's own failure is the engine's business, not a new item. */
export async function queueCallbackForCall(call: PhoneCallRow): Promise<void> {
  if (call.callbackId || call.transferStatus !== "failed") return;
  const [created] = await db
    .insert(phoneCallCallbacks)
    .values({
      organizationId: currentOrganizationId(),
      phone: call.toNumber,
      name: call.contactName,
      sourceCallId: call.id,
      summary: call.summary,
    })
    .onConflictDoNothing()
    .returning();
  // New: the person and the Action required task in the CRM (best effort).
  if (created) await linkCallbackToCrm(created);
}

export async function listCallbacks(): Promise<PhoneCallbackRow[]> {
  return db.select().from(phoneCallCallbacks).where(inOrg(phoneCallCallbacks)).orderBy(desc(phoneCallCallbacks.createdAt)).limit(200);
}

async function requireCallback(id: string): Promise<PhoneCallbackRow> {
  const [row] = await db.select().from(phoneCallCallbacks).where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.id, id))).limit(1);
  if (!row) throw new CallApiError(404, "Follow-up not found");
  return row;
}

/** Approve: the AI calls back at `at` (else after the wait), moved into the calling hours. A "Needs a person" item may be approved again with fresh tries. */
export async function approveCallback(id: string, at: Date | null): Promise<PhoneCallbackRow> {
  const row = await requireCallback(id);
  if (row.status !== "pending" && row.status !== "gave_up") throw new CallApiError(409, "This follow-up is already " + row.status.replace("_", " "));
  const settings = await loadSettings();
  const { timeZone } = await channelRules("general");
  const dueAt = callbackDueAt({ now: new Date(), chosen: at, delayMinutes: settings.delayMinutes, timeZone, hoursStart: settings.hoursStart, hoursEnd: settings.hoursEnd, weekdays: settings.weekdays });
  if (!dueAt) throw new CallApiError(409, "No call-back day is set in Settings → Phone calls");
  const [updated] = await db
    .update(phoneCallCallbacks)
    .set({ status: "approved", dueAt, attempts: 0, updatedAt: new Date() })
    .where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.id, id), inArray(phoneCallCallbacks.status, ["pending", "gave_up"])))
    .returning();
  if (!updated) throw new CallApiError(409, "This follow-up changed. Reload and try again");
  await completeCallbackTask(row, `Approved: the AI calls back at ${dueAt.toISOString()}`);
  return updated;
}

export async function declineCallback(id: string): Promise<PhoneCallbackRow> {
  const row = await requireCallback(id);
  if (row.status === "calling") throw new CallApiError(409, "The AI is calling them back right now");
  const [updated] = await db
    .update(phoneCallCallbacks)
    .set({ status: "declined", dueAt: null, updatedAt: new Date() })
    .where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.id, id)))
    .returning();
  await completeCallbackTask(row, "Declined: no call-back");
  return updated;
}
