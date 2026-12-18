import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { companies } from "@/lib/leads/schema";
import { inOrg } from "@/lib/tenancy/scope";
import { runStoreAudit } from "./audit.server";
import { buildFromAudit } from "./build";
import type { ProposalSender } from "./contract";
import { ensureProposalForCompany, getProposalForCompany, saveProposal, type ProposalRow } from "./proposals.server";
import { getProposalSettings } from "./settings.server";

export type BuildResult = { ok: true; proposal: ProposalRow; pagesRead: string[]; unreadable: string[] } | { ok: false; status: 404 | 409 | 502; error: string };

/**
 * Create or reset a proposal with the script, no AI: reads their site, scores it,
 * and writes the whole draft from the facts and our proposal settings. Replaces
 * a draft; a published page is never overwritten. Their logo, colour and photos
 * are kept if a person already set them.
 */
export async function buildProposalWithScript(companyId: string, who: { userId: string; organizationName: string; sender: ProposalSender }, options: { keepLook: boolean }): Promise<BuildResult> {
  const [company] = await db.select().from(companies).where(and(inOrg(companies), eq(companies.id, companyId))).limit(1);
  if (!company) return { ok: false, status: 404, error: "Company not found" };
  const existing = (await getProposalForCompany(companyId)) ?? (await ensureProposalForCompany(companyId, who.userId, who.sender));
  if (!existing) return { ok: false, status: 404, error: "Company not found" };
  if (existing.status === "published") return { ok: false, status: 409, error: "Unpublish the proposal before resetting it: a published page is not overwritten" };

  const result = await runStoreAudit(company.domain, company.name ?? "");
  if (!result.readOk) return { ok: false, status: 502, error: `Could not open ${company.domain}, so there is nothing to build from. Fill the proposal in by hand.` };
  const settings = await getProposalSettings();
  const sender = existing.senderName || existing.senderEmail ? { name: existing.senderName, email: existing.senderEmail, role: existing.senderRole } : who.sender;
  const keptBrand = options.keepLook && (existing.content.brand?.logoUrl || existing.content.brand?.color) ? existing.content.brand : undefined;
  const keptPhotos = options.keepLook && existing.content.photos?.length ? existing.content.photos : undefined;
  const content = buildFromAudit({
    companyName: company.name || company.domain,
    audit: result.audit,
    settings,
    sender,
    brand: keptBrand ?? result.brand,
    photos: keptPhotos ?? result.photos,
    pagesRead: result.pagesRead.length,
    organizationName: who.organizationName,
  });
  const saved = await saveProposal(companyId, { content, sender: { ...sender, role: sender.role || "" } });
  if (!saved) return { ok: false, status: 404, error: "Company not found" };
  return { ok: true, proposal: saved, pagesRead: result.pagesRead, unreadable: result.unreadable };
}
