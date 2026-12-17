/**
 * Company proposals: one personalized page per company, public at /for/<slug>
 * (src/lib/proposals/). Matches src/lib/proposals/schema.ts and
 * src/lib/tenancy/registry.ts.
 *
 * Run with:  bun run scripts/add-company-proposals.ts
 *
 * Additive and re-runnable: every statement is guarded.
 */
import { Client } from "pg";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS company_proposals (
     organization_id uuid NOT NULL REFERENCES organizations(id),
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
     slug text NOT NULL,
     status text NOT NULL DEFAULT 'draft',
     content jsonb NOT NULL,
     sender_name text NOT NULL DEFAULT '',
     sender_email text NOT NULL DEFAULT '',
     sender_role text NOT NULL DEFAULT '',
     view_count integer NOT NULL DEFAULT 0,
     last_viewed_at timestamptz,
     published_at timestamptz,
     created_by uuid,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS company_proposals_slug_uq ON company_proposals (slug)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS company_proposals_org_company_uq ON company_proposals (organization_id, company_id)`,
  `CREATE INDEX IF NOT EXISTS company_proposals_organization_idx ON company_proposals (organization_id)`,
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
    const { rows } = await client.query(`SELECT to_regclass('public.company_proposals') IS NOT NULL AS present`);
    console.log(rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
