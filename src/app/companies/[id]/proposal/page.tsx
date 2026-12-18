import { notFound } from "next/navigation";
import ProposalEditor from "@/components/proposals/ProposalEditor";
import { requirePageOrgContext } from "@/lib/auth/context";
import { runInOrganization } from "@/lib/tenancy/scope";
import { getCompany } from "@/lib/leads/records";
import { getProposalForCompany } from "@/lib/proposals/proposals.server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Proposal" };

export default async function CompanyProposalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string | string[] }> }) {
  const ctx = await requirePageOrgContext();
  const { id } = await params;
  const { note } = await searchParams;
  const raw = Array.isArray(note) ? note[0] : note;
  // Set by "Create proposal" after it read their website: "drafted", or "error:<why>".
  const startNote = (raw === "built" || raw === "drafted") ? { kind: "drafted" as const } : raw?.startsWith("error:") ? { kind: "error" as const, message: raw.slice(6, 300) } : null;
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
      startNote={startNote}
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
