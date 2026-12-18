import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import { parseProposalContent, type ProposalSender } from "@/lib/proposals/contract";
import { deleteDraftProposal, ensureProposalForCompany, getProposalForCompany, replaceSlug, saveProposal, setProposalStatus, type ProposalRow } from "@/lib/proposals/proposals.server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

async function run(req: NextRequest, fn: (ctx: { userId: string; userName: string; userEmail: string }) => Promise<NextResponse>) {
  try {
    return await withOrgContext(req, fn);
  } catch (error) {
    const auth = authContextErrorResponse(error);
    if (auth) return auth;
    throw error;
  }
}

function view(row: ProposalRow) {
  return {
    id: row.id,
    slug: row.slug,
    status: row.status,
    content: row.content,
    sender: { name: row.senderName, email: row.senderEmail, role: row.senderRole },
    viewCount: row.viewCount,
    lastViewedAt: row.lastViewedAt,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

const clip = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function parseSender(raw: unknown): ProposalSender | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as Record<string, unknown>;
  const email = clip(input.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { name: clip(input.name, 100), email, role: clip(input.role, 100) };
}

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isId(id)) return notFound();
  return run(req, async () => {
    const row = await getProposalForCompany(id);
    return NextResponse.json({ proposal: row ? view(row) : null });
  });
}

/** Start the company's proposal from the template (the signed-in person is the sender). */
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isId(id)) return notFound();
  return run(req, async (ctx) => {
    // 200 = it was already there (keep it, never draft again); 201 = new, so the caller drafts it once.
    const before = await getProposalForCompany(id);
    if (before) return NextResponse.json({ proposal: view(before) });
    const row = await ensureProposalForCompany(id, ctx.userId, { name: ctx.userName, email: ctx.userEmail, role: "" });
    return row ? NextResponse.json({ proposal: view(row) }, { status: 201 }) : notFound();
  });
}

/** { content?, sender?, status?: "draft" | "published", newLink?: true } */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isId(id)) return notFound();
  const body = await req.clone().json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "JSON body is required" }, { status: 400 });
  return run(req, async () => {
    const existing = await getProposalForCompany(id);
    if (!existing) return notFound();
    let content;
    if (body.content !== undefined) {
      const parsed = parseProposalContent(body.content);
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
      content = parsed.content;
    }
    let sender;
    if (body.sender !== undefined) {
      sender = parseSender(body.sender) ?? undefined;
      if (!sender) return NextResponse.json({ error: "Enter a valid sender email" }, { status: 400 });
    }
    if (content || sender) await saveProposal(id, { content, sender });
    if (body.newLink === true) await replaceSlug(id);
    if (body.status === "published" || body.status === "draft") {
      const result = await setProposalStatus(id, body.status);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const row = await getProposalForCompany(id);
    return row ? NextResponse.json({ proposal: view(row) }) : notFound();
  });
}

/** Remove the company's unpublished proposal, so it can be created again from scratch. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isId(id)) return notFound();
  return run(req, async () => {
    const result = await deleteDraftProposal(id);
    return result.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: result.error }, { status: result.status });
  });
}
