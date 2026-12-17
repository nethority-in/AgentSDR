import { notFound } from "next/navigation";
import CompanyDetailClient from "@/components/leads/CompanyDetailClient";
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
    return { company, people };
  });
  if (!loaded) notFound();
  return (
    <CompanyDetailClient
      company={JSON.parse(JSON.stringify(loaded.company))}
      people={JSON.parse(JSON.stringify(loaded.people.rows))}
      peopleTotal={loaded.people.total}
    />
  );
}
