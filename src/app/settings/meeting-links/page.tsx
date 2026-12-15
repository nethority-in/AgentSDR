import MeetingLinksSettings from "@/components/meetingLinks/MeetingLinksSettings";
import { PlatformConnection } from "@/components/settings/PlatformConnection";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { requirePageOrgContext } from "@/lib/auth/context";
import { listPlatformStatus } from "@/lib/platform/credentials";
import { runInOrganization } from "@/lib/tenancy/scope";

export const metadata = { title: "Meeting links" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const ctx = await requirePageOrgContext();
  const statuses = await runInOrganization(ctx.organizationId, () => listPlatformStatus());
  return (
    <SettingsPage
      title="Meeting links"
      description="Where the meetings leads agree to are created, with a join link: Google Meet, Zoom or Microsoft Teams, in the order you prefer. Instead of Cal.com."
      width="narrow"
    >
      <div className="flex flex-col gap-8">
        <MeetingLinksSettings />
        <section className="flex flex-col gap-3">
          <h3 className="text-label-md text-text-strong-950">Zoom</h3>
          <PlatformConnection platformKey="zoom" status={statuses.find((status) => status.key === "zoom") ?? null} />
        </section>
        <section className="flex flex-col gap-3">
          <h3 className="text-label-md text-text-strong-950">Microsoft Teams</h3>
          <PlatformConnection platformKey="msteams" status={statuses.find((status) => status.key === "msteams") ?? null} />
        </section>
      </div>
    </SettingsPage>
  );
}
