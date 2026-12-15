import type { MeetingProviderKey } from "./contract";

/**
 * Pure rules of the meeting providers (no I/O): which provider makes a
 * meeting, the bookable times, and the request and response shapes of Google
 * Calendar (Meet), Zoom and Microsoft Graph (Teams). The calls are in
 * providers.server.ts.
 */

export type Interval = { start: Date; end: Date };

/** The first provider that is on and connected, in the organization's order; null when none. */
export function pickProvider(order: readonly MeetingProviderKey[], connected: ReadonlySet<MeetingProviderKey>): MeetingProviderKey | null {
  return order.find((provider) => connected.has(provider)) ?? null;
}

/** Providers that are on and connected, most preferred first (the fallbacks when one fails). */
export function usableProviders(order: readonly MeetingProviderKey[], connected: ReadonlySet<MeetingProviderKey>): MeetingProviderKey[] {
  return order.filter((provider) => connected.has(provider));
}

// --- time zones ------------------------------------------------------------------

function offsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant a wall-clock time ("2026-12-20", "10:30") is in a time zone. */
export function zonedInstant(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const guess = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  const first = guess - offsetMs(new Date(guess), timeZone);
  return new Date(guess - offsetMs(new Date(first), timeZone));
}

function localDate(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a "YYYY-MM-DD" date. */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function addDays(date: string, days: number): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

const minutesOf = (time: string): number => {
  const [hour, minute] = time.split(":").map(Number);
  return (hour ?? 0) * 60 + (minute ?? 0);
};

const clock = (total: number): string => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

export type SlotRules = {
  now: Date;
  /** How many days ahead, counting today. */
  days: number;
  timeZone: string;
  hoursStart: string;
  hoursEnd: string;
  weekdays: readonly number[];
  meetingMinutes: number;
  /** Nothing is offered sooner than this after `now`. */
  leadMinutes?: number;
  busy: readonly Interval[];
};

/**
 * The start times a meeting can be booked at: within the bookable hours of the
 * allowed weekdays, not sooner than the lead time, and not overlapping anything
 * in `busy`. Earliest first; each slot is `meetingMinutes` long and slots start
 * every `meetingMinutes`.
 */
export function bookableSlots(rules: SlotRules): Interval[] {
  const earliest = rules.now.getTime() + (rules.leadMinutes ?? 120) * 60_000;
  const from = minutesOf(rules.hoursStart);
  const to = minutesOf(rules.hoursEnd);
  const step = Math.max(5, rules.meetingMinutes);
  const slots: Interval[] = [];
  const today = localDate(rules.now, rules.timeZone);
  for (let offset = 0; offset < rules.days; offset++) {
    const date = addDays(today, offset);
    if (!rules.weekdays.includes(isoWeekday(date))) continue;
    for (let minute = from; minute + rules.meetingMinutes <= to; minute += step) {
      const start = zonedInstant(date, clock(minute), rules.timeZone);
      const end = new Date(start.getTime() + rules.meetingMinutes * 60_000);
      if (start.getTime() < earliest) continue;
      if (rules.busy.some((busy) => busy.start.getTime() < end.getTime() && busy.end.getTime() > start.getTime())) continue;
      slots.push({ start, end });
    }
  }
  return slots;
}

// --- request bodies --------------------------------------------------------------

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const date = (value: unknown): Date | null => {
  const raw = text(value);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
const isoNoMs = (at: Date) => at.toISOString().replace(/\.\d{3}Z$/, "Z");

export type MeetingDetails = { subject: string; startAt: Date; endAt: Date; attendeeEmail: string | null; attendeeName: string | null };
export type CreatedMeeting = { id: string; joinUrl: string | null };

export function zoomMeetingBody(meeting: MeetingDetails) {
  return {
    topic: meeting.subject,
    type: 2,
    start_time: isoNoMs(meeting.startAt),
    duration: Math.max(1, Math.round((meeting.endAt.getTime() - meeting.startAt.getTime()) / 60_000)),
    timezone: "UTC",
    settings: { join_before_host: true, waiting_room: false },
  };
}

/** POST /users/{host}/meetings → id and join_url. */
export function parseZoomMeeting(json: unknown): CreatedMeeting | null {
  const root = asRecord(json);
  const id = root?.id;
  if (typeof id !== "number" && typeof id !== "string") return null;
  return { id: String(id), joinUrl: text(root?.join_url) };
}

/** GET /users/{host}/meetings?type=upcoming → busy intervals. */
export function zoomBusy(json: unknown): Interval[] {
  const meetings = asRecord(json)?.meetings;
  if (!Array.isArray(meetings)) return [];
  const busy: Interval[] = [];
  for (const item of meetings) {
    const meeting = asRecord(item);
    const start = date(meeting?.start_time);
    const minutes = typeof meeting?.duration === "number" ? meeting.duration : 30;
    if (start) busy.push({ start, end: new Date(start.getTime() + minutes * 60_000) });
  }
  return busy;
}

export function teamsEventBody(meeting: MeetingDetails) {
  return {
    subject: meeting.subject,
    start: { dateTime: isoNoMs(meeting.startAt).replace("Z", ""), timeZone: "UTC" },
    end: { dateTime: isoNoMs(meeting.endAt).replace("Z", ""), timeZone: "UTC" },
    ...(meeting.attendeeEmail
      ? { attendees: [{ emailAddress: { address: meeting.attendeeEmail, ...(meeting.attendeeName ? { name: meeting.attendeeName } : {}) }, type: "required" }] }
      : {}),
    isOnlineMeeting: true,
    onlineMeetingProvider: "teamsForBusiness",
  };
}

/** POST /users/{host}/events → id and onlineMeeting.joinUrl. */
export function parseTeamsEvent(json: unknown): CreatedMeeting | null {
  const root = asRecord(json);
  const id = text(root?.id);
  if (!id) return null;
  return { id, joinUrl: text(asRecord(root?.onlineMeeting)?.joinUrl) };
}

/** POST /users/{host}/calendar/getSchedule → busy intervals (UTC wall times). */
export function teamsBusy(json: unknown): Interval[] {
  const schedules = asRecord(json)?.value;
  if (!Array.isArray(schedules)) return [];
  const busy: Interval[] = [];
  for (const schedule of schedules) {
    const items = asRecord(schedule)?.scheduleItems;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const entry = asRecord(item);
      if (text(entry?.status) === "free") continue;
      const startText = text(asRecord(entry?.start)?.dateTime);
      const endText = text(asRecord(entry?.end)?.dateTime);
      const start = startText ? date(/[zZ]|[+-]\d\d:?\d\d$/.test(startText) ? startText : `${startText}Z`) : null;
      const end = endText ? date(/[zZ]|[+-]\d\d:?\d\d$/.test(endText) ? endText : `${endText}Z`) : null;
      if (start && end) busy.push({ start, end });
    }
  }
  return busy;
}

export function googleEventBody(meeting: MeetingDetails, requestId: string) {
  return {
    summary: meeting.subject,
    start: { dateTime: meeting.startAt.toISOString(), timeZone: "UTC" },
    end: { dateTime: meeting.endAt.toISOString(), timeZone: "UTC" },
    ...(meeting.attendeeEmail ? { attendees: [{ email: meeting.attendeeEmail, ...(meeting.attendeeName ? { displayName: meeting.attendeeName } : {}) }] } : {}),
    conferenceData: { createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } },
  };
}

/** events.insert → id and the Meet link. */
export function parseGoogleEvent(json: unknown): CreatedMeeting | null {
  const root = asRecord(json);
  const id = text(root?.id);
  if (!id) return null;
  const entryPoints = asRecord(root?.conferenceData)?.entryPoints;
  const video = Array.isArray(entryPoints) ? entryPoints.map(asRecord).find((entry) => entry?.entryPointType === "video") : null;
  return { id, joinUrl: text(root?.hangoutLink) ?? text(video?.uri) };
}

/** freebusy.query → busy intervals of the calendar. */
export function googleBusy(json: unknown, calendarId: string): Interval[] {
  const calendar = asRecord(asRecord(asRecord(json)?.calendars)?.[calendarId]);
  const busy = calendar?.busy;
  if (!Array.isArray(busy)) return [];
  return busy
    .map((item) => ({ start: date(asRecord(item)?.start), end: date(asRecord(item)?.end) }))
    .filter((item): item is Interval => item.start !== null && item.end !== null);
}
