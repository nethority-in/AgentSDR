import type { NextRequest } from "next/server";
import { withOrgContext } from "@/lib/auth/context";
import { callApiErrorResponse, CallApiError } from "@/lib/calls/sessions";
import { readCrmJson } from "@/lib/crm/categories";
import { requireCrmMutationContext } from "@/lib/crm/http";
import { addPhoneCampaignLeads, getPhoneCampaign, setPhoneCampaignStatus } from "@/lib/phoneCalls/campaigns.server";
import { runInOrganization } from "@/lib/tenancy/scope";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/phone-calls/campaigns/:id — the campaign, its counts and its numbers.
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!UUID.test(id)) throw new CallApiError(404, "Campaign not found");
    return await withOrgContext(request, async () => Response.json(await getPhoneCampaign(id)));
  } catch (error) {
    return callApiErrorResponse(error);
  }
}

// PATCH /api/phone-calls/campaigns/:id { action: "start" | "pause" } or { addLeads: "<one number per line>" }
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!UUID.test(id)) throw new CallApiError(404, "Campaign not found");
    const ctx = await requireCrmMutationContext(request);
    const body = (await readCrmJson(request)) as { action?: unknown; addLeads?: unknown } | null;
    return await runInOrganization(ctx.organizationId, async () => {
      if (typeof body?.addLeads === "string") return Response.json({ imported: await addPhoneCampaignLeads(id, body.addLeads) });
      if (body?.action === "start" || body?.action === "pause") return Response.json({ campaign: await setPhoneCampaignStatus(id, body.action) });
      throw new CallApiError(400, "Send an action (start or pause) or numbers to add");
    });
  } catch (error) {
    return callApiErrorResponse(error);
  }
}
