/**
 * AI phone calls: the follow-up when the sales team was busy
 * (src/lib/phoneCalls/callbacks.server.ts). Matches src/lib/phoneCalls/schema.ts
 * and src/lib/tenancy/registry.ts.
 *
 * Run with:  bun run scripts/add-phone-call-callbacks.ts
 *
 * - phone_call_callbacks: one per call whose hand-off failed, waiting for a person
 *   to approve; once approved the AI calls back at `due_at`.
 * - phone_call_settings: the follow-up rules (delay, tries, hours, days).
 * - phone_calls.callback_id: the call-back a call was placed for.
 * - phone_call_callbacks.person_id / crm_record_id / crm_task_id: the CRM person, record
 *   and Action required task of the follow-up (crmFollowUp.server.ts).
 *
 * Additive and re-runnable: every statement is guarded.
 */
import { Client } from "pg";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS phone_call_callbacks (
     organization_id uuid NOT NULL REFERENCES organizations(id),
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     phone text NOT NULL,
     name text,
     source_call_id uuid NOT NULL,
     status text NOT NULL DEFAULT 'pending',
     due_at timestamptz,
     attempts integer NOT NULL DEFAULT 0,
     last_call_id uuid,
     summary text,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS phone_call_callbacks_source_uq ON phone_call_callbacks (source_call_id)`,
  `CREATE INDEX IF NOT EXISTS phone_call_callbacks_organization_idx ON phone_call_callbacks (organization_id, status, due_at)`,
  `ALTER TABLE phone_call_settings ADD COLUMN IF NOT EXISTS callback_delay_minutes integer NOT NULL DEFAULT 15`,
  `ALTER TABLE phone_call_settings ADD COLUMN IF NOT EXISTS callback_max_attempts integer NOT NULL DEFAULT 2`,
  `ALTER TABLE phone_call_settings ADD COLUMN IF NOT EXISTS callback_hours_start text NOT NULL DEFAULT '10:00'`,
  `ALTER TABLE phone_call_settings ADD COLUMN IF NOT EXISTS callback_hours_end text NOT NULL DEFAULT '18:00'`,
  `ALTER TABLE phone_call_settings ADD COLUMN IF NOT EXISTS callback_weekdays integer[] NOT NULL DEFAULT '{1,2,3,4,5}'`,
  `ALTER TABLE phone_calls ADD COLUMN IF NOT EXISTS callback_id uuid`,
  // The CRM person, record and Action required task made for the follow-up.
  `ALTER TABLE phone_call_callbacks ADD COLUMN IF NOT EXISTS person_id uuid`,
  `ALTER TABLE phone_call_callbacks ADD COLUMN IF NOT EXISTS crm_record_id uuid`,
  `ALTER TABLE phone_call_callbacks ADD COLUMN IF NOT EXISTS crm_task_id uuid`,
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
    const { rows } = await client.query<{ what: string; present: boolean }>(`
      SELECT 'phone_call_callbacks' AS what, to_regclass('public.phone_call_callbacks') IS NOT NULL AS present
      UNION ALL SELECT 'phone_call_settings.callback_delay_minutes', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'phone_call_settings' AND column_name = 'callback_delay_minutes')
      UNION ALL SELECT 'phone_calls.callback_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'phone_calls' AND column_name = 'callback_id')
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
