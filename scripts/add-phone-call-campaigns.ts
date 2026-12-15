/**
 * AI phone call campaigns: a list of numbers the AI calls one after another
 * (src/lib/phoneCalls/campaigns.server.ts). Matches src/lib/phoneCalls/schema.ts
 * and src/lib/tenancy/registry.ts.
 *
 * Run with:  bun run scripts/add-phone-call-campaigns.ts
 *
 * - phone_call_campaigns: one per campaign (calling hours, gap, attempts).
 * - phone_call_campaign_leads: one per number, unique per campaign.
 * - phone_calls gains campaign_id / campaign_lead_id.
 *
 * Additive and re-runnable: every statement is guarded.
 */
import { Client } from "pg";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS phone_call_campaigns (
     organization_id uuid NOT NULL REFERENCES organizations(id),
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name text NOT NULL,
     status text NOT NULL DEFAULT 'draft',
     hours_start text NOT NULL DEFAULT '10:00',
     hours_end text NOT NULL DEFAULT '18:00',
     weekdays integer[] NOT NULL DEFAULT '{1,2,3,4,5}',
     gap_minutes integer NOT NULL DEFAULT 5,
     max_attempts integer NOT NULL DEFAULT 2,
     retry_after_minutes integer NOT NULL DEFAULT 180,
     created_by uuid REFERENCES users(id) ON DELETE SET NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS phone_call_campaigns_organization_idx ON phone_call_campaigns (organization_id, status)`,
  `CREATE TABLE IF NOT EXISTS phone_call_campaign_leads (
     organization_id uuid NOT NULL REFERENCES organizations(id),
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     campaign_id uuid NOT NULL REFERENCES phone_call_campaigns(id) ON DELETE CASCADE,
     phone text NOT NULL,
     name text,
     status text NOT NULL DEFAULT 'pending',
     attempts integer NOT NULL DEFAULT 0,
     next_attempt_at timestamptz,
     last_call_id uuid,
     summary text,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS phone_call_campaign_leads_phone_uq ON phone_call_campaign_leads (campaign_id, phone)`,
  `CREATE INDEX IF NOT EXISTS phone_call_campaign_leads_due_idx ON phone_call_campaign_leads (campaign_id, status, next_attempt_at)`,
  `ALTER TABLE phone_calls ADD COLUMN IF NOT EXISTS campaign_id uuid`,
  `ALTER TABLE phone_calls ADD COLUMN IF NOT EXISTS campaign_lead_id uuid`,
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
    await client.query("SET statement_timeout = '2min'");
    for (const statement of STATEMENTS) await client.query(statement);
    const { rows } = await client.query<{ what: string; present: boolean }>(`
      SELECT 'phone_call_campaigns' AS what, to_regclass('public.phone_call_campaigns') IS NOT NULL AS present
      UNION ALL SELECT 'phone_call_campaign_leads', to_regclass('public.phone_call_campaign_leads') IS NOT NULL
      UNION ALL SELECT 'phone_calls.campaign_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'phone_calls' AND column_name = 'campaign_id')
    `);
    for (const row of rows) console.log(`${row.what} ${row.present ? "present" : "MISSING"}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
