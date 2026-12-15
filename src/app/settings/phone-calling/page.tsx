import PhoneCallingSettings from "@/components/phoneCalls/PhoneCallingSettings";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { requirePageOrgContext } from "@/lib/auth/context";

export const metadata = { title: "Phone calls" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePageOrgContext();
  return (
    <SettingsPage
      title="Phone calls"
      description="The number the AI agent calls ordinary phone numbers from, and how it introduces itself. Runs on ElevenLabs Agents with a Twilio, Plivo, Exotel or Knowlarity number."
      width="narrow"
    >
      <PhoneCallingSettings />
    </SettingsPage>
  );
}
