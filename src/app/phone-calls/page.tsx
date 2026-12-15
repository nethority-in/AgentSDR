import PhoneCallsClient from "@/components/phoneCalls/PhoneCallsClient";
import { PageHeader } from "@/components/page/PageHeader";
import { can, requirePageOrgContext } from "@/lib/auth/context";
import { isPlatformConnected } from "@/lib/platform/credentials";
import { getPhoneCallSettings } from "@/lib/phoneCalls/phoneCalls.server";
import { runInOrganization } from "@/lib/tenancy/scope";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI phone calls" };

export default async function PhoneCallsPage() {
  const ctx = await requirePageOrgContext();
  const ready = await runInOrganization(ctx.organizationId, async () => (await isPlatformConnected("elevenlabs")) && !!(await getPhoneCallSettings())?.phoneNumberId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="AI phone calls" description="The AI agent calls an ordinary phone number from your number, talks to them and writes up the call." />
      <PhoneCallsClient ready={ready} canSetUp={can(ctx, { integrations: ["manage"] })} />
    </div>
  );
}
