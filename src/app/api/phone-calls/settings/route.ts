import type { NextRequest } from "next/server";
import { requirePermission, withOrgContext } from "@/lib/auth/context";
import { callApiErrorResponse, CallApiError } from "@/lib/calls/sessions";
import { readCrmJson } from "@/lib/crm/categories";
import { requireCrmMutationContext } from "@/lib/crm/http";
import { isPlatformConnected } from "@/lib/platform/credentials";
import { getPhoneCallSettings, listElevenLabsPhoneNumbers, listElevenLabsVoices, savePhoneCallSettings } from "@/lib/phoneCalls/phoneCalls.server";
import { runInOrganization } from "@/lib/tenancy/scope";

// GET /api/phone-calls/settings — { connected, settings, numbers }: ElevenLabs' numbers are read live.
export async function GET(request: NextRequest) {
  try {
    return await withOrgContext(request, async () => {
      const connected = await isPlatformConnected("elevenlabs");
      const settings = await getPhoneCallSettings();
      let numbers: Awaited<ReturnType<typeof listElevenLabsPhoneNumbers>> = [];
      let numbersError: string | null = null;
      let voices: Awaited<ReturnType<typeof listElevenLabsVoices>> = [];
      if (connected) {
        try {
          voices = await listElevenLabsVoices();
        } catch {
          voices = [];
        }
        try {
          numbers = await listElevenLabsPhoneNumbers();
        } catch (error) {
          numbersError = error instanceof Error ? error.message : "Could not read the numbers from ElevenLabs";
        }
      }
      return Response.json({ connected, settings, numbers, numbersError, voices });
    });
  } catch (error) {
    return callApiErrorResponse(error);
  }
}

// PUT /api/phone-calls/settings { phoneNumberId, agentName, openingLine, instructions, voiceId, transferNumber } — owners and admins.
export async function PUT(request: NextRequest) {
  try {
    const ctx = await requireCrmMutationContext(request);
    requirePermission(ctx, { integrations: ["manage"] });
    const body = (await readCrmJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new CallApiError(400, "Invalid request body");
    const text = (value: unknown) => (typeof value === "string" ? value : null);
    const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : undefined);
    return await runInOrganization(ctx.organizationId, async () =>
      Response.json({
        settings: await savePhoneCallSettings({
          phoneNumberId: text(body.phoneNumberId),
          agentName: text(body.agentName),
          openingLine: text(body.openingLine),
          instructions: text(body.instructions),
          voiceId: text(body.voiceId),
          transferNumber: text(body.transferNumber),
          callbackDelayMinutes: count(body.callbackDelayMinutes),
          callbackMaxAttempts: count(body.callbackMaxAttempts),
          callbackHoursStart: text(body.callbackHoursStart) ?? undefined,
          callbackHoursEnd: text(body.callbackHoursEnd) ?? undefined,
          callbackWeekdays: Array.isArray(body.callbackWeekdays) ? body.callbackWeekdays.map(Number) : undefined,
        }),
      }),
    );
  } catch (error) {
    return callApiErrorResponse(error);
  }
}
