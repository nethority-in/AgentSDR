import { NextRequest, NextResponse } from "next/server";
import { acceptProposal } from "@/lib/proposals/proposals.server";

export const dynamic = "force-dynamic";

/** Public: the visitor of a published proposal types their name and accepts. Body: { name }. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const body = (await req.json().catch(() => ({}))) as { name?: unknown };
  const result = await acceptProposal(slug, body.name);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true });
}
