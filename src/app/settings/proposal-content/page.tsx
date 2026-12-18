import ProposalContentSettings from "@/components/proposals/ProposalContentSettings";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { can, requirePageOrgContext } from "@/lib/auth/context";

export const metadata = { title: "Proposal content" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const ctx = await requirePageOrgContext();
  return (
    <SettingsPage title="Proposal content" description="Our side of every company proposal: what we do, how we work, proof. Written once, pasted into each proposal by the script." width="narrow">
      <ProposalContentSettings canEdit={can(ctx, { integrations: ["manage"] })} />
    </SettingsPage>
  );
}
