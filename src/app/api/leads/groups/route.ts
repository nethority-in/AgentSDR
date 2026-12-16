import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import { cleanGroupName, findOrCreateGroup, listGroups } from "@/lib/leads/groups.server";

export const dynamic = "force-dynamic";

function handle(fn: (ctx: { userId: string }) => Promise<NextResponse>) {
  return async (req: NextRequest) => {
    try {
      return await withOrgContext(req, (ctx) => fn(ctx));
    } catch (error) {
      const auth = authContextErrorResponse(error);
      if (auth) return auth;
      throw error;
    }
  };
}

export const GET = handle(async () => NextResponse.json({ groups: await listGroups() }));

export async function POST(req: NextRequest) {
  const body = await req.clone().json().catch(() => null);
  const name = cleanGroupName(body?.name);
  if (!name) return NextResponse.json({ error: "Give the group a name (up to 80 characters)" }, { status: 400 });
  return handle(async (ctx) => {
    const group = await findOrCreateGroup(name, ctx.userId);
    return NextResponse.json({ group: { id: group.id, name: group.name } });
  })(req);
}
