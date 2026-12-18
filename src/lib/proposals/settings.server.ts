import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { currentOrganizationId } from "@/lib/tenancy/scope";
import { proposalSettings } from "./schema";
import { decryptCredentialText, encryptCredentialText } from "@/lib/integrations/credential-crypto";
import { parseProposalSettings, type ProposalSettingsContent } from "./settings";

/** The organization's proposal content (our side); empty until someone writes it. */
export async function getProposalSettings(): Promise<ProposalSettingsContent> {
  const [row] = await db.select().from(proposalSettings).where(eq(proposalSettings.organizationId, currentOrganizationId())).limit(1);
  return row ? parseProposalSettings(row.content) : {};
}

async function rawContent(): Promise<Record<string, unknown>> {
  const [row] = await db.select().from(proposalSettings).where(eq(proposalSettings.organizationId, currentOrganizationId())).limit(1);
  return (row?.content ?? {}) as Record<string, unknown>;
}

/** Google's PageSpeed API key for the speed test, kept encrypted; null when none is saved. */
export async function getPagespeedKey(): Promise<string | null> {
  const enc = (await rawContent()).pagespeedKeyEnc;
  if (typeof enc !== "string" || !enc) return null;
  try {
    return decryptCredentialText(enc);
  } catch {
    return null;
  }
}

export async function hasPagespeedKey(): Promise<boolean> {
  return (await getPagespeedKey()) !== null;
}

/**
 * Saves the text settings. The PageSpeed key is separate: a non-empty `pagespeedKey` replaces it,
 * `clearPagespeedKey: true` removes it, otherwise the saved one is kept. It is stored encrypted and never returned.
 */
export async function saveProposalSettings(raw: unknown): Promise<ProposalSettingsContent> {
  const content = parseProposalSettings(raw);
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const existing = await rawContent();
  const typed = typeof input.pagespeedKey === "string" ? input.pagespeedKey.trim().slice(0, 200) : "";
  let enc = typeof existing.pagespeedKeyEnc === "string" ? existing.pagespeedKeyEnc : "";
  if (input.clearPagespeedKey === true) enc = "";
  else if (typed) enc = encryptCredentialText(typed);
  const stored = { ...content, ...(enc ? { pagespeedKeyEnc: enc } : {}) };
  const organizationId = currentOrganizationId();
  await db
    .insert(proposalSettings)
    .values({ organizationId, content: stored })
    .onConflictDoUpdate({ target: proposalSettings.organizationId, set: { content: stored, updatedAt: new Date() } });
  return content;
}
