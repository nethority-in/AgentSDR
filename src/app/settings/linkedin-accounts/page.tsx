import { Suspense } from "react";

import { SettingsPage } from "@/components/settings/SettingsPage";
import { RequiresPlatform } from "@/components/settings/RequiresPlatform";
import { AccountsClient } from "@/components/linkedin/AccountsClient";
import { ConnectAccountButton, HostedAuthReturn } from "@/components/linkedin/HostedAuth";
import { requirePageOrgContext } from "@/lib/auth/context";
import { listOrgMembers } from "@/lib/auth/members";
import { isOrgAdmin } from "@/lib/linkedin/senderPolicy.server";
import { runInOrganization } from "@/lib/tenancy/scope";
import { loadConnectedAccounts } from "@/lib/linkedin/connectedAccounts.server";
import { channelRules } from "@/lib/channels/rules.server";

export const dynamic = "force-dynamic";

export const metadata = { title: "LinkedIn accounts" };

async function Accounts() {
  const ctx = await requirePageOrgContext();
  const [{ accountRows, sentTodayMap, pendingLeadsMap }, rules, members] = await runInOrganization(ctx.organizationId, () =>
    Promise.all([loadConnectedAccounts(), channelRules("linkedin"), listOrgMembers()]),
  );

  return (
    <>
      <Suspense fallback={null}>
        <HostedAuthReturn />
      </Suspense>

      <AccountsClient
        accounts={accountRows}
        members={members.map((member) => ({ userId: member.userId, name: member.name }))}
        canAssign={isOrgAdmin(ctx)}
        currentUserId={ctx.userId}
        sentTodayMap={sentTodayMap}
        pendingLeadsMap={pendingLeadsMap}
        inviteLimits={{ premium: rules.invitesPerDayPremium, free: rules.invitesPerDayFree }}
      />
    </>
  );
}

export default function LinkedInAccountsPage() {
  return (
    <SettingsPage
      title="LinkedIn accounts"
      description="The LinkedIn profiles campaigns send from, connected through Unipile."
      actions={
        <RequiresPlatform platform="unipile" fallback={null}>
          <ConnectAccountButton />
        </RequiresPlatform>
      }
    >
      <RequiresPlatform platform="unipile">
        <Accounts />
      </RequiresPlatform>
    </SettingsPage>
  );
}
