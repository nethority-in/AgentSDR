import type { PhoneCallStatus, PhoneCallTranscriptTurn } from "./schema";

/**
 * Pure rules of the AI phone calls: how ElevenLabs'
 * conversation maps to a call row (client-safe, no imports beyond types).
 */

/** ElevenLabs conversation status → ours. */
export function phoneCallStatus(elevenLabsStatus: unknown): PhoneCallStatus {
  switch (elevenLabsStatus) {
    case "initiated":
      return "queued";
    case "in-progress":
      return "in_progress";
    case "processing":
      return "processing";
    case "done":
      return "done";
    case "failed":
      return "failed";
    default:
      return "in_progress";
  }
}

export const PHONE_CALL_STATUS_LABELS: Record<PhoneCallStatus, string> = {
  queued: "Dialing",
  in_progress: "On the call",
  processing: "Finishing up",
  done: "Completed",
  failed: "Failed",
};

/** Whether a call can still change, so it is worth asking ElevenLabs about again. */
export function isPhoneCallOpen(status: PhoneCallStatus): boolean {
  return status === "queued" || status === "in_progress" || status === "processing";
}

type RawTurn = { role?: unknown; message?: unknown; time_in_call_secs?: unknown };

/** The conversation's transcript as our turns: spoken lines only (tool turns have no message). */
export function transcriptFromConversation(raw: unknown): PhoneCallTranscriptTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: PhoneCallTranscriptTurn[] = [];
  for (const item of raw as RawTurn[]) {
    const message = typeof item?.message === "string" ? item.message.trim() : "";
    if (!message) continue;
    turns.push({
      role: item.role === "agent" ? "agent" : "user",
      message,
      atSecs: typeof item.time_in_call_secs === "number" ? item.time_in_call_secs : null,
    });
  }
  return turns;
}

type RawToolTurn = {
  tool_calls?: Array<{ tool_name?: unknown }> | null;
  tool_results?: Array<{ tool_name?: unknown; is_error?: unknown; result_value?: unknown }> | null;
};

const TRANSFER_FAILED = /fail|error|busy|no[ _-]?answer|unreachable|declin|reject|not[ _-]?connect|timeout|timed out/i;

/**
 * Whether the agent handed the call to the sales team, read from the tool
 * turns of the ElevenLabs conversation: null when it never tried,
 * "transferred" when the tool ran without an error, "failed" when it
 * reported one (nobody picked up, busy, refused). Defensive on purpose:
 * anything unreadable counts as transferred only if no result says otherwise.
 */
export function transferFromConversation(raw: unknown): "transferred" | "failed" | null {
  if (!Array.isArray(raw)) return null;
  let tried = false;
  let failed = false;
  for (const item of raw as RawToolTurn[]) {
    if (item?.tool_calls?.some((call) => call?.tool_name === "transfer_to_number")) tried = true;
    for (const result of item?.tool_results ?? []) {
      if (result?.tool_name !== "transfer_to_number") continue;
      tried = true;
      const text = typeof result.result_value === "string" ? result.result_value : JSON.stringify(result.result_value ?? "");
      if (result.is_error === true || TRANSFER_FAILED.test(text)) failed = true;
    }
  }
  if (!tried) return null;
  return failed ? "failed" : "transferred";
}
