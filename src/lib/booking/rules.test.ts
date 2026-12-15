import { describe, expect, test } from "bun:test";
import { bookingPagePath, createRateLimiter, isAgentSdrBookingLink, offeredSlot, parseBookingCode, validEmail } from "./rules";

const slot = (iso: string) => ({ start: new Date(iso), end: new Date(new Date(iso).getTime() + 30 * 60_000) });

describe("booking page rules", () => {
  test("a code is lowercase letters and digits, 4 to 12 long", () => {
    expect(parseBookingCode("K7P2M")).toBe("k7p2m");
    expect(parseBookingCode("ab")).toBeNull();
    expect(parseBookingCode("../etc")).toBeNull();
    expect(parseBookingCode(undefined)).toBeNull();
  });

  test("the page path and link check agree", () => {
    expect(bookingPagePath("k7p2m")).toBe("/book/k7p2m");
    expect(isAgentSdrBookingLink("https://sdr.example.com/book/k7p2m", "k7p2m")).toBe(true);
    expect(isAgentSdrBookingLink("https://cal.com/acme/30min", "k7p2m")).toBe(false);
  });

  test("only a start the page offered can be picked", () => {
    const slots = [slot("2026-12-16T10:00:00Z"), slot("2026-12-16T10:30:00Z")];
    expect(offeredSlot(slots, "2026-12-16T10:30:00.000Z")?.start.toISOString()).toBe("2026-12-16T10:30:00.000Z");
    expect(offeredSlot(slots, "2026-12-16T10:15:00Z")).toBeNull();
    expect(offeredSlot(slots, "tomorrow")).toBeNull();
    expect(offeredSlot(slots, 5)).toBeNull();
  });

  test("an email is checked and lower-cased", () => {
    expect(validEmail(" Lead@Example.COM ")).toBe("lead@example.com");
    expect(validEmail("not an email")).toBeNull();
  });

  test("the rate limiter allows max hits a window, then again after it", () => {
    let clock = 0;
    const limiter = createRateLimiter(2, 1000, () => clock);
    expect(limiter.allow("a")).toBe(true);
    expect(limiter.allow("a")).toBe(true);
    expect(limiter.allow("a")).toBe(false);
    expect(limiter.allow("b")).toBe(true);
    clock = 1500;
    expect(limiter.allow("a")).toBe(true);
  });
});
