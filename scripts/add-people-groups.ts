/**
 * People groups: named lists of people, so a campaign of any channel can take a
 * whole group instead of re-importing or searching person by person.
 * Matches src/lib/leads/schema.ts (peopleGroups, peopleGroupMembers) and
 * src/lib/tenancy/registry.ts.
 *
 * Run with:  bun run scripts/add-people-groups.ts
 *
 * Additive and re-runnable: every statement is guarded. Like the other lead
 * tables these are hand-maintained and not in OWNED_TABLES.
 */
import { Client } from "pg";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS people_groups (
     organization_id uuid NOT NULL REFERENCES organizations(id),
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name text NOT NULL,
     created_by uuid,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS people_groups_org_name_uq ON people_groups (organization_id, lower(name))`,
  `CREATE TABLE IF NOT EXISTS people_group_members (
     organization_id uuid NOT NULL REFERENCES organizations(id),
     group_id uuid NOT NULL REFERENCES people_groups(id) ON DELETE CASCADE,
     person_id uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
     added_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (group_id, person_id)
   )`,
  `CREATE INDEX IF NOT EXISTS people_group_members_person_idx ON people_group_members (person_id)`,
  `CREATE INDEX IF NOT EXISTS people_group_members_org_idx ON people_group_members (organization_id)`,
];

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set, check .env.local");
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "disable" ? false : { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    await client.query("SET lock_timeout = '5s'");
    for (const statement of STATEMENTS) await client.query(statement);
    const { rows } = await client.query(`SELECT to_regclass('public.people_groups') IS NOT NULL AS groups, to_regclass('public.people_group_members') IS NOT NULL AS members`);
    console.log(rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
