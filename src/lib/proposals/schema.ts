import { pgTable, uuid, text, jsonb, integer, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { organizations } from "@/lib/auth/schema";
import { companies } from "@/lib/leads/schema";
import type { ProposalContent, ProposalStatus } from "./contract";
import type { ProposalSettingsContent } from "./settings";

/**
 * One personalized proposal page per company (scripts/add-company-proposals.ts).
 * Public at /for/<slug>: the unguessable slug is the credential, and finds the
 * organization the way a booking code does.
 */
export const companyProposals = pgTable(
  "company_proposals",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    status: text("status").notNull().default("draft").$type<ProposalStatus>(),
    content: jsonb("content").$type<ProposalContent>().notNull(),
    senderName: text("sender_name").notNull().default(""),
    senderEmail: text("sender_email").notNull().default(""),
    senderRole: text("sender_role").notNull().default(""),
    viewCount: integer("view_count").notNull().default(0),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedName: text("accepted_name"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("company_proposals_slug_uq").on(t.slug),
    uniqueIndex("company_proposals_org_company_uq").on(t.organizationId, t.companyId),
    index("company_proposals_organization_idx").on(t.organizationId),
  ],
);

/** Our side of every proposal, written once per organization (Settings → Proposal content). */
export const proposalSettings = pgTable("proposal_settings", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id),
  content: jsonb("content").$type<ProposalSettingsContent>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
