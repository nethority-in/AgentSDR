/**
 * AI phone calls: the voice the agent speaks with, and a sales-team number it
 * can hand a call to (src/lib/phoneCalls/phoneCalls.server.ts). Matches
 * src/lib/phoneCalls/schema.ts.
 *
 * Run with:  bun run scripts/add-phone-call-voice-transfer.ts
 *
 * - phone_call_settings.voice_id: an ElevenLabs voice from the account (null = the default).
 * - phone_call_settings.transfer_number: E.164 number of the sales team (null = no hand-off).
 * - phone_calls.transfer_status: 'transferred' | 'failed' | null, read from the conversation.
 *
 * Additive and re-runnable: every statement is guarded.
 */
import { Client } from "pg";

const STATEMENTS = [
  `ALTER TABLE phone_call_settings ADD COLUMN IF NOT EXISTS voice_id text`,
  `ALTER TABLE phone_call_settings ADD COLUMN IF NOT EXISTS transfer_number text`,
  `ALTER TABLE phone_calls ADD COLUMN IF NOT EXISTS transfer_status text`,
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
      SELECT 'phone_call_settings.voice_id' AS what, EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'phone_call_settings' AND column_name = 'voice_id') AS present
      UNION ALL SELECT 'phone_call_settings.transfer_number', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'phone_call_settings' AND column_name = 'transfer_number')
      UNION ALL SELECT 'phone_calls.transfer_status', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'phone_calls' AND column_name = 'transfer_status')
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
