import "server-only";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import { people, peopleGroupMembers, peopleGroups } from "./schema";

export type PeopleGroup = { id: string; name: string; people: number; createdAt: Date };

export const GROUP_NAME_MAX = 80;

export function cleanGroupName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name && name.length <= GROUP_NAME_MAX ? name : null;
}

export async function listGroups(): Promise<PeopleGroup[]> {
  const rows = await db
    .select({ id: peopleGroups.id, name: peopleGroups.name, createdAt: peopleGroups.createdAt, people: count(peopleGroupMembers.personId) })
    .from(peopleGroups)
    .leftJoin(peopleGroupMembers, eq(peopleGroupMembers.groupId, peopleGroups.id))
    .where(inOrg(peopleGroups))
    .groupBy(peopleGroups.id)
    .orderBy(asc(sql`lower(${peopleGroups.name})`));
  return rows;
}

export async function findGroup(id: string) {
  const [group] = await db.select().from(peopleGroups).where(and(inOrg(peopleGroups), eq(peopleGroups.id, id))).limit(1);
  return group ?? null;
}

/** The group with this name (case-insensitive), made if it does not exist. */
export async function findOrCreateGroup(name: string, createdBy: string | null) {
  const organizationId = currentOrganizationId();
  const [existing] = await db
    .select()
    .from(peopleGroups)
    .where(and(inOrg(peopleGroups), sql`lower(${peopleGroups.name}) = lower(${name})`))
    .limit(1);
  if (existing) return existing;
  const [created] = await db
    .insert(peopleGroups)
    .values({ organizationId, name, createdBy })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  const [raced] = await db
    .select()
    .from(peopleGroups)
    .where(and(inOrg(peopleGroups), sql`lower(${peopleGroups.name}) = lower(${name})`))
    .limit(1);
  return raced;
}

export async function renameGroup(id: string, name: string) {
  const [row] = await db.update(peopleGroups).set({ name }).where(and(inOrg(peopleGroups), eq(peopleGroups.id, id))).returning();
  return row ?? null;
}

export async function deleteGroup(id: string) {
  const rows = await db.delete(peopleGroups).where(and(inOrg(peopleGroups), eq(peopleGroups.id, id))).returning({ id: peopleGroups.id });
  return rows.length > 0;
}

const CHUNK = 2000;

/** Adds people of this organization to a group; returns how many were new to it. */
export async function addPeopleToGroup(groupId: string, personIds: string[]): Promise<number> {
  const organizationId = currentOrganizationId();
  const ids = [...new Set(personIds)];
  let added = 0;
  for (let index = 0; index < ids.length; index += CHUNK) {
    const chunk = ids.slice(index, index + CHUNK);
    const valid = await db.select({ id: people.id }).from(people).where(and(inOrg(people), inArray(people.id, chunk)));
    if (!valid.length) continue;
    const inserted = await db
      .insert(peopleGroupMembers)
      .values(valid.map((row) => ({ organizationId, groupId, personId: row.id })))
      .onConflictDoNothing()
      .returning({ personId: peopleGroupMembers.personId });
    added += inserted.length;
  }
  return added;
}

export async function removePeopleFromGroup(groupId: string, personIds: string[]) {
  if (!personIds.length) return;
  await db
    .delete(peopleGroupMembers)
    .where(and(inOrg(peopleGroupMembers), eq(peopleGroupMembers.groupId, groupId), inArray(peopleGroupMembers.personId, personIds)));
}

export type GroupChannel = "email" | "linkedin" | "whatsapp";

/** Ids of a group's people who can be reached on the channel (an email, a LinkedIn profile or a phone). */
export async function groupPersonIds(groupId: string, channel?: GroupChannel): Promise<string[]> {
  const reachable =
    channel === "email" ? sql`${people.email} is not null`
    : channel === "linkedin" ? sql`${people.linkedinUrl} is not null`
    : channel === "whatsapp" ? sql`${people.phone} is not null`
    : undefined;
  const rows = await db
    .select({ id: people.id })
    .from(peopleGroupMembers)
    .innerJoin(people, eq(people.id, peopleGroupMembers.personId))
    .where(and(inOrg(peopleGroupMembers), inOrg(people), eq(peopleGroupMembers.groupId, groupId), reachable))
    .orderBy(asc(people.id));
  return rows.map((row) => row.id);
}
