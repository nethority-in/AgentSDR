import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { currentOrganizationId } from "@/lib/tenancy/scope";
import { proposalSettings } from "./schema";
import { parseProposalSettings, type ProposalSettingsContent } from "./settings";

/** The organization's proposal content (our side); empty until someone writes it. */
export async function getProposalSettings(): Promise<ProposalSettingsContent> {
  const [row] = await db.select().from(proposalSettings).where(eq(proposalSettings.organizationId, currentOrganizationId())).limit(1);
  return row ? parseProposalSettings(row.content) : {};
}

export async function saveProposalSettings(raw: unknown): Promise<ProposalSettingsContent> {
  const content = parseProposalSettings(raw);
  const organizationId = currentOrganizationId();
  await db
    .insert(proposalSettings)
    .values({ organizationId, content })
    .onConflictDoUpdate({ target: proposalSettings.organizationId, set: { content, updatedAt: new Date() } });
  return content;
}
