import LeadsClient from "@/components/leads/LeadsClient";
import { PAGE_SIZE } from "@/components/leads/leadTypes";
import { requirePageOrgContext } from "@/lib/auth/context";
import { runInOrganization } from "@/lib/tenancy/scope";
import { listCompanies } from "@/lib/leads/records";

export const dynamic = "force-dynamic";
export const metadata = { title: "Companies" };

export default async function CompaniesPage() {
  const ctx = await requirePageOrgContext();
  const result = await runInOrganization(ctx.organizationId, () => listCompanies({ limit: PAGE_SIZE }));
  return <LeadsClient companiesPage initialTab="companies" initialRows={result.rows} initialTotal={result.total} />;
}
