import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organizations } from "@/lib/auth/schema";
import type { MeetingProviderKey } from "./contract";

/**
 * One row per organization (scripts/add-meeting-providers.ts): which meeting
 * providers are on and in what order, the Google Meet host, and the hours a
 * meeting can be booked in. No row = nothing on, Cal.com as before.
 */
export const meetingLinkSettings = pgTable("meeting_link_settings", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id),
  providers: text("providers").array().notNull().default([]).$type<MeetingProviderKey[]>(),
  googleHostEmail: text("google_host_email"),
  hoursStart: text("hours_start").notNull().default("10:00"),
  hoursEnd: text("hours_end").notNull().default("18:00"),
  weekdays: integer("weekdays").array().notNull().default([1, 2, 3, 4, 5]),
  meetingMinutes: integer("meeting_minutes").notNull().default(30),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type MeetingLinkSettingsRow = typeof meetingLinkSettings.$inferSelect;
