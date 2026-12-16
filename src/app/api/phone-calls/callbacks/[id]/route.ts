import type { NextRequest } from "next/server";
import { callApiErrorResponse, CallApiError } from "@/lib/calls/sessions";
import { readCrmJson } from "@/lib/crm/categories";
import { requireCrmMutationContext } from "@/lib/crm/http";
import { approveCallback, declineCallback } from "@/lib/phoneCalls/callbacks.server";
import { runInOrganization } from "@/lib/tenancy/scope";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// PATCH /api/phone-calls/callbacks/:id { action: "approve", at?: ISO time } or { action: "decline" }
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!UUID.test(id)) throw new CallApiError(404, "Follow-up not found");
    const ctx = await requireCrmMutationContext(request);
    const body = (await readCrmJson(request)) as { action?: unknown; at?: unknown } | null;
    return await runInOrganization(ctx.organizationId, async () => {
      if (body?.action === "approve") {
        let at: Date | null = null;
        if (typeof body.at === "string" && body.at) {
          at = new Date(body.at);
          if (Number.isNaN(at.getTime())) throw new CallApiError(400, "That time is not valid");
        }
        return Response.json({ callback: await approveCallback(id, at) });
      }
      if (body?.action === "decline") return Response.json({ callback: await declineCallback(id) });
      throw new CallApiError(400, "Send an action: approve or decline");
    });
  } catch (error) {
    return callApiErrorResponse(error);
  }
}
