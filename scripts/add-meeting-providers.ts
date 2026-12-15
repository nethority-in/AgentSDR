/**
 * Meeting providers (Google Meet, Zoom, Microsoft Teams) beside Cal.com.
 * Matches src/lib/meetingProviders/schema.ts and the registry.
 *
 * Run with:  bun run scripts/add-meeting-providers.ts
 *
 * - meeting_link_settings: one row per organization (providers on and their
 *   order, the Google Meet host, bookable hours).
 * - crm_meetings_provider_chk now also allows the meetings those providers
 *   create: 'google_meet', 'zoom', 'teams'.
 *
 * Additive and re-runnable: every statement is guarded.
 */
import { Client } from "pg";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS meeting_link_settings (
     organization_id uuid PRIMARY KEY REFERENCES organizations(id),
     providers text[] NOT NULL DEFAULT '{}',
     google_host_email text,
     hours_start text NOT NULL DEFAULT '10:00',
     hours_end text NOT NULL DEFAULT '18:00',
     weekdays integer[] NOT NULL DEFAULT '{1,2,3,4,5}',
     meeting_minutes integer NOT NULL DEFAULT 30,
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `ALTER TABLE crm_meetings DROP CONSTRAINT IF EXISTS crm_meetings_provider_chk`,
  `ALTER TABLE crm_meetings ADD CONSTRAINT crm_meetings_provider_chk CHECK (provider IN ('calcom', 'google_calendar', 'fathom', 'google_meet', 'zoom', 'teams'))`,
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
    const { rows } = await client.query<{ present: boolean }>(`SELECT to_regclass('public.meeting_link_settings') IS NOT NULL AS present`);
    console.log(`meeting_link_settings ${rows[0]?.present ? "present" : "MISSING"}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
