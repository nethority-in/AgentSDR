import { describe, expect, test } from "bun:test";
import { callbackDueAt, callbackSettingsError, nextCallingTime, outcomeAfterCallback } from "./callbackRules";

const hours = { timeZone: "Asia/Kolkata", hoursStart: "10:00", hoursEnd: "18:00", weekdays: [1, 2, 3, 4, 5] };
// 2026-12-16 is a Wednesday. 05:00 UTC = 10:30 IST; 13:00 UTC = 18:30 IST.
const inside = new Date("2026-12-16T05:00:00Z");
const after = new Date("2026-12-16T13:00:00Z");

describe("callbackSettingsError", () => {
  const ok = { delayMinutes: 15, maxAttempts: 2, hoursStart: "10:00", hoursEnd: "18:00", weekdays: [1, 2] };
  test("valid", () => expect(callbackSettingsError(ok)).toBeNull());
  test("wait out of range", () => expect(callbackSettingsError({ ...ok, delayMinutes: 0 })).toContain("wait"));
  test("tries out of range", () => expect(callbackSettingsError({ ...ok, maxAttempts: 9 })).toContain("tries"));
  test("end before start", () => expect(callbackSettingsError({ ...ok, hoursStart: "18:00", hoursEnd: "10:00" })).toContain("hours"));
  test("no days", () => expect(callbackSettingsError({ ...ok, weekdays: [] })).toContain("day"));
});

describe("nextCallingTime", () => {
  test("inside the hours it is now", () => expect(nextCallingTime({ from: inside, ...hours })?.getTime()).toBe(inside.getTime()));
  test("after the hours it is the next morning", () => {
    const next = nextCallingTime({ from: after, ...hours })!;
    expect(next.toISOString()).toBe("2026-12-17T04:30:00.000Z"); // 10:00 IST Thursday
  });
  test("a Friday evening waits for Monday", () => {
    const next = nextCallingTime({ from: new Date("2026-12-18T13:00:00Z"), ...hours })!;
    expect(next.toISOString()).toBe("2026-12-21T04:30:00.000Z");
  });
  test("no days: never", () => expect(nextCallingTime({ from: inside, ...hours, weekdays: [] })).toBeNull());
});

describe("callbackDueAt", () => {
  test("default is now plus the wait", () => expect(callbackDueAt({ now: inside, chosen: null, delayMinutes: 15, ...hours })?.toISOString()).toBe("2026-12-16T05:15:00.000Z"));
  test("a chosen time in the future wins", () => {
    const chosen = new Date("2026-12-16T06:00:00Z");
    expect(callbackDueAt({ now: inside, chosen, delayMinutes: 15, ...hours })?.toISOString()).toBe(chosen.toISOString());
  });
  test("a chosen time in the past falls back to the wait", () => expect(callbackDueAt({ now: inside, chosen: new Date("2026-12-16T01:00:00Z"), delayMinutes: 15, ...hours })?.toISOString()).toBe("2026-12-16T05:15:00.000Z"));
  test("late in the day moves to the morning", () => expect(callbackDueAt({ now: after, chosen: null, delayMinutes: 15, ...hours })?.toISOString()).toBe("2026-12-17T04:30:00.000Z"));
});

describe("outcomeAfterCallback", () => {
  const base = { attempts: 1, maxAttempts: 2, now: inside, delayMinutes: 15, ...hours };
  test("connected: done", () => expect(outcomeAfterCallback({ ...base, transferStatus: "transferred" })).toEqual({ status: "done", dueAt: null }));
  test("busy again with tries left: approved again", () => expect(outcomeAfterCallback({ ...base, transferStatus: "failed" }).status).toBe("approved"));
  test("no tries left: back to a person", () => expect(outcomeAfterCallback({ ...base, attempts: 2, transferStatus: "failed" })).toEqual({ status: "gave_up", dueAt: null }));
  test("never transferred counts as not connected", () => expect(outcomeAfterCallback({ ...base, transferStatus: null }).status).toBe("approved"));
});
