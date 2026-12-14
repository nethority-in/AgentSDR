import { NextRequest, NextResponse } from "next/server";
import { runInOrganization } from "@/lib/tenancy/scope";
import { organizationIdForNotifySecret, safeEqual, unipileNotifySecret } from "@/lib/linkedin/organizations.server";
import { serializeError } from "@/lib/linkedin/serializeError";
import { handleUnipileEmailWebhook } from "@/lib/outreach/unipileEmailInbound";

/**
 * POST /api/webhooks/unipile-email?org=… — Unipile's `email` webhook
 * (event mail_received), registered by src/lib/platform/unipileWebhooks.ts
 * with the organization's secret in the `x-unipile-secret` header. This is how
 * a reply to a mailbox linked through Unipile reaches the CRM.
 *
 * Public in proxy.ts, so it checks the secret itself, against the
 * organization named by `org` (or, without one, the organization whose stored
 * secret matches). The mailbox is then found by the delivery's account id
 * inside that organization: a delivery for an account that is not one of its
 * mailboxes is acknowledged and dropped.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveOrganization(req: NextRequest): Promise<string | null> {
  const provided = req.nextUrl.searchParams.get("secret") ?? req.headers.get("x-unipile-secret");
  if (!provided) return null;
  const claimed = req.nextUrl.searchParams.get("org");
  if (claimed) {
    if (!UUID.test(claimed)) return null;
    const stored = await unipileNotifySecret(claimed);
    return stored && safeEqual(stored, provided) ? claimed : null;
  }
  return organizationIdForNotifySecret(provided);
}

export async function POST(req: NextRequest) {
  const organizationId = await resolveOrganization(req);
  if (!organizationId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "invalid body" }, { status: 400 });
  try {
    const outcome = await runInOrganization(organizationId, () => handleUnipileEmailWebhook(payload));
    return NextResponse.json({ ok: true, outcome });
  } catch (err) {
    console.error(`[unipile-email] ${serializeError(err)}`);
    // A 500 makes Unipile retry the delivery.
    return NextResponse.json({ ok: false, error: serializeError(err) }, { status: 500 });
  }
}
