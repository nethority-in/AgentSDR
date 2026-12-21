/**
 * A phone call campaign picks its own ElevenLabs voice (phone_call_campaigns.voice_id;
 * null = the default). Matches src/lib/phoneCalls/schema.ts.
 *
 * Run with:  bun run scripts/add-phone-call-campaign-voice.ts
 * Additive and re-runnable.
 */
import { Client } from "pg";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set, check .env.local");
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "disable" ? false : { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    await client.query("ALTER TABLE phone_call_campaigns ADD COLUMN IF NOT EXISTS voice_id text");
    console.log("phone_call_campaigns.voice_id ready");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
