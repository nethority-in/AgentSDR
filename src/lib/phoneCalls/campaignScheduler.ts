/**
 * In-process tick for AI phone call campaigns, started from instrumentation.ts
 * in production only (one instance; the number claim prevents a double dial,
 * but two ticking instances would still race for the one open call slot).
 * Overlapping ticks are skipped and errors are logged, never thrown.
 */
import { runPhoneCampaignTick } from "./campaignEngine";

const TICK_INTERVAL_MS = Number(process.env.PHONE_CAMPAIGN_TICK_INTERVAL_MS ?? 20_000);

let started = false;
let tickRunning = false;
let tickCount = 0;

async function safeTick() {
  if (tickRunning) return;
  tickRunning = true;
  try {
    const result = await runPhoneCampaignTick();
    tickCount += 1;
    if (result.placed > 0 || result.settled > 0 || result.failed > 0 || tickCount % 30 === 0) {
      console.log(`[phoneCalls/campaignScheduler] tick #${tickCount}:`, result);
    }
  } catch (err) {
    console.error("[phoneCalls/campaignScheduler] tick threw:", err);
  } finally {
    tickRunning = false;
  }
}

/** Idempotent: only the first call starts the loop. */
export function startPhoneCampaignScheduler() {
  if (started) return;
  started = true;
  const interval = Number.isFinite(TICK_INTERVAL_MS) && TICK_INTERVAL_MS >= 5000 ? TICK_INTERVAL_MS : 20_000;
  console.log(`[phoneCalls/campaignScheduler] starting — tick every ${interval}ms`);
  setInterval(safeTick, interval);
  setTimeout(safeTick, 9_000);
}
