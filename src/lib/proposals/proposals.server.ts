import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { organizations } from "@/lib/auth/schema";
import { companies } from "@/lib/leads/schema";
import { publicAppUrl } from "@/lib/http/publicAppUrl";
import { currentOrganizationId, inOrg, runInOrganization } from "@/lib/tenancy/scope";
import { sendAuthEmail } from "@/lib/auth/email";
import { companyProposals } from "./schema";
import {
  defaultProposalContent,
  isProposalSlug,
  publishBlocker,
  SLUG_LENGTH,
  type ProposalContent,
  type ProposalSender,
} from "./contract";

export type ProposalRow = typeof companyProposals.$inferSelect;

const newSlug = () => randomBytes(SLUG_LENGTH).toString("base64url").slice(0, SLUG_LENGTH);

/** The merge field a message uses to link the proposal: `{{proposal_link}}`. */
export const PROPOSAL_LINK_FIELD = "proposal_link";

/**
 * Keeps `{{proposal_link}}` in step with the proposal. Every channel builds its
 * merge fields from the company's imported data (`companies.raw`), so putting
 * the link there makes the token work in email, LinkedIn and WhatsApp
 * messages with no other change. A draft or removed proposal has no link.
 */
async function syncProposalLink(companyId: string, link: string | null) {
  await db
    .update(companies)
    .set({
      raw: link
        ? sql`${companies.raw} || jsonb_build_object(${PROPOSAL_LINK_FIELD}::text, ${link}::text)`
        : sql`${companies.raw} - ${PROPOSAL_LINK_FIELD}::text`,
    })
    .where(and(inOrg(companies), eq(companies.id, companyId)));
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const notify = (to: string, subject: string, text: string) =>
  sendAuthEmail({ to, subject, text, html: `<p>${escapeHtml(text).replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>")}</p>` }).catch(() => undefined);

export const proposalUrl = (slug: string): string | null => {
  const origin = publicAppUrl();
  return origin ? `${origin}/for/${slug}` : null;
};

export async function getProposalForCompany(companyId: string): Promise<ProposalRow | null> {
  const [row] = await db.select().from(companyProposals).where(and(inOrg(companyProposals), eq(companyProposals.companyId, companyId))).limit(1);
  return row ?? null;
}

/** The company's proposal, made from the template if it has none yet. */
export async function ensureProposalForCompany(companyId: string, createdBy: string | null, sender: ProposalSender): Promise<ProposalRow | null> {
  const existing = await getProposalForCompany(companyId);
  if (existing) return existing;
  const [company] = await db.select().from(companies).where(and(inOrg(companies), eq(companies.id, companyId))).limit(1);
  if (!company) return null;
  const content = defaultProposalContent(company.name || company.domain, sender);
  const [created] = await db
    .insert(companyProposals)
    .values({
      organizationId: currentOrganizationId(),
      companyId,
      slug: newSlug(),
      content,
      senderName: sender.name,
      senderEmail: sender.email,
      senderRole: sender.role,
      createdBy,
    })
    .onConflictDoNothing()
    .returning();
  return created ?? (await getProposalForCompany(companyId));
}

export async function saveProposal(companyId: string, input: { content?: ProposalContent; sender?: ProposalSender }): Promise<ProposalRow | null> {
  const [row] = await db
    .update(companyProposals)
    .set({
      ...(input.content ? { content: input.content } : {}),
      ...(input.sender ? { senderName: input.sender.name, senderEmail: input.sender.email, senderRole: input.sender.role } : {}),
      updatedAt: new Date(),
    })
    .where(and(inOrg(companyProposals), eq(companyProposals.companyId, companyId)))
    .returning();
  return row ?? null;
}

export type PublishResult = { ok: true; proposal: ProposalRow } | { ok: false; status: 404 | 409; error: string };

/** Publishing needs every placeholder filled in; unpublishing always works and the link stops opening. */
export async function setProposalStatus(companyId: string, status: "draft" | "published"): Promise<PublishResult> {
  const current = await getProposalForCompany(companyId);
  if (!current) return { ok: false, status: 404, error: "Proposal not found" };
  if (status === "published") {
    const blocker = publishBlocker(current.content);
    if (blocker) return { ok: false, status: 409, error: blocker };
    if (!current.senderEmail.trim()) return { ok: false, status: 409, error: "Add the sender's email so the reply button works" };
    if (!publicAppUrl()) return { ok: false, status: 409, error: "The app's public address (BETTER_AUTH_URL) is not set, so there is no link to send" };
  }
  const [row] = await db
    .update(companyProposals)
    .set({ status, publishedAt: status === "published" ? current.publishedAt ?? new Date() : current.publishedAt, updatedAt: new Date() })
    .where(and(inOrg(companyProposals), eq(companyProposals.id, current.id)))
    .returning();
  await syncProposalLink(companyId, status === "published" ? proposalUrl(row.slug) : null);
  return { ok: true, proposal: row };
}

/** Removes an unpublished proposal so the company is back to "Create proposal". A published one is never deleted. */
export async function deleteDraftProposal(companyId: string): Promise<{ ok: true } | { ok: false; status: 404 | 409; error: string }> {
  const current = await getProposalForCompany(companyId);
  if (!current) return { ok: false, status: 404, error: "Proposal not found" };
  if (current.status === "published") return { ok: false, status: 409, error: "Unpublish the proposal first: a published page is not removed" };
  await db.delete(companyProposals).where(and(inOrg(companyProposals), eq(companyProposals.id, current.id)));
  return { ok: true };
}

export async function replaceSlug(companyId: string): Promise<ProposalRow | null> {
  const [row] = await db
    .update(companyProposals)
    .set({ slug: newSlug(), updatedAt: new Date() })
    .where(and(inOrg(companyProposals), eq(companyProposals.companyId, companyId)))
    .returning();
  if (row && row.status === "published") await syncProposalLink(companyId, proposalUrl(row.slug));
  return row ?? null;
}

export type PublicProposal = {
  slug: string;
  content: ProposalContent;
  sender: ProposalSender;
  companyName: string;
  companyDomain: string;
  organizationName: string;
  acceptedName: string | null;
  /** The owner's preview: nothing on the page is sent. */
  preview?: boolean;
};

/**
 * What /for/<slug> shows. Deliberately not scoped to start with: the slug is
 * what finds the organization (like a booking code or a webhook token), and
 * everything after runs inside it. Only published proposals open, except with
 * `countView` false (`?preview=1`): then a draft opens too, as a preview (nothing on
 * it is sent, no view counted), so a rep can share the draft link before publishing.
 */
export async function loadPublicProposal(rawSlug: unknown, countView: boolean): Promise<PublicProposal | null> {
  if (!isProposalSlug(rawSlug)) return null;
  const [found] = await db
    .select({ organizationId: companyProposals.organizationId, id: companyProposals.id, status: companyProposals.status })
    .from(companyProposals)
    .where(countView ? and(eq(companyProposals.slug, rawSlug), eq(companyProposals.status, "published")) : eq(companyProposals.slug, rawSlug))
    .limit(1);
  if (!found) return null;
  return runInOrganization(found.organizationId, async () => {
    const [row] = await db
      .select({ proposal: companyProposals, company: companies })
      .from(companyProposals)
      .innerJoin(companies, and(eq(companies.id, companyProposals.companyId), inOrg(companies)))
      .where(and(inOrg(companyProposals), eq(companyProposals.id, found.id)))
      .limit(1);
    if (!row) return null;
    if (countView) {
      const [counted] = await db
        .update(companyProposals)
        .set({ viewCount: sql`${companyProposals.viewCount} + 1`, lastViewedAt: new Date() })
        .where(and(inOrg(companyProposals), eq(companyProposals.id, found.id)))
        .returning({ viewCount: companyProposals.viewCount });
      // The first time they open it, tell the person who sent it (never blocks the page).
      if (counted?.viewCount === 1 && row.proposal.senderEmail) {
        const name = row.company.name || row.company.domain;
        void notify(row.proposal.senderEmail, `${name} just opened your proposal`, `${name} opened the proposal page for the first time.\n\n${proposalUrl(row.proposal.slug) ?? ""}\n\nA good moment to follow up.`);
      }
    }
    const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, found.organizationId)).limit(1);
    return {
      slug: row.proposal.slug,
      content: row.proposal.content,
      sender: { name: row.proposal.senderName, email: row.proposal.senderEmail, role: row.proposal.senderRole },
      companyName: row.company.name || row.company.domain,
      companyDomain: row.company.domain,
      organizationName: org?.name ?? "",
      acceptedName: row.proposal.acceptedName,
      preview: found.status !== "published",
    };
  });
}

export type AcceptResult = { ok: true } | { ok: false; status: 400 | 404; error: string };

/**
 * "Accept this proposal" from the public page: the typed name is recorded once and the
 * sender is emailed. The slug finds the organization like a view does; only a published
 * page can be accepted. It records interest, it is not a contract.
 */
export async function acceptProposal(rawSlug: unknown, rawName: unknown): Promise<AcceptResult> {
  if (!isProposalSlug(rawSlug)) return { ok: false, status: 404, error: "Not found" };
  const name = typeof rawName === "string" ? rawName.trim().slice(0, 100) : "";
  if (name.length < 2) return { ok: false, status: 400, error: "Type your name to accept" };
  const [found] = await db
    .select({ organizationId: companyProposals.organizationId, id: companyProposals.id })
    .from(companyProposals)
    .where(and(eq(companyProposals.slug, rawSlug), eq(companyProposals.status, "published")))
    .limit(1);
  if (!found) return { ok: false, status: 404, error: "Not found" };
  return runInOrganization(found.organizationId, async () => {
    const [row] = await db
      .update(companyProposals)
      .set({ acceptedAt: new Date(), acceptedName: name, updatedAt: new Date() })
      .where(and(inOrg(companyProposals), eq(companyProposals.id, found.id), sql`${companyProposals.acceptedAt} IS NULL`))
      .returning();
    if (row?.senderEmail) {
      const [company] = await db.select().from(companies).where(and(inOrg(companies), eq(companies.id, row.companyId))).limit(1);
      const who = company?.name || company?.domain || "A company";
      void notify(row.senderEmail, `${who} accepted your proposal`, `${name} at ${who} pressed "Accept" on the proposal page.\n\n${proposalUrl(row.slug) ?? ""}\n\nReply to them now.`);
    }
    return { ok: true } as const;
  });
}
