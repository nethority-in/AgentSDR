import "server-only";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { channelRules } from "@/lib/channels/rules.server";
import { normalizePhone } from "@/lib/calls/phone";
import { organizationPhoneCountry } from "@/lib/calls/phone.server";
import { CallApiError } from "@/lib/calls/sessions";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import { MAX_LEADS_PER_PASTE, parseLeadLines } from "./campaignRules";
import { getPhoneCallSettings, listElevenLabsVoices } from "./phoneCalls.server";
import {
  phoneCallCampaignLeads,
  phoneCallCampaigns,
  type PhoneCampaignLeadRow,
  type PhoneCampaignLeadStatus,
  type PhoneCampaignRow,
} from "./schema";

/**
 * AI phone call campaigns: the numbers, their calling hours and pacing, and
 * the Start / Pause switch. The dialing is campaignEngine.ts.
 */

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type CampaignInput = {
  name: string;
  leads: string;
  hoursStart?: string;
  hoursEnd?: string;
  weekdays?: number[];
  gapMinutes?: number;
  maxAttempts?: number;
  retryAfterMinutes?: number;
  voiceId?: string | null;
};

export type LeadImport = { added: number; duplicates: number; alreadyInCampaign: number; rejected: string[] };

async function importLeads(campaignId: string, text: string): Promise<LeadImport> {
  const country = await organizationPhoneCountry();
  const { leads, rejected, duplicates } = parseLeadLines(text, (raw) => normalizePhone(raw, country));
  if (leads.length > MAX_LEADS_PER_PASTE) throw new CallApiError(400, `Add at most ${MAX_LEADS_PER_PASTE} numbers at a time`);
  if (!leads.length) return { added: 0, duplicates, alreadyInCampaign: 0, rejected: rejected.slice(0, 20) };
  const inserted = await db
    .insert(phoneCallCampaignLeads)
    .values(leads.map((lead) => ({ organizationId: currentOrganizationId(), campaignId, phone: lead.phone, name: lead.name })))
    .onConflictDoNothing()
    .returning({ id: phoneCallCampaignLeads.id });
  return { added: inserted.length, duplicates, alreadyInCampaign: leads.length - inserted.length, rejected: rejected.slice(0, 20) };
}

export async function createPhoneCampaign(input: CampaignInput, createdBy: string | null): Promise<{ campaign: PhoneCampaignRow; imported: LeadImport }> {
  const name = input.name?.trim().slice(0, 120);
  if (!name) throw new CallApiError(400, "Name the campaign");
  const hoursStart = input.hoursStart ?? "10:00";
  const hoursEnd = input.hoursEnd ?? "18:00";
  if (!TIME.test(hoursStart) || !TIME.test(hoursEnd) || hoursStart >= hoursEnd) throw new CallApiError(400, "Calling hours must be like 10:00 to 18:00, with the end after the start");
  const weekdays = [...new Set((input.weekdays ?? [1, 2, 3, 4, 5]).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))].sort();
  if (!weekdays.length) throw new CallApiError(400, "Choose at least one calling day");
  const gapMinutes = input.gapMinutes ?? 5;
  const maxAttempts = input.maxAttempts ?? 2;
  const retryAfterMinutes = input.retryAfterMinutes ?? 180;
  if (!Number.isInteger(gapMinutes) || gapMinutes < 0 || gapMinutes > 120) throw new CallApiError(400, "The gap between calls must be 0 to 120 minutes");
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) throw new CallApiError(400, "Tries per number must be 1 to 5");
  if (!Number.isInteger(retryAfterMinutes) || retryAfterMinutes < 10 || retryAfterMinutes > 4320) throw new CallApiError(400, "Retry after must be 10 minutes to 3 days");
  const voiceId = input.voiceId?.trim().slice(0, 80) || null;
  if (voiceId && !(await listElevenLabsVoices()).some((voice) => voice.id === voiceId)) throw new CallApiError(400, "That voice is not in your ElevenLabs account");
  const [campaign] = await db
    .insert(phoneCallCampaigns)
    .values({ organizationId: currentOrganizationId(), name, hoursStart, hoursEnd, weekdays, gapMinutes, maxAttempts, retryAfterMinutes, voiceId, createdBy })
    .returning();
  const imported = await importLeads(campaign.id, input.leads ?? "");
  return { campaign, imported };
}

export async function addPhoneCampaignLeads(campaignId: string, text: string): Promise<LeadImport> {
  const campaign = await requireCampaign(campaignId);
  const imported = await importLeads(campaignId, text);
  // A finished campaign with new numbers is ready to run again (paused until someone starts it).
  if (imported.added && campaign.status === "completed") {
    await db.update(phoneCallCampaigns).set({ status: "paused", updatedAt: new Date() }).where(and(inOrg(phoneCallCampaigns), eq(phoneCallCampaigns.id, campaignId)));
  }
  return imported;
}

async function requireCampaign(id: string): Promise<PhoneCampaignRow> {
  const [row] = await db.select().from(phoneCallCampaigns).where(and(inOrg(phoneCallCampaigns), eq(phoneCallCampaigns.id, id))).limit(1);
  if (!row) throw new CallApiError(404, "Campaign not found");
  return row;
}

export type CampaignCounts = Record<PhoneCampaignLeadStatus, number>;
const EMPTY_COUNTS: CampaignCounts = { pending: 0, calling: 0, completed: 0, no_answer: 0, failed: 0 };

export type CampaignListItem = PhoneCampaignRow & { counts: CampaignCounts; total: number };

export async function listPhoneCampaigns(): Promise<CampaignListItem[]> {
  const campaigns = await db.select().from(phoneCallCampaigns).where(inOrg(phoneCallCampaigns)).orderBy(desc(phoneCallCampaigns.createdAt));
  if (!campaigns.length) return [];
  const rows = await db
    .select({ campaignId: phoneCallCampaignLeads.campaignId, status: phoneCallCampaignLeads.status, count: sql<number>`count(*)::int` })
    .from(phoneCallCampaignLeads)
    .where(and(inOrg(phoneCallCampaignLeads), inArray(phoneCallCampaignLeads.campaignId, campaigns.map((campaign) => campaign.id))))
    .groupBy(phoneCallCampaignLeads.campaignId, phoneCallCampaignLeads.status);
  return campaigns.map((campaign) => {
    const counts = { ...EMPTY_COUNTS };
    for (const row of rows) if (row.campaignId === campaign.id) counts[row.status] = row.count;
    return { ...campaign, counts, total: Object.values(counts).reduce((sum, value) => sum + value, 0) };
  });
}

export async function getPhoneCampaign(id: string): Promise<{ campaign: CampaignListItem; leads: PhoneCampaignLeadRow[] }> {
  const campaign = (await listPhoneCampaigns()).find((item) => item.id === id);
  if (!campaign) throw new CallApiError(404, "Campaign not found");
  const leads = await db
    .select()
    .from(phoneCallCampaignLeads)
    .where(and(inOrg(phoneCallCampaignLeads), eq(phoneCallCampaignLeads.campaignId, id)))
    .orderBy(asc(phoneCallCampaignLeads.createdAt))
    .limit(1000);
  return { campaign, leads };
}

/** Start, pause or resume. Starting needs the number to call from and at least one waiting number. */
export async function setPhoneCampaignStatus(id: string, action: "start" | "pause"): Promise<PhoneCampaignRow> {
  const campaign = await requireCampaign(id);
  if (action === "pause") {
    if (campaign.status !== "active") return campaign;
  } else {
    if (campaign.status === "completed") throw new CallApiError(409, "This campaign is finished. Add numbers to run it again");
    if (!(await getPhoneCallSettings())?.phoneNumberId) throw new CallApiError(409, "Choose the number to call from in Settings → Phone calling first");
    const [{ waiting } = { waiting: 0 }] = await db
      .select({ waiting: sql<number>`count(*)::int` })
      .from(phoneCallCampaignLeads)
      .where(and(inOrg(phoneCallCampaignLeads), eq(phoneCallCampaignLeads.campaignId, id), eq(phoneCallCampaignLeads.status, "pending")));
    if (!waiting) throw new CallApiError(409, "There is no number waiting to be called");
    // The calling hours are in the organization's time zone: say so early if it is unset.
    await channelRules("general");
  }
  const [updated] = await db
    .update(phoneCallCampaigns)
    .set({ status: action === "start" ? "active" : "paused", updatedAt: new Date() })
    .where(and(inOrg(phoneCallCampaigns), eq(phoneCallCampaigns.id, id)))
    .returning();
  return updated;
}
