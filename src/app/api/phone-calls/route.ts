import type { NextRequest } from "next/server";
import { withOrgContext } from "@/lib/auth/context";
import { callApiErrorResponse, CallApiError } from "@/lib/calls/sessions";
import { readCrmJson } from "@/lib/crm/categories";
import { requireCrmMutationContext } from "@/lib/crm/http";
import { listPhoneCalls, placePhoneCall } from "@/lib/phoneCalls/phoneCalls.server";
import { runInOrganization } from "@/lib/tenancy/scope";

/** AI phone calls to ordinary numbers (src/lib/phoneCalls). */

// GET /api/phone-calls — the organization's calls, newest first; open ones are refreshed from ElevenLabs.
export async function GET(request: NextRequest) {
  try {
    return await withOrgContext(request, async () => Response.json({ calls: await listPhoneCalls() }));
  } catch (error) {
    return callApiErrorResponse(error);
  }
}

// POST /api/phone-calls { to, contactName? } — the AI calls that number now.
export async function POST(request: NextRequest) {
  try {
    const ctx = await requireCrmMutationContext(request);
    const body = (await readCrmJson(request)) as { to?: unknown; contactName?: unknown } | null;
    if (typeof body?.to !== "string" || !body.to.trim()) throw new CallApiError(400, "Enter the phone number to call");
    const contactName = typeof body.contactName === "string" ? body.contactName : null;
    return await runInOrganization(ctx.organizationId, async () =>
      Response.json({ call: await placePhoneCall({ to: body.to as string, contactName, createdBy: ctx.userId }) }, { status: 201 }),
    );
  } catch (error) {
    return callApiErrorResponse(error);
  }
}
