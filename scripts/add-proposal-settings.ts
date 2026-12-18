/**
 * Proposal content (our side of every proposal, per organization) and the
 * "accepted" mark on a proposal. Matches src/lib/proposals/schema.ts and
 * src/lib/tenancy/registry.ts.
 *
 * Run with:  bun run scripts/add-proposal-settings.ts
 *
 * Additive and re-runnable: every statement is guarded.
 */
import { Client } from "pg";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS proposal_settings (
     organization_id uuid PRIMARY KEY REFERENCES organizations(id),
     content jsonb NOT NULL DEFAULT '{}'::jsonb,
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `ALTER TABLE company_proposals ADD COLUMN IF NOT EXISTS accepted_at timestamptz`,
  `ALTER TABLE company_proposals ADD COLUMN IF NOT EXISTS accepted_name text`,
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
    const { rows } = await client.query(`SELECT to_regclass('public.proposal_settings') IS NOT NULL AS present`);
    console.log(rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
