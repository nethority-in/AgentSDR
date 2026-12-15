/**
 * AI phone calls to ordinary phone numbers (Settings → Phone calling, sidebar
 * "Phone calls"). Matches src/lib/phoneCalls/schema.ts and
 * src/lib/tenancy/registry.ts.
 *
 * Run with:  bun run scripts/create-phone-calls.ts
 *
 * - phone_calls: one row per call placed through ElevenLabs Agents.
 * - phone_call_settings: one row per organization (number to call from,
 *   agent name, opening line, extra instructions).
 *
 * Additive and re-runnable: every statement is guarded.
 */
import { Client } from "pg";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS phone_calls (
     organization_id uuid NOT NULL REFERENCES organizations(id),
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     to_number text NOT NULL,
     contact_name text,
     from_phone_number_id text NOT NULL,
     from_number text,
     status text NOT NULL DEFAULT 'queued',
     conversation_id text,
     call_sid text,
     duration_secs integer,
     summary text,
     transcript jsonb,
     error text,
     created_by uuid REFERENCES users(id) ON DELETE SET NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS phone_calls_organization_created_idx ON phone_calls (organization_id, created_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS phone_calls_conversation_uq ON phone_calls (conversation_id)`,
  `CREATE TABLE IF NOT EXISTS phone_call_settings (
     organization_id uuid PRIMARY KEY REFERENCES organizations(id),
     phone_number_id text,
     phone_number text,
     agent_name text,
     opening_line text,
     instructions text,
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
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
      SELECT 'phone_calls' AS what, to_regclass('public.phone_calls') IS NOT NULL AS present
      UNION ALL
      SELECT 'phone_call_settings', to_regclass('public.phone_call_settings') IS NOT NULL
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
