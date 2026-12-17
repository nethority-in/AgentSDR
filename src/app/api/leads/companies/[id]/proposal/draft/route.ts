import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import { draftProposalFromWebsite } from "@/lib/proposals/draft.server";

export const dynamic = "force-dynamic";
// Reading a few pages and one model call.
export const maxDuration = 120;

/** Read the company's public site and write a first draft into its (unpublished) proposal. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    return await withOrgContext(req, async (ctx) => {
      const result = await draftProposalFromWebsite(id, {
        userId: ctx.userId,
        organizationName: ctx.organizationName,
        sender: { name: ctx.userName, email: ctx.userEmail, role: "" },
      });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ content: result.proposal.content, pagesRead: result.pagesRead, unreadable: result.unreadable });
    });
  } catch (error) {
    const auth = authContextErrorResponse(error);
    if (auth) return auth;
    throw error;
  }
}
