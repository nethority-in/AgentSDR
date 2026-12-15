/**
 * Meeting providers: where the meeting a lead agrees to in the CRM is created
 * (Google Meet, Zoom, Microsoft Teams) instead of Cal.com. Client-safe, no
 * imports. The organization turns providers on and orders them; the first one
 * that is on and connected makes each meeting.
 */

export const MEETING_PROVIDERS = ["google_meet", "zoom", "teams"] as const;
export type MeetingProviderKey = (typeof MEETING_PROVIDERS)[number];

/** Preference order when nothing has been chosen: Google, then Zoom, then Teams. */
export const DEFAULT_PROVIDER_ORDER: readonly MeetingProviderKey[] = MEETING_PROVIDERS;

export const MEETING_PROVIDER_LABELS: Record<MeetingProviderKey, string> = {
  google_meet: "Google Meet",
  zoom: "Zoom",
  teams: "Microsoft Teams",
};

/** The platform integration whose credentials each provider uses. */
export const MEETING_PROVIDER_PLATFORM = { google_meet: "google", zoom: "zoom", teams: "msteams" } as const;

export type MeetingLinkSettings = {
  /** Providers that are turned on, most preferred first. */
  providers: MeetingProviderKey[];
  /** The Workspace user whose calendar Google Meet meetings are created on. */
  googleHostEmail: string | null;
  /** Bookable hours, in the organization's time zone, "HH:mm". */
  hoursStart: string;
  hoursEnd: string;
  /** ISO weekdays that can be booked: 1 = Monday … 7 = Sunday. */
  weekdays: number[];
  meetingMinutes: number;
};

export const DEFAULT_MEETING_LINK_SETTINGS: MeetingLinkSettings = {
  providers: [],
  googleHostEmail: null,
  hoursStart: "10:00",
  hoursEnd: "18:00",
  weekdays: [1, 2, 3, 4, 5],
  meetingMinutes: 30,
};

export function isMeetingProviderKey(value: unknown): value is MeetingProviderKey {
  return typeof value === "string" && (MEETING_PROVIDERS as readonly string[]).includes(value);
}

/** The stored uid of a meeting a provider created: "zoom:123". Cal.com uids carry no prefix. */
export function providerBookingUid(provider: MeetingProviderKey, externalId: string): string {
  return `${provider}:${externalId}`;
}

export function parseProviderBookingUid(uid: string | null | undefined): { provider: MeetingProviderKey; externalId: string } | null {
  const index = uid?.indexOf(":") ?? -1;
  if (!uid || index < 1) return null;
  const provider = uid.slice(0, index);
  const externalId = uid.slice(index + 1);
  return isMeetingProviderKey(provider) && externalId ? { provider, externalId } : null;
}
