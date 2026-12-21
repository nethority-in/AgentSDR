import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "@/lib/auth/schema";

/** queued: asked ElevenLabs to dial; the rest mirror the ElevenLabs conversation, plus failed (refused before dialing). */
export type PhoneCallStatus = "queued" | "in_progress" | "processing" | "done" | "failed";

export type PhoneCallTranscriptTurn = { role: "agent" | "user"; message: string; atSecs: number | null };

/**
 * AI phone calls to ordinary phone numbers, placed through ElevenLabs Agents
 * and the number imported there (Twilio or a SIP trunk). Not WhatsApp: those
 * are call_sessions. scripts/create-phone-calls.ts.
 */
export const phoneCalls = pgTable(
  "phone_calls",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    id: uuid("id").primaryKey().defaultRandom(),
    /** E.164, e.g. +919876543210. */
    toNumber: text("to_number").notNull(),
    /** Who is being called, as typed (a lead's name); optional. */
    contactName: text("contact_name"),
    /** The ElevenLabs phone number the call goes out from. */
    fromPhoneNumberId: text("from_phone_number_id").notNull(),
    fromNumber: text("from_number"),
    status: text("status").notNull().default("queued").$type<PhoneCallStatus>(),
    conversationId: text("conversation_id"),
    callSid: text("call_sid"),
    durationSecs: integer("duration_secs"),
    summary: text("summary"),
    transcript: jsonb("transcript").$type<PhoneCallTranscriptTurn[]>(),
    /** Set when the agent handed the call to the sales team: 'transferred', or 'failed' when nobody picked up. */
    transferStatus: text("transfer_status").$type<"transferred" | "failed">(),
    /** The call-back (phone_call_callbacks) this call was placed for; null otherwise. */
    callbackId: uuid("callback_id"),
    error: text("error"),
    /** The campaign and lead this call was placed for (phone_call_campaigns); null for a call placed by hand. */
    campaignId: uuid("campaign_id"),
    campaignLeadId: uuid("campaign_lead_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("phone_calls_organization_created_idx").on(t.organizationId, t.createdAt),
    uniqueIndex("phone_calls_conversation_uq").on(t.conversationId),
  ],
);

/** One row per organization: which ElevenLabs number the AI calls from and how it introduces itself. */
export const phoneCallSettings = pgTable("phone_call_settings", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id),
  phoneNumberId: text("phone_number_id"),
  phoneNumber: text("phone_number"),
  agentName: text("agent_name"),
  /** What the agent says first; empty = a short default. */
  openingLine: text("opening_line"),
  /** Extra instructions for phone calls, added to the organization's calling instructions. */
  instructions: text("instructions"),
  /** An ElevenLabs voice from the account; null = the default. */
  voiceId: text("voice_id"),
  /** The sales team's number (E.164) the agent may hand a call to; null = no hand-off. */
  transferNumber: text("transfer_number"),
  /** When a hand-off fails and a person approves the follow-up: minutes until the AI calls back, tries, and the hours and days it may call. */
  callbackDelayMinutes: integer("callback_delay_minutes").notNull().default(15),
  callbackMaxAttempts: integer("callback_max_attempts").notNull().default(2),
  callbackHoursStart: text("callback_hours_start").notNull().default("10:00"),
  callbackHoursEnd: text("callback_hours_end").notNull().default("18:00"),
  callbackWeekdays: integer("callback_weekdays").array().notNull().default([1, 2, 3, 4, 5]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PhoneCallRow = typeof phoneCalls.$inferSelect;
export type PhoneCallSettingsRow = typeof phoneCallSettings.$inferSelect;

export type PhoneCampaignStatus = "draft" | "active" | "paused" | "completed";
export type PhoneCampaignLeadStatus = "pending" | "calling" | "completed" | "no_answer" | "failed";

/**
 * A list of phone numbers the AI calls one after another, inside calling hours
 * (src/lib/phoneCalls/campaigns.server.ts). scripts/add-phone-call-campaigns.ts.
 */
export const phoneCallCampaigns = pgTable(
  "phone_call_campaigns",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    status: text("status").notNull().default("draft").$type<PhoneCampaignStatus>(),
    /** Calling hours, "HH:mm" in the organization's time zone, on these ISO weekdays (1 = Monday). */
    hoursStart: text("hours_start").notNull().default("10:00"),
    hoursEnd: text("hours_end").notNull().default("18:00"),
    weekdays: integer("weekdays").array().notNull().default([1, 2, 3, 4, 5]),
    /** Minutes between the end of one call and the next dial. */
    gapMinutes: integer("gap_minutes").notNull().default(5),
    /** Dials per number, the first included. */
    maxAttempts: integer("max_attempts").notNull().default(2),
    /** Minutes before an unanswered number is tried again. */
    retryAfterMinutes: integer("retry_after_minutes").notNull().default(180),
    /** The ElevenLabs voice this campaign's calls speak with; null = the default voice. */
    voiceId: text("voice_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("phone_call_campaigns_organization_idx").on(t.organizationId, t.status)],
);

export const phoneCallCampaignLeads = pgTable(
  "phone_call_campaign_leads",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => phoneCallCampaigns.id, { onDelete: "cascade" }),
    /** E.164. */
    phone: text("phone").notNull(),
    name: text("name"),
    status: text("status").notNull().default("pending").$type<PhoneCampaignLeadStatus>(),
    attempts: integer("attempts").notNull().default(0),
    /** When a pending number may be dialed (null = now). */
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    lastCallId: uuid("last_call_id"),
    /** The last call's summary, copied when it ends. */
    summary: text("summary"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("phone_call_campaign_leads_phone_uq").on(t.campaignId, t.phone),
    index("phone_call_campaign_leads_due_idx").on(t.campaignId, t.status, t.nextAttemptAt),
  ],
);

export type PhoneCampaignRow = typeof phoneCallCampaigns.$inferSelect;
export type PhoneCampaignLeadRow = typeof phoneCallCampaignLeads.$inferSelect;

export type PhoneCallbackStatus = "pending" | "approved" | "calling" | "done" | "declined" | "gave_up";

/**
 * A person who said yes to talking to the sales team on an AI phone call that
 * could not be connected. A person approves it (pending → approved with a
 * time); the AI then calls them back and tries the hand-off again
 * (src/lib/phoneCalls/callbacks.server.ts). scripts/add-phone-call-callbacks.ts.
 */
export const phoneCallCallbacks = pgTable(
  "phone_call_callbacks",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    id: uuid("id").primaryKey().defaultRandom(),
    phone: text("phone").notNull(),
    name: text("name"),
    /** The call whose hand-off failed; one call-back per call. */
    sourceCallId: uuid("source_call_id").notNull(),
    status: text("status").notNull().default("pending").$type<PhoneCallbackStatus>(),
    /** When the AI may call back (set at approval). */
    dueAt: timestamp("due_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    lastCallId: uuid("last_call_id"),
    /** The CRM person and record made for the follow-up, and its open Action required task (crmFollowUp.server.ts). */
    personId: uuid("person_id"),
    crmRecordId: uuid("crm_record_id"),
    crmTaskId: uuid("crm_task_id"),
    /** What the first call was about, for the person approving and for the call-back. */
    summary: text("summary"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("phone_call_callbacks_source_uq").on(t.sourceCallId),
    index("phone_call_callbacks_organization_idx").on(t.organizationId, t.status, t.dueAt),
  ],
);

export type PhoneCallbackRow = typeof phoneCallCallbacks.$inferSelect;
