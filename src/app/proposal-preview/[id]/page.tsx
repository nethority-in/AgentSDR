import { notFound } from "next/navigation";
import type { Metadata } from "next";
import ProposalView from "@/components/proposals/ProposalView";
import { requirePageOrgContext } from "@/lib/auth/context";
import { getCompany } from "@/lib/leads/records";
import { getProposalForCompany } from "@/lib/proposals/proposals.server";
import { runInOrganization } from "@/lib/tenancy/scope";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposal preview", robots: { index: false, follow: false, nocache: true } };

/**
 * The saved proposal, draft or published, full screen on its own tab: what the
 * company will see. Signed-in members only; it counts no view.
 */
export default async function ProposalPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageOrgContext();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const loaded = await runInOrganization(ctx.organizationId, async () => {
    const company = await getCompany(id);
    if (!company) return null;
    return { company, proposal: await getProposalForCompany(id) };
  });
  if (!loaded || !loaded.proposal) notFound();
  const { company, proposal } = loaded;
  return (
    <>
      <div style={{ position: "fixed", right: 12, bottom: 12, zIndex: 50, background: "#111", color: "#fff", font: "600 12px system-ui", padding: "6px 12px", borderRadius: 999, opacity: 0.85 }} className="no-print">
        Preview · {proposal.status === "published" ? "published" : "draft, not visible to them yet"}
      </div>
      <ProposalView
        proposal={{
          slug: proposal.slug,
          content: proposal.content,
          sender: { name: proposal.senderName, email: proposal.senderEmail, role: proposal.senderRole },
          companyName: company.name || company.domain,
          companyDomain: company.domain,
          organizationName: ctx.organizationName,
          acceptedName: proposal.acceptedName,
          preview: true,
        }}
      />
    </>
  );
}
