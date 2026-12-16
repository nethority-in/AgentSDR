import { NextRequest, NextResponse } from "next/server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";
import {
  addPeopleToGroup,
  cleanGroupName,
  deleteGroup,
  findGroup,
  groupPersonIds,
  removePeopleFromGroup,
  renameGroup,
  type GroupChannel,
} from "@/lib/leads/groups.server";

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

const notFound = () => NextResponse.json({ error: "Group not found" }, { status: 404 });

/** The people of a group, as ids; `?channel=email|linkedin|whatsapp` keeps those the channel can reach. */
export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const channel = req.nextUrl.searchParams.get("channel");
  return run(req, async () => {
    const group = await findGroup(id);
    if (!group) return notFound();
    const personIds = await groupPersonIds(group.id, channel === "email" || channel === "linkedin" || channel === "whatsapp" ? (channel as GroupChannel) : undefined);
    return NextResponse.json({ group: { id: group.id, name: group.name }, personIds });
  });
}

/** Rename, or add / remove people: { name } | { addPersonIds } | { removePersonIds }. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const body = await req.clone().json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "JSON body is required" }, { status: 400 });
  const ids = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
  return run(req, async () => {
    const group = await findGroup(id);
    if (!group) return notFound();
    if (body.name !== undefined) {
      const name = cleanGroupName(body.name);
      if (!name) return NextResponse.json({ error: "Give the group a name (up to 80 characters)" }, { status: 400 });
      try {
        await renameGroup(group.id, name);
      } catch {
        return NextResponse.json({ error: "A group with that name already exists" }, { status: 409 });
      }
    }
    let added = 0;
    if (body.addPersonIds !== undefined) added = await addPeopleToGroup(group.id, ids(body.addPersonIds));
    if (body.removePersonIds !== undefined) await removePeopleFromGroup(group.id, ids(body.removePersonIds));
    return NextResponse.json({ ok: true, added });
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return run(req, async () => ((await deleteGroup(id)) ? NextResponse.json({ ok: true }) : notFound()));
}
