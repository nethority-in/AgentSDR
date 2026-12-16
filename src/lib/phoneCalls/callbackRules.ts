import { withinCallingHours } from "./campaignRules";

/**
 * Pure rules of the follow-up when the sales team was busy (client-safe, no
 * I/O): the settings' limits, when the AI may call back, and what a finished
 * call-back means. The queue and the dialer are callbacks.server.ts and
 * callbackEngine.ts.
 */

export const CALLBACK_DEFAULTS = {
  delayMinutes: 15,
  maxAttempts: 2,
  hoursStart: "10:00",
  hoursEnd: "18:00",
  weekdays: [1, 2, 3, 4, 5] as number[],
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type CallbackSettings = { delayMinutes: number; maxAttempts: number; hoursStart: string; hoursEnd: string; weekdays: number[] };

/** Why these follow-up settings cannot be saved, or null when they can. */
export function callbackSettingsError(value: CallbackSettings): string | null {
  if (!Number.isInteger(value.delayMinutes) || value.delayMinutes < 1 || value.delayMinutes > 1440) return "The wait before calling back must be 1 to 1440 minutes.";
  if (!Number.isInteger(value.maxAttempts) || value.maxAttempts < 1 || value.maxAttempts > 5) return "Call-back tries must be 1 to 5.";
  if (!TIME.test(value.hoursStart) || !TIME.test(value.hoursEnd) || value.hoursStart >= value.hoursEnd) return "Call-back hours must be like 10:00 to 18:00, with the end after the start.";
  if (!value.weekdays.length || value.weekdays.some((day) => !Number.isInteger(day) || day < 1 || day > 7)) return "Choose at least one call-back day.";
  return null;
}

const STEP_MS = 5 * 60_000;
const LOOK_AHEAD_MS = 8 * 24 * 3600_000;

/**
 * The first moment at or after `from` that is inside the calling hours
 * (5-minute steps, looking up to 8 days ahead); `from` itself when it already
 * is. Null when the hours never open (no day chosen).
 */
export function nextCallingTime(input: { from: Date; timeZone: string; hoursStart: string; hoursEnd: string; weekdays: readonly number[] }): Date | null {
  for (let offset = 0; offset <= LOOK_AHEAD_MS; offset += STEP_MS) {
    const at = new Date(input.from.getTime() + offset);
    if (withinCallingHours({ now: at, timeZone: input.timeZone, hoursStart: input.hoursStart, hoursEnd: input.hoursEnd, weekdays: input.weekdays })) return offset === 0 ? input.from : at;
  }
  return null;
}

/** The time the AI calls back: the person's choice, else `now` plus the wait, moved into the calling hours. */
export function callbackDueAt(input: { now: Date; chosen: Date | null; delayMinutes: number } & Omit<Parameters<typeof nextCallingTime>[0], "from">): Date | null {
  const base = input.chosen && input.chosen.getTime() > input.now.getTime() ? input.chosen : new Date(input.now.getTime() + input.delayMinutes * 60_000);
  return nextCallingTime({ ...input, from: base });
}

export type CallbackOutcome = { status: "done" | "approved" | "gave_up"; dueAt: Date | null };

/**
 * What a finished call-back means. The hand-off worked: done. Otherwise it is
 * tried again after the wait (inside the hours) until `maxAttempts` calls were
 * made, then it goes back to a person (gave_up).
 */
export function outcomeAfterCallback(input: {
  transferStatus: "transferred" | "failed" | null;
  attempts: number;
  maxAttempts: number;
  now: Date;
  delayMinutes: number;
  timeZone: string;
  hoursStart: string;
  hoursEnd: string;
  weekdays: readonly number[];
}): CallbackOutcome {
  if (input.transferStatus === "transferred") return { status: "done", dueAt: null };
  if (input.attempts >= input.maxAttempts) return { status: "gave_up", dueAt: null };
  const dueAt = callbackDueAt({ now: input.now, chosen: null, delayMinutes: input.delayMinutes, timeZone: input.timeZone, hoursStart: input.hoursStart, hoursEnd: input.hoursEnd, weekdays: input.weekdays });
  return dueAt ? { status: "approved", dueAt } : { status: "gave_up", dueAt: null };
}

export const CALLBACK_STATUS_LABELS = {
  pending: "Needs approval",
  approved: "Approved",
  calling: "Calling back",
  done: "Connected",
  declined: "Declined",
  gave_up: "Needs a person",
} as const;
