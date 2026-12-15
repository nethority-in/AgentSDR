import type { PhoneCallStatus, PhoneCampaignLeadStatus } from "./schema";

/**
 * Pure rules of AI phone call campaigns: reading a pasted list of numbers,
 * the calling hours, and what a finished call means for its number (no I/O;
 * client-safe). The engine is campaignEngine.ts.
 */

export type ParsedLead = { phone: string; name: string | null };

/**
 * "+91 98765 43210, Asha" or "Asha, 98765 43210" per line (comma, semicolon or
 * tab). The field with at least 7 digits is the number, the other the name.
 * `normalize` turns it into E.164 (null = not a number). Duplicates in the
 * paste are dropped; lines that are not numbers are returned as rejected.
 */
export function parseLeadLines(text: string, normalize: (raw: string) => string | null): { leads: ParsedLead[]; rejected: string[]; duplicates: number } {
  const leads: ParsedLead[] = [];
  const rejected: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const fields = line.split(/[,;\t]/).map((field) => field.trim()).filter(Boolean);
    const digitsOf = (field: string) => field.replace(/\D/g, "").length;
    const phoneField = fields.find((field) => digitsOf(field) >= 7 && !/[a-z]{3,}/i.test(field));
    const phone = phoneField ? normalize(phoneField) : null;
    if (!phone) {
      // A header row ("Phone, Name") is skipped quietly; anything else is reported.
      if (!/^(phone|mobile|number|name)\b/i.test(line)) rejected.push(line);
      continue;
    }
    if (seen.has(phone)) {
      duplicates += 1;
      continue;
    }
    seen.add(phone);
    const name = fields.find((field) => field !== phoneField)?.slice(0, 120) || null;
    leads.push({ phone, name });
  }
  return { leads, rejected, duplicates };
}

/** The local weekday (1 = Monday … 7) and minutes since midnight in a time zone. */
function localClock(at: Date, timeZone: string): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")) + 1;
  return { weekday, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const minutesOf = (time: string) => {
  const [hour, minute] = time.split(":").map(Number);
  return (hour ?? 0) * 60 + (minute ?? 0);
};

export function withinCallingHours(input: { now: Date; timeZone: string; hoursStart: string; hoursEnd: string; weekdays: readonly number[] }): boolean {
  const { weekday, minutes } = localClock(input.now, input.timeZone);
  return input.weekdays.includes(weekday) && minutes >= minutesOf(input.hoursStart) && minutes < minutesOf(input.hoursEnd);
}

/** A call shorter than this was not a conversation: nobody picked up, or it hung up at once. */
export const ANSWERED_MIN_SECS = 20;

export type CallOutcome = { status: PhoneCampaignLeadStatus; nextAttemptAt: Date | null };

/**
 * What a finished (or failed) call means for its number. A conversation
 * completes it; otherwise it is dialed again after `retryAfterMinutes` until
 * `maxAttempts` dials have been made, then it ends as no answer (the call
 * connected but was not a conversation) or failed (the call could not be placed).
 */
export function outcomeAfterCall(input: {
  callStatus: PhoneCallStatus;
  durationSecs: number | null;
  attempts: number;
  maxAttempts: number;
  retryAfterMinutes: number;
  now: Date;
}): CallOutcome {
  if (input.callStatus === "done" && (input.durationSecs ?? 0) >= ANSWERED_MIN_SECS) return { status: "completed", nextAttemptAt: null };
  if (input.attempts < input.maxAttempts) return { status: "pending", nextAttemptAt: new Date(input.now.getTime() + input.retryAfterMinutes * 60_000) };
  return { status: input.callStatus === "failed" ? "failed" : "no_answer", nextAttemptAt: null };
}

export const CAMPAIGN_LEAD_STATUS_LABELS: Record<PhoneCampaignLeadStatus, string> = {
  pending: "Waiting",
  calling: "Calling",
  completed: "Talked",
  no_answer: "No answer",
  failed: "Failed",
};

export const MAX_LEADS_PER_PASTE = 2000;
