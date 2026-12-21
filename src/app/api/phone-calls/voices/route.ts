import type { NextRequest } from "next/server";
import { withOrgContext } from "@/lib/auth/context";
import { callApiErrorResponse } from "@/lib/calls/sessions";
import { isPlatformConnected } from "@/lib/platform/credentials";
import { listElevenLabsVoices } from "@/lib/phoneCalls/phoneCalls.server";

// GET /api/phone-calls/voices — the voices in the connected ElevenLabs account, each with a sample to listen to.
export async function GET(request: NextRequest) {
  try {
    return await withOrgContext(request, async () => {
      if (!(await isPlatformConnected("elevenlabs"))) return Response.json({ voices: [] });
      try {
        return Response.json({ voices: await listElevenLabsVoices() });
      } catch (error) {
        return Response.json({ voices: [], error: error instanceof Error ? error.message : "Could not read the voices from ElevenLabs" });
      }
    });
  } catch (error) {
    return callApiErrorResponse(error);
  }
}
