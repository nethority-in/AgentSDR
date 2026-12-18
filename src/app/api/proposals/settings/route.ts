import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, requirePermission, withOrgContext } from "@/lib/auth/context";
import { getProposalSettings, saveProposalSettings } from "@/lib/proposals/settings.server";

export const dynamic = "force-dynamic";

/** Our side of every proposal (Settings → Proposal content). Anyone in the organization reads; owners and admins save. */
export async function GET(req: NextRequest) {
  try {
    return await withOrgContext(req, async () => NextResponse.json({ settings: await getProposalSettings() }));
  } catch (error) {
    const auth = authContextErrorResponse(error);
    if (auth) return auth;
    throw error;
  }
}

export async function PUT(req: NextRequest) {
  const body = await req.clone().json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "JSON body is required" }, { status: 400 });
  try {
    return await withOrgContext(req, async (ctx) => {
      requirePermission(ctx, { integrations: ["manage"] });
      return NextResponse.json({ settings: await saveProposalSettings(body) });
    });
  } catch (error) {
    const auth = authContextErrorResponse(error);
    if (auth) return auth;
    throw error;
  }
}
