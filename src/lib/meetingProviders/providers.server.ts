import "server-only";

import { randomUUID } from "node:crypto";
import { google } from "googleapis";
import { db } from "@/lib/db";
import { jwtFor } from "@/lib/outreach/gmail";
import { getPlatformCredentials, isPlatformConnected } from "@/lib/platform/credentials";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import {
  DEFAULT_MEETING_LINK_SETTINGS,
  DEFAULT_PROVIDER_ORDER,
  isMeetingProviderKey,
  MEETING_PROVIDER_LABELS,
  type MeetingLinkSettings,
  type MeetingProviderKey,
} from "./contract";
import {
  googleBusy,
  googleEventBody,
  parseGoogleEvent,
  parseTeamsEvent,
  parseZoomMeeting,
  teamsBusy,
  teamsEventBody,
  usableProviders,
  zoomBusy,
  zoomMeetingBody,
  type CreatedMeeting,
  type Interval,
  type MeetingDetails,
} from "./rules";
import { meetingLinkSettings } from "./schema";

/**
 * The calls behind the meeting providers: Google Calendar (a Meet link), Zoom
 * and Microsoft Teams (Graph). Each acts for one "host" user whose calendar or
 * account owns the meetings: Google through the Workspace service account
 * (needs the calendar.events and calendar.freebusy scopes added to its
 * domain-wide delegation), Zoom through a Server-to-Server OAuth app,
 * Teams through an Entra app with Calendars.ReadWrite.
 */

export class MeetingProviderError extends Error {
  constructor(readonly provider: MeetingProviderKey, message: string) {
    super(`${MEETING_PROVIDER_LABELS[provider]}: ${message}`);
    this.name = "MeetingProviderError";
  }
}

// --- settings --------------------------------------------------------------------

export async function getMeetingLinkSettings(): Promise<MeetingLinkSettings> {
  const [row] = await db.select().from(meetingLinkSettings).where(inOrg(meetingLinkSettings)).limit(1);
  if (!row) return DEFAULT_MEETING_LINK_SETTINGS;
  return {
    providers: (row.providers ?? []).filter(isMeetingProviderKey),
    googleHostEmail: row.googleHostEmail,
    hoursStart: row.hoursStart,
    hoursEnd: row.hoursEnd,
    weekdays: row.weekdays,
    meetingMinutes: row.meetingMinutes,
  };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Checks and stores the settings; throws an Error with a message to show. */
export async function saveMeetingLinkSettings(input: Partial<MeetingLinkSettings>): Promise<MeetingLinkSettings> {
  const current = await getMeetingLinkSettings();
  const providers = (input.providers ?? current.providers).filter((provider, index, all) => isMeetingProviderKey(provider) && all.indexOf(provider) === index);
  const googleHostEmail = input.googleHostEmail === undefined ? current.googleHostEmail : input.googleHostEmail?.trim().toLowerCase() || null;
  if (googleHostEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(googleHostEmail)) throw new Error("Google host must be an email address");
  const hoursStart = input.hoursStart ?? current.hoursStart;
  const hoursEnd = input.hoursEnd ?? current.hoursEnd;
  if (!TIME.test(hoursStart) || !TIME.test(hoursEnd) || hoursStart >= hoursEnd) throw new Error("Bookable hours must be like 10:00 to 18:00, with the end after the start");
  const weekdays = [...new Set((input.weekdays ?? current.weekdays).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7))].sort();
  if (!weekdays.length) throw new Error("Choose at least one weekday");
  const meetingMinutes = input.meetingMinutes ?? current.meetingMinutes;
  if (!Number.isInteger(meetingMinutes) || meetingMinutes < 10 || meetingMinutes > 120) throw new Error("Meeting length must be 10 to 120 minutes");
  if (providers.includes("google_meet") && !googleHostEmail) throw new Error("Enter the Google Workspace user the Meet meetings are created for");
  const values = { providers, googleHostEmail, hoursStart, hoursEnd, weekdays, meetingMinutes, updatedAt: new Date() };
  await db
    .insert(meetingLinkSettings)
    .values({ organizationId: currentOrganizationId(), ...values })
    .onConflictDoUpdate({ target: meetingLinkSettings.organizationId, set: values });
  return getMeetingLinkSettings();
}

// --- who is usable ---------------------------------------------------------------

export type ProviderHost = { provider: MeetingProviderKey; hostEmail: string };

/** Which providers are connected (credentials present, and for Google the host chosen), with their host. */
export async function connectedProviders(settings: MeetingLinkSettings): Promise<ProviderHost[]> {
  const hosts: ProviderHost[] = [];
  if ((await isPlatformConnected("google")) && settings.googleHostEmail) hosts.push({ provider: "google_meet", hostEmail: settings.googleHostEmail });
  const zoom = await getPlatformCredentials("zoom");
  if (zoom?.hostEmail) hosts.push({ provider: "zoom", hostEmail: zoom.hostEmail });
  const teams = await getPlatformCredentials("msteams");
  if (teams?.hostEmail) hosts.push({ provider: "teams", hostEmail: teams.hostEmail });
  return hosts;
}

/** Providers that are on and connected, in the organization's order. Empty = book through Cal.com as before. */
export async function activeProviders(settings?: MeetingLinkSettings): Promise<ProviderHost[]> {
  const chosen = settings ?? (await getMeetingLinkSettings());
  if (!chosen.providers.length) return [];
  const hosts = await connectedProviders(chosen);
  const order = usableProviders(chosen.providers.length ? chosen.providers : DEFAULT_PROVIDER_ORDER, new Set(hosts.map((host) => host.provider)));
  return order.map((provider) => hosts.find((host) => host.provider === provider)!);
}

// --- tokens ----------------------------------------------------------------------

const tokens = new Map<string, { token: string; expiresAt: number }>();

async function cachedToken(key: string, fetchToken: () => Promise<{ token: string; expiresInSecs: number }>): Promise<string> {
  const cacheKey = `${currentOrganizationId()}|${key}`;
  const hit = tokens.get(cacheKey);
  if (hit && hit.expiresAt > Date.now() + 60_000) return hit.token;
  const fresh = await fetchToken();
  tokens.set(cacheKey, { token: fresh.token, expiresAt: Date.now() + fresh.expiresInSecs * 1000 });
  return fresh.token;
}

async function zoomToken(): Promise<string> {
  const credentials = await getPlatformCredentials("zoom");
  if (!credentials) throw new MeetingProviderError("zoom", "not connected");
  return cachedToken("zoom", async () => {
    const response = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(credentials.accountId)}`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString("base64")}` },
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!response.ok || !body?.access_token) throw new MeetingProviderError("zoom", `could not sign in (${response.status})`);
    return { token: body.access_token, expiresInSecs: body.expires_in ?? 3000 };
  });
}

async function teamsToken(): Promise<string> {
  const credentials = await getPlatformCredentials("msteams");
  if (!credentials) throw new MeetingProviderError("teams", "not connected");
  return cachedToken("teams", async () => {
    const response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(credentials.tenantId)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: credentials.clientId, client_secret: credentials.clientSecret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
    if (!response.ok || !body?.access_token) throw new MeetingProviderError("teams", `could not sign in (${response.status})`);
    return { token: body.access_token, expiresInSecs: body.expires_in ?? 3000 };
  });
}

async function json(provider: MeetingProviderKey, url: string, token: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
  const response = await fetch(url, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, accept: "application/json", ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const text = await response.text();
  if (!response.ok) throw new MeetingProviderError(provider, `answered ${response.status}${text ? `: ${text.slice(0, 250)}` : ""}`);
  return text ? JSON.parse(text) : null;
}

// --- Google Meet (Calendar events) -----------------------------------------------

const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.freebusy"];

async function googleCalendar(host: string) {
  return google.calendar({ version: "v3", auth: await jwtFor(host, GOOGLE_SCOPES) });
}

// --- the four operations ---------------------------------------------------------

/** The host's busy times in a window. Throws when the provider cannot be asked (nothing may be booked blind). */
export async function busyTimes(host: ProviderHost, from: Date, to: Date): Promise<Interval[]> {
  if (host.provider === "google_meet") {
    try {
      const calendar = await googleCalendar(host.hostEmail);
      const result = await calendar.freebusy.query({ requestBody: { timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: host.hostEmail }] } });
      return googleBusy(result.data, host.hostEmail);
    } catch (error) {
      throw new MeetingProviderError("google_meet", error instanceof Error ? error.message : String(error));
    }
  }
  if (host.provider === "zoom") {
    const token = await zoomToken();
    return zoomBusy(await json("zoom", `https://api.zoom.us/v2/users/${encodeURIComponent(host.hostEmail)}/meetings?type=upcoming&page_size=100`, token));
  }
  const token = await teamsToken();
  return teamsBusy(
    await json("teams", `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(host.hostEmail)}/calendar/getSchedule`, token, {
      method: "POST",
      body: { schedules: [host.hostEmail], startTime: { dateTime: from.toISOString().replace("Z", ""), timeZone: "UTC" }, endTime: { dateTime: to.toISOString().replace("Z", ""), timeZone: "UTC" }, availabilityViewInterval: 30 },
    }),
  );
}

export async function createProviderMeeting(host: ProviderHost, meeting: MeetingDetails): Promise<CreatedMeeting> {
  let created: CreatedMeeting | null = null;
  if (host.provider === "google_meet") {
    try {
      const calendar = await googleCalendar(host.hostEmail);
      const result = await calendar.events.insert({
        calendarId: "primary",
        conferenceDataVersion: 1,
        sendUpdates: "all",
        requestBody: googleEventBody(meeting, randomUUID()),
      });
      created = parseGoogleEvent(result.data);
    } catch (error) {
      throw new MeetingProviderError("google_meet", error instanceof Error ? error.message : String(error));
    }
  } else if (host.provider === "zoom") {
    created = parseZoomMeeting(await json("zoom", `https://api.zoom.us/v2/users/${encodeURIComponent(host.hostEmail)}/meetings`, await zoomToken(), { method: "POST", body: zoomMeetingBody(meeting) }));
  } else {
    created = parseTeamsEvent(await json("teams", `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(host.hostEmail)}/events`, await teamsToken(), { method: "POST", body: teamsEventBody(meeting) }));
  }
  if (!created) throw new MeetingProviderError(host.provider, "answered without a meeting");
  return created;
}

/** Moves a meeting to new times, keeping its link. */
export async function moveProviderMeeting(host: ProviderHost, externalId: string, meeting: MeetingDetails): Promise<void> {
  if (host.provider === "google_meet") {
    try {
      const calendar = await googleCalendar(host.hostEmail);
      await calendar.events.patch({
        calendarId: "primary",
        eventId: externalId,
        sendUpdates: "all",
        requestBody: { start: { dateTime: meeting.startAt.toISOString(), timeZone: "UTC" }, end: { dateTime: meeting.endAt.toISOString(), timeZone: "UTC" } },
      });
    } catch (error) {
      throw new MeetingProviderError("google_meet", error instanceof Error ? error.message : String(error));
    }
    return;
  }
  if (host.provider === "zoom") {
    const body = zoomMeetingBody(meeting);
    await json("zoom", `https://api.zoom.us/v2/meetings/${encodeURIComponent(externalId)}`, await zoomToken(), { method: "PATCH", body: { start_time: body.start_time, duration: body.duration, timezone: body.timezone } });
    return;
  }
  const body = teamsEventBody(meeting);
  await json("teams", `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(host.hostEmail)}/events/${encodeURIComponent(externalId)}`, await teamsToken(), { method: "PATCH", body: { start: body.start, end: body.end } });
}

export async function cancelProviderMeeting(host: ProviderHost, externalId: string): Promise<void> {
  if (host.provider === "google_meet") {
    try {
      const calendar = await googleCalendar(host.hostEmail);
      await calendar.events.delete({ calendarId: "primary", eventId: externalId, sendUpdates: "all" });
    } catch (error) {
      throw new MeetingProviderError("google_meet", error instanceof Error ? error.message : String(error));
    }
    return;
  }
  if (host.provider === "zoom") {
    await json("zoom", `https://api.zoom.us/v2/meetings/${encodeURIComponent(externalId)}`, await zoomToken(), { method: "DELETE" });
    return;
  }
  await json("teams", `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(host.hostEmail)}/events/${encodeURIComponent(externalId)}`, await teamsToken(), { method: "DELETE" });
}
