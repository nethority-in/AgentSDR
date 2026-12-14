/**
 * Lets an email mailbox be reached through Unipile instead of Google's service
 * account: outreach_mailboxes.provider ('google' default | 'unipile') and
 * outreach_mailboxes.unipile_account_id (unique; null for Google). Matches
 * src/lib/outreach/schema.ts.
 *
 * Run with:  bun run scripts/add-mailbox-unipile.ts
 *
 * Additive and re-runnable: every existing mailbox stays 'google'.
 */
import { Client } from "pg";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set — check .env.local");
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "disable" ? false : { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    await client.query("SET lock_timeout = '5s'");
    await client.query("BEGIN");
    await client.query("ALTER TABLE outreach_mailboxes ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'google'");
    await client.query("ALTER TABLE outreach_mailboxes ADD COLUMN IF NOT EXISTS unipile_account_id text");
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outreach_mailboxes_provider_chk') THEN
          ALTER TABLE outreach_mailboxes ADD CONSTRAINT outreach_mailboxes_provider_chk CHECK (provider IN ('google', 'unipile'));
        END IF;
      END $$
    `);
    await client.query("CREATE UNIQUE INDEX IF NOT EXISTS outreach_mailboxes_unipile_account_uq ON outreach_mailboxes (unipile_account_id)");
    await client.query("COMMIT");
    const { rows } = await client.query<{ provider: string; n: string }>(
      "SELECT provider, count(*)::text AS n FROM outreach_mailboxes GROUP BY provider ORDER BY provider",
    );
    console.log(`outreach_mailboxes: ${rows.map((row) => `${row.provider} ${row.n}`).join(", ") || "no mailboxes"}`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
