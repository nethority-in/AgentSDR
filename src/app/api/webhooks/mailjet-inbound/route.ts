import { NextRequest, NextResponse } from "next/server";
import { runInOrganization } from "@/lib/tenancy/scope";
import { safeEqual } from "@/lib/linkedin/organizations.server";
import { serializeError } from "@/lib/linkedin/serializeError";
import { getPlatformCredentials } from "@/lib/platform/credentials";
import { handleMailjetInboundWebhook } from "@/lib/outreach/mailjetEmailInbound";
import { parseDeliveryFromRawEmail } from "@/lib/outreach/rawEmailParse";

/**
 * POST /api/webhooks/mailjet-inbound?org=…&secret=… — the URL of a Mailjet
 * Parse API route: replies to the integration's Reply-To address arrive here.
 * The body is Mailjet's Parse JSON, or a raw email (Content-Type message/rfc822)
 * from a Cloudflare Email Worker, for a domain whose replies Mailjet cannot take.
 * Public in proxy.ts, so it checks the secret itself against the one stored
 * with the organization's Mailjet integration.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const organizationId = req.nextUrl.searchParams.get("org") ?? "";
  const provided = req.nextUrl.searchParams.get("secret") ?? "";
  if (!UUID.test(organizationId) || !provided) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const stored = await runInOrganization(organizationId, async () => (await getPlatformCredentials("mailjet"))?.inboundSecret ?? null);
  if (!stored || !safeEqual(stored, provided)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const raw = (req.headers.get("content-type") ?? "").toLowerCase().startsWith("message/rfc822");
  const payload = raw ? await parseDeliveryFromRawEmail(await req.arrayBuffer()).catch(() => null) : await req.json().catch(() => null);
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const body = payload as Record<string, unknown>;
  console.log(`[mailjet-inbound] received from=${String(body.From ?? body.Sender ?? "?")} subject=${String(body.Subject ?? "")} keys=${Object.keys(body).join(",")}`);
  try {
    const outcome = await runInOrganization(organizationId, () => handleMailjetInboundWebhook(body));
    console.log(`[mailjet-inbound] outcome=${outcome}`);
    return NextResponse.json({ ok: true, outcome });
  } catch (err) {
    console.error(`[mailjet-inbound] ${serializeError(err)}`);
    return NextResponse.json({ ok: false, error: serializeError(err) }, { status: 500 });
  }
}
