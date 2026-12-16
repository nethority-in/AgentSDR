import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { findOrCreateContactPerson } from "@/lib/calls/campaigns";
import { lockOrCreateRecord } from "@/lib/calls/leadStage";
import { createRecordTask, updateRecordTask } from "@/lib/crm/tasks";
import { withCrmTransaction } from "@/lib/crm/repository";
import { inOrg } from "@/lib/tenancy/scope";
import { phoneCallCallbacks, type PhoneCallbackRow } from "./schema";

/**
 * The CRM side of a follow-up (callbacks.server.ts): the person who wanted to
 * speak to the sales team gets a Person and a CRM record (found by their
 * number, or created), and an open task on that record, which is what puts it
 * in Action required. Approving or declining the follow-up completes the task;
 * a call-back that fails every time opens a new one ("call them yourself").
 * Everything here is best effort and never breaks a call or a click: the
 * follow-up itself (Phone calls → Follow-ups) works without the CRM.
 */

const ACTOR = { actorType: "integration" as const, actorRef: "AI phone call" };
export const FOLLOW_UPS_PATH = "/phone-calls?tab=followups";

async function openTask(callback: PhoneCallbackRow, recordId: string, title: string, notes: string): Promise<string> {
  const task = await createRecordTask(recordId, { title, notes, dueAt: new Date() }, ACTOR);
  await db.update(phoneCallCallbacks).set({ crmTaskId: task.id, updatedAt: new Date() }).where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.id, callback.id)));
  return task.id;
}

const who = (callback: PhoneCallbackRow) => callback.name?.trim() || callback.phone;
const aboutCall = (callback: PhoneCallbackRow) => (callback.summary ? ` What they said: ${callback.summary}` : "");

/** A new follow-up: find or create the person and their record, and open the "approve the call-back" task. */
export async function linkCallbackToCrm(callback: PhoneCallbackRow): Promise<void> {
  if (callback.crmTaskId) return;
  try {
    const { personId, recordId } = await withCrmTransaction(async (tx) => {
      const person = await findOrCreateContactPerson(
        tx,
        { fullName: callback.name, phone: callback.phone, companyName: null, companyDomain: null, title: null, email: null },
        "ai-phone-call",
      );
      const record = await lockOrCreateRecord(tx, person.id, ACTOR);
      return { personId: person.id, recordId: record.id };
    });
    await db.update(phoneCallCallbacks).set({ personId, crmRecordId: recordId, updatedAt: new Date() }).where(and(inOrg(phoneCallCallbacks), eq(phoneCallCallbacks.id, callback.id)));
    await openTask(
      { ...callback, personId, crmRecordId: recordId },
      recordId,
      `Wanted sales, team was busy: approve the call-back for ${who(callback)}`,
      `${who(callback)} (${callback.phone}) said yes to talking to the sales team on an AI phone call, but nobody could take it.${aboutCall(callback)} Approve the call-back in Phone calls → Follow-ups (${FOLLOW_UPS_PATH}): the AI then calls them again and connects them.`,
    );
  } catch (error) {
    console.warn("[phone-calls] could not add the follow-up to the CRM:", error instanceof Error ? error.message : error);
  }
}

/** The person acted (approved or declined): the task is done, with what happened as its note. */
export async function completeCallbackTask(callback: PhoneCallbackRow, note: string): Promise<void> {
  if (!callback.crmTaskId) return;
  try {
    await updateRecordTask(callback.crmTaskId, { status: "done", notes: note }, { actorType: "human", actorRef: "Phone calls follow-up" });
  } catch (error) {
    console.warn("[phone-calls] could not complete the follow-up's CRM task:", error instanceof Error ? error.message : error);
  }
}

/** The AI called back as many times as allowed and the team was still busy: a person must call them, as a new task. */
export async function openCallThemYourselfTask(callback: PhoneCallbackRow): Promise<void> {
  if (!callback.crmRecordId) return;
  try {
    await openTask(
      callback,
      callback.crmRecordId,
      `Sales still busy after ${callback.attempts} call-back${callback.attempts === 1 ? "" : "s"}: call ${who(callback)} yourself`,
      `The AI tried to connect ${who(callback)} (${callback.phone}) ${callback.attempts} time${callback.attempts === 1 ? "" : "s"} and the sales team was busy each time.${aboutCall(callback)} Call them, or approve another AI call-back in Phone calls → Follow-ups (${FOLLOW_UPS_PATH}).`,
    );
  } catch (error) {
    console.warn("[phone-calls] could not open the follow-up's CRM task:", error instanceof Error ? error.message : error);
  }
}
