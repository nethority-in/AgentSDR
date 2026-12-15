import AddMailboxButton from "@/components/outreach/AddMailboxButton";
import EmailProviderToggle, { type EmailProviderOption } from "@/components/outreach/EmailProviderToggle";
import MailjetMailboxPanel from "@/components/outreach/MailjetMailboxPanel";
import UnipileMailboxButton from "@/components/outreach/UnipileMailboxButton";
import { Suspense } from "react";
import { isPlatformConnected } from "@/lib/platform/credentials";
import MailboxesPageClient from "@/components/outreach/MailboxesPageClient";
import { RequiresPlatform } from "@/components/settings/RequiresPlatform";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { requirePageOrgContext } from "@/lib/auth/context";
import { runInOrganization } from "@/lib/tenancy/scope";
import { listMailboxes } from "@/lib/outreach/mailboxes";
import { channelRules } from "@/lib/channels/rules.server";

export const dynamic = "force-dynamic";

export const metadata = { title: "Email accounts" };

async function Mailboxes() {
  const ctx = await requirePageOrgContext();
  const [mailboxes, rules] = await runInOrganization(ctx.organizationId, () => Promise.all([listMailboxes(), channelRules("email")]));
  return <MailboxesPageClient mailboxes={mailboxes} sendGapMinutes={rules.sendGapMinutes} />;
}

/** Which ways of adding a mailbox this organization has set up: Google Workspace, Unipile and/or Mailjet (a toggle between those two). */
async function MailboxActions() {
  const ctx = await requirePageOrgContext();
  const [google, unipile, mailjet] = await runInOrganization(ctx.organizationId, () =>
    Promise.all([isPlatformConnected("google"), isPlatformConnected("unipile"), isPlatformConnected("mailjet")]),
  );
  const options: EmailProviderOption[] = [];
  if (unipile) {
    options.push({
      key: "unipile",
      label: "Unipile",
      hint: "Link a Gmail, Outlook or IMAP account; replies arrive automatically.",
      panel: (
        <Suspense fallback={null}>
          <UnipileMailboxButton />
        </Suspense>
      ),
    });
  }
  if (mailjet) {
    options.push({
      key: "mailjet",
      label: "Mailjet",
      hint: "Send from your verified Mailjet address. Replies need Mailjet's Parse API (see the webhook URL).",
      panel: <MailjetMailboxPanel />,
    });
  }
  return (
    <div className="flex flex-wrap items-start gap-3">
      {options.length > 0 && <EmailProviderToggle options={options} />}
      {google && <AddMailboxButton />}
    </div>
  );
}

export default function EmailAccountsPage() {
  return (
    <SettingsPage
      title="Email accounts"
      description="The mailboxes outreach campaigns send from: Google Workspace addresses, or Gmail, Outlook and IMAP accounts linked through Unipile, or one verified Mailjet sender."
      actions={
        <RequiresPlatform platform="google" or={["unipile", "mailjet"]} fallback={null}>
          <MailboxActions />
        </RequiresPlatform>
      }
    >
      <RequiresPlatform platform="google" or={["unipile", "mailjet"]}>
        <Mailboxes />
      </RequiresPlatform>
    </SettingsPage>
  );
}
