import type { NextRequest } from "next/server";
import { withOrgContext } from "@/lib/auth/context";
import { callApiErrorResponse, CallApiError } from "@/lib/calls/sessions";
import { readCrmJson } from "@/lib/crm/categories";
import { requireCrmMutationContext } from "@/lib/crm/http";
import { createPhoneCampaign, listPhoneCampaigns, type CampaignInput } from "@/lib/phoneCalls/campaigns.server";
import { runInOrganization } from "@/lib/tenancy/scope";

/** AI phone call campaigns (src/lib/phoneCalls/campaigns.server.ts). */

// GET /api/phone-calls/campaigns — the organization's campaigns with their counts.
export async function GET(request: NextRequest) {
  try {
    return await withOrgContext(request, async () => Response.json({ campaigns: await listPhoneCampaigns() }));
  } catch (error) {
    return callApiErrorResponse(error);
  }
}

// POST /api/phone-calls/campaigns { name, leads, hoursStart?, hoursEnd?, weekdays?, gapMinutes?, maxAttempts?, retryAfterMinutes? }
export async function POST(request: NextRequest) {
  try {
    const ctx = await requireCrmMutationContext(request);
    const body = (await readCrmJson(request)) as Partial<CampaignInput> | null;
    if (!body || typeof body.name !== "string") throw new CallApiError(400, "Name the campaign");
    const input: CampaignInput = {
      name: body.name,
      leads: typeof body.leads === "string" ? body.leads : "",
      hoursStart: typeof body.hoursStart === "string" ? body.hoursStart : undefined,
      hoursEnd: typeof body.hoursEnd === "string" ? body.hoursEnd : undefined,
      weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(Number) : undefined,
      gapMinutes: typeof body.gapMinutes === "number" ? body.gapMinutes : undefined,
      maxAttempts: typeof body.maxAttempts === "number" ? body.maxAttempts : undefined,
      retryAfterMinutes: typeof body.retryAfterMinutes === "number" ? body.retryAfterMinutes : undefined,
      voiceId: typeof body.voiceId === "string" ? body.voiceId : null,
    };
    return await runInOrganization(ctx.organizationId, async () => Response.json(await createPhoneCampaign(input, ctx.userId), { status: 201 }));
  } catch (error) {
    return callApiErrorResponse(error);
  }
}
