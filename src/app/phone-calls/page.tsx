import PhoneCallsTabs from "@/components/phoneCalls/PhoneCallsTabs";
import { PageHeader } from "@/components/page/PageHeader";
import { can, requirePageOrgContext } from "@/lib/auth/context";
import { isPlatformConnected } from "@/lib/platform/credentials";
import { getPhoneCallSettings } from "@/lib/phoneCalls/phoneCalls.server";
import { runInOrganization } from "@/lib/tenancy/scope";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI phone calls" };

export default async function PhoneCallsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const ctx = await requirePageOrgContext();
  const ready = await runInOrganization(ctx.organizationId, async () => (await isPlatformConnected("elevenlabs")) && !!(await getPhoneCallSettings())?.phoneNumberId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="AI phone calls" description="The AI agent calls ordinary phone numbers from your number, one at a time or as a campaign over a list, talks to them and writes up each call." />
      <PhoneCallsTabs ready={ready} canSetUp={can(ctx, { integrations: ["manage"] })} initialTab={tab === "followups" || tab === "campaigns" ? tab : "now"} />
    </div>
  );
}
