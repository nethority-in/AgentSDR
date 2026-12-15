import { describe, expect, test } from "bun:test";
import { outcomeAfterCall, parseLeadLines, withinCallingHours } from "./campaignRules";

const normalize = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 ? `+${digits.length === 10 ? "91" : ""}${digits}` : null;
};

describe("parseLeadLines", () => {
  test("reads number and name in either order, skips a header, reports junk and duplicates", () => {
    const result = parseLeadLines("Phone, Name\n+91 98765 43210, Asha\nRavi; 9876543211\n98765 43210\nnot a number\n", normalize);
    expect(result.leads).toEqual([
      { phone: "+919876543210", name: "Asha" },
      { phone: "+919876543211", name: "Ravi" },
    ]);
    expect(result.duplicates).toBe(1);
    expect(result.rejected).toEqual(["not a number"]);
  });
});

describe("withinCallingHours", () => {
  const rules = { timeZone: "Asia/Kolkata", hoursStart: "10:00", hoursEnd: "18:00", weekdays: [1, 2, 3, 4, 5] };
  test("inside the hours on a weekday", () => {
    // Tue 15 Dec 2026, 11:00 in Kolkata = 05:30 UTC
    expect(withinCallingHours({ ...rules, now: new Date("2026-12-15T05:30:00Z") })).toBe(true);
  });
  test("outside the hours, and on a weekend", () => {
    expect(withinCallingHours({ ...rules, now: new Date("2026-12-15T13:00:00Z") })).toBe(false); // 18:30 local
    expect(withinCallingHours({ ...rules, now: new Date("2026-12-19T05:30:00Z") })).toBe(false); // Saturday
  });
});

describe("outcomeAfterCall", () => {
  const base = { attempts: 1, maxAttempts: 2, retryAfterMinutes: 180, now: new Date("2026-12-15T05:00:00Z") };
  test("a conversation completes the number", () => {
    expect(outcomeAfterCall({ ...base, callStatus: "done", durationSecs: 95 }).status).toBe("completed");
  });
  test("an unanswered call is retried after the wait, then ends as no answer", () => {
    const first = outcomeAfterCall({ ...base, callStatus: "done", durationSecs: 3 });
    expect(first.status).toBe("pending");
    expect(first.nextAttemptAt?.toISOString()).toBe("2026-12-15T08:00:00.000Z");
    expect(outcomeAfterCall({ ...base, attempts: 2, callStatus: "done", durationSecs: 0 }).status).toBe("no_answer");
  });
  test("a call that could not be placed ends as failed after the last attempt", () => {
    expect(outcomeAfterCall({ ...base, attempts: 2, callStatus: "failed", durationSecs: null }).status).toBe("failed");
  });
});
