import type { NextRequest } from "next/server";
import { withOrgContext } from "@/lib/auth/context";
import { callApiErrorResponse } from "@/lib/calls/sessions";
import { listCallbacks } from "@/lib/phoneCalls/callbacks.server";

/** Follow-ups after a hand-off to the sales team failed (src/lib/phoneCalls/callbacks.server.ts). */

// GET /api/phone-calls/callbacks — the organization's follow-ups, newest first.
export async function GET(request: NextRequest) {
  try {
    return await withOrgContext(request, async () => Response.json({ callbacks: await listCallbacks() }));
  } catch (error) {
    return callApiErrorResponse(error);
  }
}
