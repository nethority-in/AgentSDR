import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import { isPlatformNotConnectedError, requirePlatformCredentials } from "@/lib/platform/credentials";
import { ensureMailjetMailbox } from "@/lib/outreach/mailjetEmail";
import { currentOrganizationId } from "@/lib/tenancy/scope";

// GET  /api/outreach/mailboxes/mailjet — the inbound webhook URL to paste in Mailjet's Parse API.
// POST /api/outreach/mailboxes/mailjet — adds (or refreshes) the Mailjet From address as a mailbox.
async function run(req: NextRequest, fn: () => Promise<NextResponse>) {
  try {
    return await withOrgContext(req, async () => {
      try {
        return await fn();
      } catch (err) {
        if (isPlatformNotConnectedError(err)) return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
        return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Failed" }, { status: 400 });
      }
    });
  } catch (error) {
    const response = authContextErrorResponse(error);
    if (response) return response;
    throw error;
  }
}

export const GET = (req: NextRequest) =>
  run(req, async () => {
    const credentials = await requirePlatformCredentials("mailjet");
    const origin = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "") ?? req.nextUrl.origin;
    const query = new URLSearchParams({ org: currentOrganizationId(), secret: credentials.inboundSecret });
    return NextResponse.json({
      ok: true,
      fromEmail: credentials.fromEmail,
      replyToEmail: credentials.replyToEmail || null,
      webhookUrl: `${origin}/api/webhooks/mailjet-inbound?${query}`,
    });
  });

export const POST = (req: NextRequest) => run(req, async () => NextResponse.json({ ok: true, ...(await ensureMailjetMailbox()) }));
