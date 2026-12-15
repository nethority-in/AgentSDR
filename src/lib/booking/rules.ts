/**
 * Pure rules of AgentSDR's own booking page (`/book/<code>`): the code in the
 * address, which start a visitor may pick, and a small rate limiter for the
 * public routes. No imports, so the page's client component may use it.
 */

/** A CRM record's booking code (bookingLinkToken.ts, engineRules.ts): lowercase letters and digits. */
const CODE_PATTERN = /^[a-z0-9]{4,12}$/;

/** The code from the address, lower-cased; null when it cannot be a booking code. */
export function parseBookingCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toLowerCase();
  return CODE_PATTERN.test(code) ? code : null;
}

export const BOOKING_PAGE_PATH = "/book";

/** The page's path for a code: what `{{booking_link}}` becomes (after the app's public origin). */
export function bookingPagePath(code: string): string {
  return `${BOOKING_PAGE_PATH}/${code}`;
}

/** True when a link already points at a booking page of ours, whatever the origin. */
export function isAgentSdrBookingLink(link: string, code: string): boolean {
  return link.includes(`${BOOKING_PAGE_PATH}/${code}`);
}

export type OfferedSlot = { start: Date; end: Date };

/** The offered slot that starts exactly at `startIso`, or null: a visitor may only pick a time the page showed. */
export function offeredSlot(slots: readonly OfferedSlot[], startIso: unknown): OfferedSlot | null {
  if (typeof startIso !== "string") return null;
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return null;
  return slots.find((slot) => slot.start.getTime() === start.getTime()) ?? null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length <= 254 && EMAIL.test(trimmed) ? trimmed : null;
}

/** `max` hits per `windowMs` for a key; `now` for the tests. Memory only, like the rest of the app's in-process state. */
export function createRateLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return {
    allow(key: string): boolean {
      const at = now();
      const recent = (hits.get(key) ?? []).filter((time) => at - time < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return false;
      }
      recent.push(at);
      hits.set(key, recent);
      if (hits.size > 5000) for (const [other, times] of hits) if (!times.some((time) => at - time < windowMs)) hits.delete(other);
      return true;
    },
  };
}
