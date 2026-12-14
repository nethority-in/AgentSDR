import AddMailboxButton from "@/components/outreach/AddMailboxButton";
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

/** Which ways of adding a mailbox this organization has set up: Google Workspace, Unipile, or both. */
async function MailboxActions() {
  const ctx = await requirePageOrgContext();
  const [google, unipile] = await runInOrganization(ctx.organizationId, () =>
    Promise.all([isPlatformConnected("google"), isPlatformConnected("unipile")]),
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {unipile && (
        <Suspense fallback={null}>
          <UnipileMailboxButton />
        </Suspense>
      )}
      {google && <AddMailboxButton />}
    </div>
  );
}

export default function EmailAccountsPage() {
  return (
    <SettingsPage
      title="Email accounts"
      description="The mailboxes outreach campaigns send from: Google Workspace addresses, or Gmail, Outlook and IMAP accounts linked through Unipile."
      actions={
        <RequiresPlatform platform="google" or="unipile" fallback={null}>
          <MailboxActions />
        </RequiresPlatform>
      }
    >
      <RequiresPlatform platform="google" or="unipile">
        <Mailboxes />
      </RequiresPlatform>
    </SettingsPage>
  );
}
