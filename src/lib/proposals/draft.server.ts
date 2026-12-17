import "server-only";
import { agentKnowledge } from "@/lib/calls/liveAgent";
import { completeStructuredWithOpenRouter } from "@/lib/ai/server/structuredCompletion";
import { getPrompt, getPromptTemplate } from "@/lib/observability/langfuse";
import { fillPrompt } from "@/lib/prompts/template";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { companies } from "@/lib/leads/schema";
import { inOrg } from "@/lib/tenancy/scope";
import type { ProposalContent, ProposalSender } from "./contract";
import { proposalDraftJsonSchema, proposalFromDraftOutput } from "./draft";
import { ensureProposalForCompany, getProposalForCompany, saveProposal, type ProposalRow } from "./proposals.server";
import { researchSite } from "./research.server";

const TIMEOUT_MS = 90_000;
const MAX_OUTPUT_TOKENS = 6_000;
const MAX_KNOWLEDGE_CHARS = 60_000;

export type DraftResult =
  | { ok: true; proposal: ProposalRow; pagesRead: string[]; unreadable: string[] }
  | { ok: false; status: 404 | 409 | 502; error: string };

/**
 * Reads the company's public site and writes a first draft into its proposal.
 * Only a draft is ever replaced (a published page is the person's own words),
 * and the result is always a draft: a person checks every claim and fills the
 * placeholders before it can be published. Must run in the organization's scope.
 */
export async function draftProposalFromWebsite(
  companyId: string,
  who: { userId: string; organizationName: string; sender: ProposalSender },
): Promise<DraftResult> {
  const [company] = await db.select().from(companies).where(and(inOrg(companies), eq(companies.id, companyId))).limit(1);
  if (!company) return { ok: false, status: 404, error: "Company not found" };
  const existing = (await getProposalForCompany(companyId)) ?? (await ensureProposalForCompany(companyId, who.userId, who.sender));
  if (!existing) return { ok: false, status: 404, error: "Company not found" };
  if (existing.status === "published") return { ok: false, status: 409, error: "Unpublish the proposal before drafting it again: a published page is not overwritten" };

  const name = company.name || company.domain;
  const facts = await researchSite(company.domain, company.name ?? "");
  if (!facts.pages.length) return { ok: false, status: 502, error: `Could not open ${company.domain}, so there is nothing to draft from. Fill the proposal in by hand.` };

  // Their logo and colour come with the research, whether or not the AI then writes anything:
  // keep any the person already set.
  const brand = existing.content.brand?.logoUrl || existing.content.brand?.color ? existing.content.brand : facts.brand;
  const photos = existing.content.photos?.length ? existing.content.photos : facts.photos;
  const { photos: _photos, ...factsForAi } = facts;
  void _photos;
  const knowledge = await agentKnowledge(null).catch(() => []);
  const knowledgeText = knowledge.map((document) => `## ${document.title}\n${document.content}`).join("\n\n").slice(0, MAX_KNOWLEDGE_CHARS);

  const [system, userTemplate, tool] = await Promise.all([
    getPromptTemplate("proposals/draft-system"),
    getPromptTemplate("proposals/draft-user"),
    getPrompt("proposals/draft-tool"),
  ]);
  const sender = existing.senderName || existing.senderEmail ? { name: existing.senderName, email: existing.senderEmail, role: existing.senderRole } : who.sender;
  let content: ProposalContent | null = null;
  try {
    const completion = await completeStructuredWithOpenRouter({
      timeoutMs: TIMEOUT_MS,
      systemPrompt: system.text,
      userPrompt: fillPrompt(userTemplate.text, {
        today: new Date().toISOString().slice(0, 10),
        company_name: name,
        company_domain: company.domain,
        organization_name: who.organizationName,
        sender_name: sender.name || who.organizationName,
        site_json: JSON.stringify(factsForAi),
        has_knowledge: knowledgeText ? "yes" : null,
        knowledge: knowledgeText || null,
      }),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      // Every attempt is paid for: one retry at most.
      maxAttempts: 2,
      jsonSchema: proposalDraftJsonSchema(),
      schemaName: "company_proposal_draft",
      schemaDescription: tool.text,
      accept: (output) => {
        const parsed = proposalFromDraftOutput(output, name, sender);
        if (!parsed.ok) throw new Error(parsed.error);
      },
      trace: { name: "company-proposal-draft", prompts: [system, userTemplate, tool], metadata: { companyId } },
    });
    const parsed = proposalFromDraftOutput(completion.text, name, sender);
    if (parsed.ok) content = parsed.content;
  } catch (error) {
    await saveProposal(companyId, { content: { ...existing.content, brand, ...(photos.length ? { photos } : {}) } });
    return { ok: false, status: 502, error: error instanceof Error ? error.message : "The AI could not write a draft" };
  }
  if (!content) {
    await saveProposal(companyId, { content: { ...existing.content, brand, ...(photos.length ? { photos } : {}) } });
    return { ok: false, status: 502, error: "The AI could not write a draft" };
  }
  const saved = await saveProposal(companyId, { content: { ...content, style: existing.content.style, brand, ...(photos.length ? { photos } : {}) } });
  if (!saved) return { ok: false, status: 404, error: "Company not found" };
  return { ok: true, proposal: saved, pagesRead: facts.pages.map((page) => page.url), unreadable: facts.unreadable };
}
