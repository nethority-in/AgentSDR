import { redirect } from "next/navigation";
import LeadsClient from "@/components/leads/LeadsClient";
import { PAGE_SIZE, type LeadsTab } from "@/components/leads/leadTypes";
import { requirePageOrgContext } from "@/lib/auth/context";
import { runInOrganization } from "@/lib/tenancy/scope";
import { listPeoplePage } from "@/lib/leads/records";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const ctx = await requirePageOrgContext();
  const { tab } = await searchParams;
  // Companies has its own page in the sidebar; an old link to the tab lands there.
  if (tab === "companies") redirect("/companies");
  const initialTab: LeadsTab = "people";
  const result = await runInOrganization(ctx.organizationId, () =>
    listPeoplePage({ limit: PAGE_SIZE }),
  );
  return <LeadsClient initialTab={initialTab} initialRows={result.rows} initialTotal={result.total} />;
}
