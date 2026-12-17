import { notFound } from "next/navigation";
import CompanyDetailClient from "@/components/leads/CompanyDetailClient";
import ProposalPanel from "@/components/proposals/ProposalPanel";
import { getProposalForCompany } from "@/lib/proposals/proposals.server";
import { requirePageOrgContext } from "@/lib/auth/context";
import { runInOrganization } from "@/lib/tenancy/scope";
import { getCompany, listPeoplePage } from "@/lib/leads/records";

export const dynamic = "force-dynamic";
export const metadata = { title: "Company" };

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageOrgContext();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const loaded = await runInOrganization(ctx.organizationId, async () => {
    const company = await getCompany(id);
    if (!company) return null;
    const people = await listPeoplePage({ companyId: id, limit: 200, sort: "name", direction: "asc" });
    const proposal = await getProposalForCompany(id);
    return { company, people, proposal };
  });
  if (!loaded) notFound();
  return (
    <CompanyDetailClient
      company={JSON.parse(JSON.stringify(loaded.company))}
      people={JSON.parse(JSON.stringify(loaded.people.rows))}
      peopleTotal={loaded.people.total}
    >
      <ProposalPanel
        companyId={id}
        proposal={loaded.proposal ? JSON.parse(JSON.stringify({ status: loaded.proposal.status, slug: loaded.proposal.slug, viewCount: loaded.proposal.viewCount, lastViewedAt: loaded.proposal.lastViewedAt, updatedAt: loaded.proposal.updatedAt })) : null}
      />
    </CompanyDetailClient>
  );
}
