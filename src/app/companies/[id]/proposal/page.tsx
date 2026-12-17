import { notFound } from "next/navigation";
import ProposalEditor from "@/components/proposals/ProposalEditor";
import { requirePageOrgContext } from "@/lib/auth/context";
import { runInOrganization } from "@/lib/tenancy/scope";
import { getCompany } from "@/lib/leads/records";
import { getProposalForCompany } from "@/lib/proposals/proposals.server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Proposal" };

export default async function CompanyProposalPage({ params }: { params: Promise<{ id: string }> }) {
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
    <ProposalEditor
      company={{ id: company.id, name: company.name || company.domain, domain: company.domain }}
      organizationName={ctx.organizationName}
      initial={JSON.parse(JSON.stringify({
        slug: proposal.slug,
        status: proposal.status,
        content: proposal.content,
        sender: { name: proposal.senderName, email: proposal.senderEmail, role: proposal.senderRole },
        viewCount: proposal.viewCount,
        lastViewedAt: proposal.lastViewedAt,
      }))}
    />
  );
}
