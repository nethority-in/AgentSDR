import type { NextRequest } from "next/server";
import { requirePermission, withOrgContext } from "@/lib/auth/context";
import { callApiErrorResponse, CallApiError } from "@/lib/calls/sessions";
import { readCrmJson } from "@/lib/crm/categories";
import { requireCrmMutationContext } from "@/lib/crm/http";
import { isMeetingProviderKey, MEETING_PROVIDERS, type MeetingLinkSettings } from "@/lib/meetingProviders/contract";
import { connectedProviders, getMeetingLinkSettings, saveMeetingLinkSettings } from "@/lib/meetingProviders/providers.server";
import { isPlatformConnected } from "@/lib/platform/credentials";
import { runInOrganization } from "@/lib/tenancy/scope";

/** Which meeting provider makes the meetings (Google Meet, Zoom, Teams) and when they can be booked. */

// GET — { settings, connected: { google_meet, zoom, teams }, googleWorkspace }
export async function GET(request: NextRequest) {
  try {
    return await withOrgContext(request, async () => {
      const settings = await getMeetingLinkSettings();
      const hosts = await connectedProviders(settings);
      return Response.json({
        settings,
        connected: Object.fromEntries(MEETING_PROVIDERS.map((provider) => [provider, hosts.some((host) => host.provider === provider)])),
        googleWorkspace: await isPlatformConnected("google"),
      });
    });
  } catch (error) {
    return callApiErrorResponse(error);
  }
}

// PUT — owners and admins; any subset of the settings.
export async function PUT(request: NextRequest) {
  try {
    const ctx = await requireCrmMutationContext(request);
    requirePermission(ctx, { integrations: ["manage"] });
    const body = (await readCrmJson(request)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new CallApiError(400, "Invalid request body");
    const input: Partial<MeetingLinkSettings> = {};
    if (Array.isArray(body.providers)) input.providers = body.providers.filter(isMeetingProviderKey);
    if (typeof body.googleHostEmail === "string" || body.googleHostEmail === null) input.googleHostEmail = body.googleHostEmail as string | null;
    if (typeof body.hoursStart === "string") input.hoursStart = body.hoursStart;
    if (typeof body.hoursEnd === "string") input.hoursEnd = body.hoursEnd;
    if (Array.isArray(body.weekdays)) input.weekdays = body.weekdays.map(Number);
    if (typeof body.meetingMinutes === "number") input.meetingMinutes = body.meetingMinutes;
    return await runInOrganization(ctx.organizationId, async () => {
      try {
        return Response.json({ settings: await saveMeetingLinkSettings(input) });
      } catch (error) {
        throw new CallApiError(400, error instanceof Error ? error.message : "Could not save");
      }
    });
  } catch (error) {
    return callApiErrorResponse(error);
  }
}
