import { ConnectionSettingsPage } from "@/components/settings/ChannelSettingsPages";

export const metadata = { title: "Email connection" };
export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <ConnectionSettingsPage
      platforms={[{ platform: "google" }, { platform: "mailjet" }]}
      comingSoon={[
        {
          name: "Microsoft Outlook",
          description: "Send and read email from Microsoft 365 and Outlook mailboxes, connected through Microsoft Azure.",
          iconUrl: "/Integrations - Icon/microsoft.svg",
          enables: ["Outlook mailboxes", "email campaigns", "inbox sync"],
        },
      ]}
      title="Email connection"
      description="Google Workspace (a service account that sends and reads Gmail) or Mailjet (one verified sender address, sending through its API). Gmail, Outlook and IMAP accounts can also be linked through Unipile, connected under Settings → LinkedIn → Connection. Microsoft Outlook through Azure is coming soon."
    />
  );
}
