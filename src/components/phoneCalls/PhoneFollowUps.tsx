"use client";

import { useCallback, useEffect, useState } from "react";

import * as Button from "@/components/alignui/button";
import { Frame, FrameHeader, FramePanel } from "@/components/analytics/kit/Frame";
import { Callout } from "@/components/settings/SettingsKit";
import { CALLBACK_STATUS_LABELS } from "@/lib/phoneCalls/callbackRules";
import type { PhoneCallbackStatus } from "@/lib/phoneCalls/schema";

type Callback = {
  id: string;
  phone: string;
  name: string | null;
  status: PhoneCallbackStatus;
  dueAt: string | null;
  attempts: number;
  summary: string | null;
  createdAt: string;
};

const TONE: Record<PhoneCallbackStatus, string> = {
  pending: "bg-warning-lighter text-warning-base",
  gave_up: "bg-warning-lighter text-warning-base",
  approved: "bg-information-lighter text-information-base",
  calling: "bg-information-lighter text-information-base",
  done: "bg-success-lighter text-success-base",
  declined: "bg-bg-weak-50 text-text-sub-600",
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

/** A local "YYYY-MM-DDTHH:mm" for a datetime-local input. */
const localInput = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", headers: { "Content-Type": "application/json" }, ...init });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data;
}

/**
 * People who said yes to talking to the sales team while nobody was free. A
 * person approves (optionally choosing the time) and the AI calls them back
 * and tries the hand-off again; or declines.
 */
export default function PhoneFollowUps({ onCount }: { onCount?: (open: number) => void }) {
  const [items, setItems] = useState<Callback[] | null>(null);
  const [times, setTimes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await call<{ callbacks: Callback[] }>("/api/phone-calls/callbacks");
      setItems(data.callbacks);
      onCount?.(data.callbacks.filter((item) => item.status === "pending" || item.status === "gave_up").length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the follow-ups.");
    }
  }, [onCount]);

  useEffect(() => {
    // Loads on mount and every 15 s; the state is set after the fetch answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, [load]);

  async function act(id: string, action: "approve" | "decline") {
    setBusyId(id);
    setError(null);
    try {
      const at = times[id] ? new Date(times[id]).toISOString() : undefined;
      await call(`/api/phone-calls/callbacks/${id}`, { method: "PATCH", body: JSON.stringify({ action, at }) });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That did not work.");
    } finally {
      setBusyId(null);
    }
  }

  const needsPerson = (items ?? []).filter((item) => item.status === "pending" || item.status === "gave_up");
  const rest = (items ?? []).filter((item) => item.status !== "pending" && item.status !== "gave_up");
  return (
    <div className="flex w-full flex-col gap-4">
      {error && <Callout tone="error">{error}</Callout>}
      <Frame>
        <FrameHeader
          title="Action required"
          description="They said yes to talking to the sales team, but nobody could take the call. Approve and the AI calls them back and connects them."
        />
        <FramePanel>
          {items === null ? (
            <p className="text-paragraph-sm text-text-sub-600">Loading…</p>
          ) : needsPerson.length === 0 ? (
            <p className="text-paragraph-sm text-text-sub-600">Nothing waiting. When the sales team is busy and a person wanted to be connected, it shows up here.</p>
          ) : (
            <ul className="divide-y divide-stroke-soft-200">
              {needsPerson.map((item) => (
                <li key={item.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 md:flex-row md:items-start">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-label-sm text-text-strong-950">
                      <span className="break-words">{item.name ?? item.phone}</span>
                      <span className={`rounded-full px-2 py-0.5 text-label-xs ${TONE[item.status]}`}>{CALLBACK_STATUS_LABELS[item.status]}</span>
                    </p>
                    <p className="text-paragraph-xs text-text-sub-600">
                      {item.name ? `${item.phone} · ` : ""}
                      {item.status === "gave_up" ? `The AI tried ${item.attempts} times and the team was busy again. ` : "Wanted to be connected to sales. "}
                      {when(item.createdAt)}
                    </p>
                    {item.summary && <p className="mt-1 break-words text-paragraph-xs text-text-sub-600">{item.summary}</p>}
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1 text-label-xs text-text-sub-600">
                      Call back at (optional)
                      <input
                        type="datetime-local"
                        min={localInput(new Date())}
                        value={times[item.id] ?? ""}
                        onChange={(event) => setTimes((current) => ({ ...current, [item.id]: event.target.value }))}
                        className="h-8 rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-2 text-paragraph-xs text-text-strong-950"
                      />
                    </label>
                    <Button.Root variant="primary" mode="filled" size="small" disabled={busyId === item.id} onClick={() => void act(item.id, "approve")}>Approve</Button.Root>
                    <Button.Root variant="neutral" mode="stroke" size="small" disabled={busyId === item.id} onClick={() => void act(item.id, "decline")}>Decline</Button.Root>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </FramePanel>
      </Frame>
      {rest.length > 0 && (
        <Frame>
          <FrameHeader title="Handled" description="Approved follow-ups and what came of them." />
          <FramePanel>
            <ul className="divide-y divide-stroke-soft-200">
              {rest.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block truncate text-label-sm text-text-strong-950">{item.name ?? item.phone}</span>
                    <span className="block truncate text-paragraph-xs text-text-sub-600">
                      {item.name ? `${item.phone} · ` : ""}
                      {item.status === "approved" && item.dueAt ? `Calls back ${when(item.dueAt)}` : item.attempts ? `${item.attempts} ${item.attempts === 1 ? "call-back" : "call-backs"}` : when(item.createdAt)}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-label-xs ${TONE[item.status]}`}>{CALLBACK_STATUS_LABELS[item.status]}</span>
                </li>
              ))}
            </ul>
          </FramePanel>
        </Frame>
      )}
    </div>
  );
}
