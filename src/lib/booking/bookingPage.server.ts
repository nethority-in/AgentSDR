import "server-only";

import { and, eq } from "drizzle-orm";
import { channelRules } from "@/lib/channels/rules.server";
import { db } from "@/lib/db";
import {
  activeProviders,
  cancelProviderMeeting,
  connectedProviders,
  getMeetingLinkSettings,
} from "@/lib/meetingProviders/providers.server";
import { MEETING_PROVIDER_LABELS, parseProviderBookingUid, providerBookingUid } from "@/lib/meetingProviders/contract";
import { organizations } from "@/lib/auth/schema";
import { createMeetingWithFallback, providerFreeSlots } from "@/lib/crm/calendar.server";
import { openMeetingAheadInTransaction, recordPublicBooking } from "@/lib/crm/meetings";
import { withCrmTransaction } from "@/lib/crm/repository";
import { crmRecords } from "@/lib/crm/schema";
import { people } from "@/lib/leads/schema";
import { inOrg, runInOrganization } from "@/lib/tenancy/scope";
import { offeredSlot, parseBookingCode, validEmail } from "./rules";

/**
 * AgentSDR's own booking page (`/book/<code>`, the target of
 * `{{booking_link}}` when Google Meet, Zoom or Teams make the organization's
 * meetings and there is no Cal.com page). The code is a CRM record's booking
 * code (crm_records_booking_code_uq, unique across organizations), so it finds
 * the organization and the person; the page then offers only what the
 * organization configured: its providers, its bookable hours, its host's real
 * calendar. A booking is made on the first provider, in the organization's
 * order, that can make it, and recorded like a Cal.com booking
 * (recordPublicBooking: the record moves to Meeting Booked, the reply is drafted).
 *
 * Public: nothing here trusts the visitor beyond the code, and a time is
 * accepted only if it is one the page offers right now.
 */

export type BookingPageState =
  | {
      state: "ready";
      organizationName: string;
      firstName: string | null;
      timeZone: string;
      meetingMinutes: number;
      /** Start instants (ISO), earliest first. */
      slots: string[];
      /** The lead has no email on file: the page asks for it, since the invite goes there. */
      needsEmail: boolean;
      /** A meeting they already have, which a new time moves. */
      openMeeting: { startAt: string } | null;
    }
  | { state: "unavailable"; organizationName: string | null };

type Target = { organizationId: string; recordId: string };

/** The record a code names, across organizations; null for an unknown code. */
async function findTarget(code: string): Promise<Target | null> {
  // Deliberately not scoped: the code is what finds the organization (like a webhook's token).
  const [row] = await db.select({ organizationId: crmRecords.organizationId, recordId: crmRecords.id }).from(crmRecords).where(eq(crmRecords.bookingCode, code)).limit(1);
  return row ?? null;
}

async function loadReady(recordId: string) {
  const [record] = await db.select({ personId: crmRecords.personId, pipelineId: crmRecords.pipelineId }).from(crmRecords).where(and(inOrg(crmRecords), eq(crmRecords.id, recordId))).limit(1);
  if (!record) return null;
  const [person] = await db.select({ firstName: people.firstName, fullName: people.fullName, email: people.email }).from(people).where(and(inOrg(people), eq(people.id, record.personId))).limit(1);
  return { record, person: person ?? null };
}

async function organizationName(organizationId: string): Promise<string> {
  const [row] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  return row?.name ?? "Our team";
}

/** What the page shows for a code. Null when the code names nobody (a 404). */
export async function loadBookingPage(rawCode: unknown): Promise<BookingPageState | null> {
  const code = parseBookingCode(rawCode);
  if (!code) return null;
  const target = await findTarget(code);
  if (!target) return null;
  return runInOrganization(target.organizationId, async () => {
    const name = await organizationName(target.organizationId);
    const loaded = await loadReady(target.recordId);
    if (!loaded) return null;
    const settings = await getMeetingLinkSettings();
    const hosts = await activeProviders(settings);
    if (!hosts.length) return { state: "unavailable", organizationName: name } as const;
    const { timeZone } = await channelRules("general");
    let slots;
    try {
      slots = await providerFreeSlots(hosts[0]!, settings, timeZone, new Date());
    } catch (error) {
      // A provider that cannot be asked offers nothing blind.
      console.warn(`[booking] ${target.recordId}: free times unavailable: ${error instanceof Error ? error.message : String(error)}`);
      return { state: "unavailable", organizationName: name } as const;
    }
    const open = await withCrmTransaction((tx) => openMeetingAheadInTransaction(tx, target.recordId));
    return {
      state: "ready",
      organizationName: name,
      firstName: loaded.person?.firstName?.trim() || null,
      timeZone,
      meetingMinutes: settings.meetingMinutes,
      slots: slots.map((slot) => slot.start.toISOString()),
      needsEmail: !validEmail(loaded.person?.email),
      openMeeting: open ? { startAt: open.startAt.toISOString() } : null,
    } satisfies BookingPageState;
  });
}

export type BookingResult =
  | { ok: true; startAt: string; endAt: string; joinUrl: string | null; provider: string; moved: boolean }
  | { ok: false; status: 400 | 404 | 409 | 502; error: string };

/** One booking at a time per organization (the app runs as one instance), so two visitors cannot take the same time. */
const queues = new Map<string, Promise<unknown>>();
function serialized<T>(organizationId: string, work: () => Promise<T>): Promise<T> {
  const previous = queues.get(organizationId) ?? Promise.resolve();
  const next = previous.then(work, work);
  queues.set(organizationId, next.catch(() => undefined));
  return next;
}

/** Books (or moves) the visitor's meeting at a start the page offers. */
export async function bookFromPage(rawCode: unknown, input: { start: unknown; email?: unknown }): Promise<BookingResult> {
  const code = parseBookingCode(rawCode);
  const target = code ? await findTarget(code) : null;
  if (!code || !target) return { ok: false, status: 404, error: "This booking link is not valid" };
  return serialized(target.organizationId, () => runInOrganization(target.organizationId, async (): Promise<BookingResult> => {
    const loaded = await loadReady(target.recordId);
    if (!loaded) return { ok: false, status: 404, error: "This booking link is not valid" };
    const settings = await getMeetingLinkSettings();
    const hosts = await activeProviders(settings);
    if (!hosts.length) return { ok: false, status: 409, error: "Booking is not available right now" };
    const attendeeEmail = validEmail(loaded.person?.email) ?? validEmail(input.email);
    if (!attendeeEmail) return { ok: false, status: 400, error: "Enter your email address so the invite can reach you" };

    const now = new Date();
    const { timeZone } = await channelRules("general");
    let slots;
    try {
      slots = await providerFreeSlots(hosts[0]!, settings, timeZone, now);
    } catch (error) {
      console.warn(`[booking] ${target.recordId}: could not check the calendar: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false, status: 502, error: "The calendar could not be checked. Please try again in a moment" };
    }
    const slot = offeredSlot(slots, input.start);
    if (!slot) return { ok: false, status: 409, error: "That time was just taken. Please pick another" };

    const open = await withCrmTransaction((tx) => openMeetingAheadInTransaction(tx, target.recordId, now));
    const previous = parseProviderBookingUid(open?.providerBookingUid);
    const name = loaded.person?.fullName?.trim() || loaded.person?.firstName?.trim() || null;
    let created;
    try {
      created = await createMeetingWithFallback(hosts, {
        subject: name ? `Meeting with ${name}` : "Meeting",
        startAt: slot.start,
        endAt: slot.end,
        attendeeEmail,
        attendeeName: name,
      });
    } catch (error) {
      console.warn(`[booking] ${target.recordId}: could not create the meeting: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false, status: 502, error: "The meeting could not be created. Please try again in a moment" };
    }
    const { host, created: meeting } = created;
    const uid = providerBookingUid(host.provider, meeting.id);
    try {
      await recordPublicBooking(target.recordId, {
        kind: "booked", uid, startTime: slot.start, endTime: slot.end,
        rescheduleUid: open?.providerBookingUid ?? null, bookingCode: code, contactId: null, emails: [], phones: [],
      }, host.provider);
    } catch (error) {
      // The meeting exists on the provider; the page still confirms it, and the failure is logged for a person.
      console.error(`[booking] ${target.recordId}: ${MEETING_PROVIDER_LABELS[host.provider]} meeting ${uid} made but not recorded: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (previous) {
      const oldHost = (await connectedProviders(settings)).find((candidate) => candidate.provider === previous.provider);
      if (oldHost) await cancelProviderMeeting(oldHost, previous.externalId).catch((error) => console.warn(`[booking] could not remove the moved meeting: ${error instanceof Error ? error.message : String(error)}`));
    }
    return { ok: true, startAt: slot.start.toISOString(), endAt: slot.end.toISOString(), joinUrl: meeting.joinUrl ?? null, provider: MEETING_PROVIDER_LABELS[host.provider], moved: Boolean(open) };
  }));
}
