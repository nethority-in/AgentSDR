import { NextRequest, NextResponse } from "next/server";
import { upsertManualPerson, type ManualPersonInput } from "@/lib/leads/manualImport";
import { parseImportRows } from "@/lib/leads/importRows";
import { addPeopleToGroup, cleanGroupName, findGroup, findOrCreateGroup } from "@/lib/leads/groups.server";
import { authContextErrorResponse, withOrgContext } from "@/lib/auth/context";

export const dynamic = "force-dynamic";
const MAX_ROWS = 5000;

// The People import needs an Email or LinkedIn URL to identify a row; the
// Calling contacts import (src/app/api/calling/campaigns/[id]/contacts/import)
// shares parseImportRows but filters on phone instead — see that module.
function parseRows(buffer: ArrayBuffer): ManualPersonInput[] {
  return parseImportRows(buffer).filter((row) => row.email || row.linkedinUrl);
}

export async function POST(req: NextRequest) {
  try {
    return await withOrgContext(req, (ctx) => importPeople(req, ctx.userId));
  } catch (error) {
    const auth = authContextErrorResponse(error);
    if (auth) return auth;
    throw error;
  }
}

async function importPeople(req: NextRequest, userId: string) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "file is required" }, { status: 400 });
  // Optional: put everyone in the file into a group (an existing one, or a new name).
  const groupIdField = form?.get("groupId");
  const newGroupField = form?.get("newGroupName");
  let group: { id: string; name: string } | null = null;
  if (typeof groupIdField === "string" && groupIdField) {
    group = await findGroup(groupIdField);
    if (!group) return NextResponse.json({ error: "Group not found" }, { status: 404 });
  } else if (typeof newGroupField === "string" && newGroupField.trim()) {
    const name = cleanGroupName(newGroupField);
    if (!name) return NextResponse.json({ error: "Group name must be 1-80 characters" }, { status: 400 });
    group = await findOrCreateGroup(name, userId);
  }
  let rows: ManualPersonInput[];
  try {
    rows = parseRows(await file.arrayBuffer());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to parse file" }, { status: 400 });
  }
  if (!rows.length) return NextResponse.json({ error: "No rows with an Email or LinkedIn URL were found" }, { status: 400 });
  if (rows.length > MAX_ROWS) return NextResponse.json({ error: `Too many rows (max ${MAX_ROWS})` }, { status: 400 });

  let created = 0;
  let updated = 0;
  const personIds: string[] = [];
  const failed: Array<{ row: number; identity: string; error: string }> = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    try {
      const result = await upsertManualPerson(row);
      personIds.push(result.personId);
      if (result.created) created += 1;
      else updated += 1;
    } catch (error) {
      failed.push({
        row: index + 2,
        identity: row.email ?? row.linkedinUrl ?? "unknown",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  if (group && personIds.length) await addPeopleToGroup(group.id, personIds);
  return NextResponse.json({ total: rows.length, created, updated, failed, group: group ? { id: group.id, name: group.name, people: personIds.length } : null });
}
