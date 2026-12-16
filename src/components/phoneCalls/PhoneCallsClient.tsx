"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import * as Button from "@/components/alignui/button";
import * as Input from "@/components/alignui/input";
import { Callout, Field } from "@/components/settings/SettingsKit";
import { isPhoneCallOpen, PHONE_CALL_STATUS_LABELS } from "@/lib/phoneCalls/rules";
import type { PhoneCallStatus, PhoneCallTranscriptTurn } from "@/lib/phoneCalls/schema";

type CallRow = {
  id: string;
  toNumber: string;
  contactName: string | null;
  fromNumber: string | null;
  status: PhoneCallStatus;
  durationSecs: number | null;
  summary: string | null;
  transferStatus: "transferred" | "failed" | null;
  transcript: PhoneCallTranscriptTurn[] | null;
  error: string | null;
  createdAt: string;
};

const duration = (secs: number | null) => (secs === null ? "" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`);

/** AI phone calls: dial a number, watch the call, read the summary and transcript afterwards. */
export default function PhoneCallsClient({ ready, canSetUp }: { ready: boolean; canSetUp: boolean }) {
  const [calls, setCalls] = useState<CallRow[]>([]);
  const [to, setTo] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/phone-calls", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as { calls?: CallRow[]; error?: string };
      if (response.ok && data.calls) setCalls(data.calls);
    } catch {}
  }, []);

  useEffect(() => {
    // Loads once on mount; the state is set after the fetch answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const anyOpen = calls.some((call) => isPhoneCallOpen(call.status));
  useEffect(() => {
    if (!anyOpen) return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [anyOpen, load]);

  async function dial() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/phone-calls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, contactName: name }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not place the call (${response.status})`);
      setTo("");
      setName("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not place the call.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {!ready && (
        <Callout
          tone="warning"
          title="Set up phone calling first"
          action={
            canSetUp ? (
              <Button.Root asChild variant="primary" mode="filled" size="small">
                <Link href="/settings/phone-calling">Open settings</Link>
              </Button.Root>
            ) : undefined
          }
        >
          Connect ElevenLabs and choose the number the AI calls from{canSetUp ? "" : ". Ask an owner or admin to do this in Settings → Phone calls"}.
        </Callout>
      )}

      <div className="flex max-w-3xl flex-col gap-3 rounded-xl border border-stroke-soft-200 p-4">
        <p className="text-label-sm text-text-strong-950">Call a number with the AI agent</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone number" htmlFor="call-to" description="With the country code, like +91 98765 43210.">
            <Input.Root size="small">
              <Input.Wrapper>
                <Input.Input id="call-to" value={to} onChange={(event) => setTo(event.target.value)} placeholder="+91 98765 43210" inputMode="tel" />
              </Input.Wrapper>
            </Input.Root>
          </Field>
          <Field label="Their name" htmlFor="call-name" optional description="The AI uses it to greet them.">
            <Input.Root size="small">
              <Input.Wrapper>
                <Input.Input id="call-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
              </Input.Wrapper>
            </Input.Root>
          </Field>
        </div>
        {error && <Callout tone="error">{error}</Callout>}
        <div>
          <Button.Root variant="primary" mode="filled" size="small" onClick={() => void dial()} disabled={busy || !ready || !to.trim()}>
            {busy ? "Calling…" : "Call now"}
          </Button.Root>
        </div>
        <p className="text-paragraph-xs text-text-sub-600">
          The AI tells people it is an AI if they ask. Only call people you may lawfully call, and test with your own number first.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-label-sm text-text-strong-950">Calls</p>
        {calls.length === 0 ? (
          <p className="text-paragraph-sm text-text-sub-600">No calls yet.</p>
        ) : (
          <ul className="divide-y divide-stroke-soft-200 rounded-xl border border-stroke-soft-200">
            {calls.map((call) => (
              <li key={call.id} className="p-3">
                <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpenId(openId === call.id ? null : call.id)}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label-sm text-text-strong-950">{call.contactName ?? call.toNumber}</span>
                    <span className="block truncate text-paragraph-xs text-text-sub-600">
                      {call.contactName ? `${call.toNumber} · ` : ""}
                      {new Date(call.createdAt).toLocaleString()}
                      {call.durationSecs !== null ? ` · ${duration(call.durationSecs)}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {call.transferStatus === "transferred" && <span className="rounded-full bg-success-lighter px-2 py-0.5 text-label-xs text-success-base">Connected to sales</span>}
                    {call.transferStatus === "failed" && <span className="rounded-full bg-warning-lighter px-2 py-0.5 text-label-xs text-warning-base">Needs follow-up</span>}
                    <span className="text-label-xs text-text-sub-600">{PHONE_CALL_STATUS_LABELS[call.status]}</span>
                  </span>
                </button>
                {openId === call.id && (
                  <div className="mt-3 flex flex-col gap-2 text-paragraph-sm">
                    {call.error && <Callout tone="error">{call.error}</Callout>}
                    {call.summary && (
                      <p>
                        <span className="text-label-xs text-text-sub-600">Summary: </span>
                        {call.summary}
                      </p>
                    )}
                    {call.transcript?.length ? (
                      <div className="flex flex-col gap-1">
                        {call.transcript.map((turn, index) => (
                          <p key={index}>
                            <span className="text-label-xs text-text-sub-600">{turn.role === "agent" ? "AI" : "Them"}: </span>
                            {turn.message}
                          </p>
                        ))}
                      </div>
                    ) : (
                      !call.error && <p className="text-text-sub-600">The transcript appears when the call ends.</p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
