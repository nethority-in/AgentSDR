import { describe, expect, test } from "bun:test";
import { isPhoneCallOpen, phoneCallStatus, transcriptFromConversation, transferFromConversation } from "./rules";

describe("phoneCallStatus", () => {
  test("maps ElevenLabs' statuses", () => {
    expect(phoneCallStatus("initiated")).toBe("queued");
    expect(phoneCallStatus("in-progress")).toBe("in_progress");
    expect(phoneCallStatus("processing")).toBe("processing");
    expect(phoneCallStatus("done")).toBe("done");
    expect(phoneCallStatus("failed")).toBe("failed");
  });
  test("open until done or failed", () => {
    expect(isPhoneCallOpen("queued")).toBe(true);
    expect(isPhoneCallOpen("done")).toBe(false);
    expect(isPhoneCallOpen("failed")).toBe(false);
  });
});

describe("transcriptFromConversation", () => {
  test("keeps spoken lines only", () => {
    expect(
      transcriptFromConversation([
        { role: "agent", message: "Hi", time_in_call_secs: 0 },
        { role: "user", message: "  Hello ", time_in_call_secs: 2 },
        { role: "agent", message: null },
      ]),
    ).toEqual([
      { role: "agent", message: "Hi", atSecs: 0 },
      { role: "user", message: "Hello", atSecs: 2 },
    ]);
  });
  test("not an array", () => expect(transcriptFromConversation(null)).toEqual([]));
});

describe("transferFromConversation", () => {
  test("never tried", () => expect(transferFromConversation([{ role: "agent", message: "Hi" }])).toBeNull());
  test("a transfer that ran", () =>
    expect(transferFromConversation([{ tool_calls: [{ tool_name: "transfer_to_number" }], tool_results: [{ tool_name: "transfer_to_number", is_error: false, result_value: "Transfer initiated" }] }])).toBe("transferred"));
  test("a transfer nobody answered", () =>
    expect(transferFromConversation([{ tool_results: [{ tool_name: "transfer_to_number", is_error: false, result_value: "Transfer failed: no answer" }] }])).toBe("failed"));
  test("a tool error", () =>
    expect(transferFromConversation([{ tool_results: [{ tool_name: "transfer_to_number", is_error: true, result_value: "x" }] }])).toBe("failed"));
  test("not an array", () => expect(transferFromConversation(null)).toBeNull());
});
