import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import { isPlatformNotConnectedError } from "@/lib/platform/credentials";
import { syncUnipileMailboxes } from "@/lib/outreach/unipileMailboxes";

// POST /api/outreach/mailboxes/unipile/sync — turns the email accounts in the
// organization's Unipile workspace into mailboxes: { added, updated, skipped }.
export async function POST(req: NextRequest) {
  try {
    return await withOrgContext(req, async () => {
      try {
        return NextResponse.json({ ok: true, ...(await syncUnipileMailboxes()) });
      } catch (err) {
        if (isPlatformNotConnectedError(err)) return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
        console.error("[unipile-email] mailbox sync failed:", err);
        return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Sync failed" }, { status: 500 });
      }
    });
  } catch (error) {
    const response = authContextErrorResponse(error);
    if (response) return response;
    throw error;
  }
}
