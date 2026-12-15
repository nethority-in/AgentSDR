import { describe, expect, test } from "bun:test";
import { parseProviderBookingUid, providerBookingUid } from "./contract";
import {
  bookableSlots,
  googleBusy,
  googleEventBody,
  isoWeekday,
  parseGoogleEvent,
  parseTeamsEvent,
  parseZoomMeeting,
  pickProvider,
  teamsBusy,
  teamsEventBody,
  usableProviders,
  zonedInstant,
  zoomBusy,
  zoomMeetingBody,
} from "./rules";

describe("provider choice", () => {
  const connected = new Set(["zoom", "teams"] as const);
  test("first on and connected", () => expect(pickProvider(["google_meet", "zoom", "teams"], connected)).toBe("zoom"));
  test("none connected", () => expect(pickProvider(["google_meet"], connected)).toBeNull());
  test("fallback order", () => expect(usableProviders(["teams", "google_meet", "zoom"], connected)).toEqual(["teams", "zoom"]));
});

describe("booking uid", () => {
  test("round trip", () => expect(parseProviderBookingUid(providerBookingUid("zoom", "123"))).toEqual({ provider: "zoom", externalId: "123" }));
  test("cal.com uids are not ours", () => expect(parseProviderBookingUid("abc123")).toBeNull());
});

describe("time zones", () => {
  test("Asia/Kolkata is UTC+5:30", () => expect(zonedInstant("2026-12-21", "10:00", "Asia/Kolkata").toISOString()).toBe("2026-12-21T04:30:00.000Z"));
  test("New York in winter is UTC-5", () => expect(zonedInstant("2026-12-21", "09:00", "America/New_York").toISOString()).toBe("2026-12-21T14:00:00.000Z"));
  test("weekday", () => {
    expect(isoWeekday("2026-12-21")).toBe(1);
    expect(isoWeekday("2026-12-27")).toBe(7);
  });
});

describe("bookableSlots", () => {
  const base = { days: 3, timeZone: "Asia/Kolkata", hoursStart: "10:00", hoursEnd: "12:00", weekdays: [1, 2, 3, 4, 5], meetingMinutes: 30, busy: [] as { start: Date; end: Date }[] };
  // Sunday 20 Dec 2026, 09:00 IST: Monday is the first bookable day.
  const now = new Date("2026-12-20T03:30:00Z");
  test("skips the weekend and lists the hours", () => {
    const slots = bookableSlots({ ...base, now });
    expect(slots[0]!.start.toISOString()).toBe("2026-12-21T04:30:00.000Z");
    expect(slots).toHaveLength(8);
  });
  test("busy times are removed", () => {
    const busy = [{ start: new Date("2026-12-21T04:30:00Z"), end: new Date("2026-12-21T05:30:00Z") }];
    const slots = bookableSlots({ ...base, now, busy });
    expect(slots[0]!.start.toISOString()).toBe("2026-12-21T05:30:00.000Z");
  });
  test("lead time", () => {
    const monday = new Date("2026-12-21T04:30:00Z");
    const slots = bookableSlots({ ...base, now: monday, leadMinutes: 60 });
    expect(slots[0]!.start.toISOString()).toBe("2026-12-21T05:30:00.000Z");
  });
});

describe("provider shapes", () => {
  const meeting = { subject: "Intro", startAt: new Date("2026-12-21T04:30:00Z"), endAt: new Date("2026-12-21T05:00:00Z"), attendeeEmail: "a@b.com", attendeeName: "Ana" };
  test("zoom", () => {
    expect(zoomMeetingBody(meeting)).toMatchObject({ topic: "Intro", type: 2, start_time: "2026-12-21T04:30:00Z", duration: 30 });
    expect(parseZoomMeeting({ id: 123456, join_url: "https://zoom.us/j/123456" })).toEqual({ id: "123456", joinUrl: "https://zoom.us/j/123456" });
    expect(zoomBusy({ meetings: [{ start_time: "2026-12-21T04:30:00Z", duration: 60 }] })[0]!.end.toISOString()).toBe("2026-12-21T05:30:00.000Z");
  });
  test("teams", () => {
    const body = teamsEventBody(meeting);
    expect(body.start.dateTime).toBe("2026-12-21T04:30:00");
    expect(body.isOnlineMeeting).toBe(true);
    expect(parseTeamsEvent({ id: "AAA", onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/meetup-join/x" } })).toEqual({ id: "AAA", joinUrl: "https://teams.microsoft.com/l/meetup-join/x" });
    expect(teamsBusy({ value: [{ scheduleItems: [{ status: "busy", start: { dateTime: "2026-12-21T04:30:00.0000000" }, end: { dateTime: "2026-12-21T05:00:00.0000000" } }, { status: "free", start: { dateTime: "2026-12-21T06:00:00" }, end: { dateTime: "2026-12-21T07:00:00" } }] }] })).toHaveLength(1);
  });
  test("google", () => {
    expect(googleEventBody(meeting, "req-1").conferenceData.createRequest.requestId).toBe("req-1");
    expect(parseGoogleEvent({ id: "ev1", hangoutLink: "https://meet.google.com/abc-defg-hij" })).toEqual({ id: "ev1", joinUrl: "https://meet.google.com/abc-defg-hij" });
    expect(parseGoogleEvent({ id: "ev2", conferenceData: { entryPoints: [{ entryPointType: "video", uri: "https://meet.google.com/x" }] } })?.joinUrl).toBe("https://meet.google.com/x");
    expect(googleBusy({ calendars: { "h@x.com": { busy: [{ start: "2026-12-21T04:30:00Z", end: "2026-12-21T05:00:00Z" }] } } }, "h@x.com")).toHaveLength(1);
  });
});
