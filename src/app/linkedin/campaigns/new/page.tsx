import { requirePageOrgContext } from "@/lib/auth/context";
import { runInOrganization } from "@/lib/tenancy/scope";
import { LinkedInCampaignWizard } from "@/components/linkedin/LinkedInCampaignWizard";
import { loadSenderChoices } from "@/lib/linkedin/senderPolicy.server";

export const dynamic = "force-dynamic";

export default async function NewLinkedInCampaignPage() {
  const ctx = await requirePageOrgContext();
  return runInOrganization(ctx.organizationId, async () => {
    // The accounts this person may send from, each with whose it is; their own start ticked.
    const accounts = await loadSenderChoices(ctx);
    return <LinkedInCampaignWizard accounts={accounts} defaultAccountIds={accounts.filter((account) => account.mine).map((account) => account.id)} />;
  });
}
