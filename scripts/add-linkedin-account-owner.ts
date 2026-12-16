/**
 * LinkedIn accounts belong to the team member who connected them
 * (src/lib/linkedin/senderPolicy.server.ts). Matches src/lib/linkedin/schema.ts.
 *
 * Run with:  bun run scripts/add-linkedin-account-owner.ts
 *
 * - "LinkedInAccount"."connectedByUserId": the member whose LinkedIn it is; null for
 *   accounts connected before this existed (an owner or admin can assign one).
 *
 * Additive and re-runnable: every statement is guarded.
 */
import { Client } from "pg";

const STATEMENTS = [
  `ALTER TABLE "LinkedInAccount" ADD COLUMN IF NOT EXISTS "connectedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL`,
  `CREATE INDEX IF NOT EXISTS "LinkedInAccount_connectedByUserId_idx" ON "LinkedInAccount" ("connectedByUserId")`,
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
    const { rows } = await client.query<{ present: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'LinkedInAccount' AND column_name = 'connectedByUserId') AS present`,
    );
    console.log(`LinkedInAccount.connectedByUserId ${rows[0]?.present ? "present" : "MISSING"}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
