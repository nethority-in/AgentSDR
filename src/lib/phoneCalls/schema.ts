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
    error: text("error"),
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
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PhoneCallRow = typeof phoneCalls.$inferSelect;
export type PhoneCallSettingsRow = typeof phoneCallSettings.$inferSelect;
