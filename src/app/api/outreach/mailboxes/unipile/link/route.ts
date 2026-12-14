import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import { hostedAuthCallbackUrls } from "@/lib/linkedin/hostedAuthUrls";
import { isPlatformNotConnectedError, requirePlatformCredentials } from "@/lib/platform/credentials";
import { createEmailHostedAuthLink } from "@/lib/outreach/unipileEmail";
import { currentOrganizationId } from "@/lib/tenancy/scope";

/**
 * POST /api/outreach/mailboxes/unipile/link — a single-use Unipile URL where
 * the person signs in to Gmail, Outlook or an IMAP mailbox. Unipile hosts the
 * sign-in (AgentSDR never sees the password); the person returns to
 * Settings → Email → Accounts, which then syncs the account in as a mailbox.
 */
export async function POST(req: NextRequest) {
  try {
    return await withOrgContext(req, async () => {
      try {
        const credentials = await requirePlatformCredentials("unipile");
        const url = await createEmailHostedAuthLink({
          name: "agentsdr-email",
          ...hostedAuthCallbackUrls(req.headers.get("origin"), credentials.notifySecret, currentOrganizationId(), "/settings/email-accounts"),
        });
        return NextResponse.json({ ok: true, url });
      } catch (err) {
        if (isPlatformNotConnectedError(err)) return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
        console.error("[unipile-email] could not create the sign-in link:", err);
        return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Could not create the link" }, { status: 500 });
      }
    });
  } catch (error) {
    const response = authContextErrorResponse(error);
    if (response) return response;
    throw error;
  }
}
