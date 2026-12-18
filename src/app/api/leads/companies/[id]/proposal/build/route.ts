import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import { buildProposalWithScript } from "@/lib/proposals/build.server";

export const dynamic = "force-dynamic";
// Reading a few pages and Google's speed test; no AI.
export const maxDuration = 120;

/** Create or reset the company's (unpublished) proposal with the script: their site's facts and our proposal settings, no AI. `{ keepLook?: boolean }` */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.clone().json().catch(() => ({}))) as { keepLook?: unknown };
  try {
    return await withOrgContext(req, async (ctx) => {
      const result = await buildProposalWithScript(id, { userId: ctx.userId, organizationName: ctx.organizationName, sender: { name: ctx.userName, email: ctx.userEmail, role: "" } }, { keepLook: body.keepLook === true });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ content: result.proposal.content, pagesRead: result.pagesRead, unreadable: result.unreadable });
    });
  } catch (error) {
    const auth = authContextErrorResponse(error);
    if (auth) return auth;
    throw error;
  }
}
