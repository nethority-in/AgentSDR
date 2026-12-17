import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import { CompanyDomainTakenError, getCompany, updateCompanyDetails } from "@/lib/leads/records";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function run(req: NextRequest, fn: () => Promise<NextResponse>) {
  try {
    return await withOrgContext(req, fn);
  } catch (error) {
    const auth = authContextErrorResponse(error);
    if (auth) return auth;
    throw error;
  }
}

const notFound = () => NextResponse.json({ error: "Company not found" }, { status: 404 });
const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isId(id)) return notFound();
  return run(req, async () => {
    const company = await getCompany(id);
    return company ? NextResponse.json({ company }) : notFound();
  });
}

/** Edit a company: { name?, domain?, linkedinUrl? }. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!isId(id)) return notFound();
  const body = await req.clone().json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "JSON body is required" }, { status: 400 });
  const text = (value: unknown) => (typeof value === "string" ? value : value === null ? null : undefined);
  return run(req, async () => {
    try {
      const company = await updateCompanyDetails(id, {
        name: text(body.name),
        linkedinUrl: text(body.linkedinUrl),
        domain: typeof body.domain === "string" ? body.domain : undefined,
      });
      return company ? NextResponse.json({ company }) : notFound();
    } catch (error) {
      if (error instanceof CompanyDomainTakenError) return NextResponse.json({ error: error.message }, { status: 409 });
      return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save company" }, { status: 400 });
    }
  });
}
