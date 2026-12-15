"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import * as Button from "@/components/alignui/button";
import * as Input from "@/components/alignui/input";
import { Callout, Field } from "@/components/settings/SettingsKit";
import {
  DEFAULT_PROVIDER_ORDER,
  MEETING_PROVIDER_LABELS,
  type MeetingLinkSettings,
  type MeetingProviderKey,
} from "@/lib/meetingProviders/contract";

type Loaded = { settings: MeetingLinkSettings; connected: Record<MeetingProviderKey, boolean>; googleWorkspace: boolean };

const DAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

/**
 * Which provider creates the meeting a lead agrees to: turn Google Meet, Zoom
 * and Teams on, and order them (the first one that is on and connected makes
 * each meeting). Nothing on = Cal.com as before.
 */
export default function MeetingLinksSettings() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [order, setOrder] = useState<MeetingProviderKey[]>([...DEFAULT_PROVIDER_ORDER]);
  const [enabled, setEnabled] = useState<Set<MeetingProviderKey>>(new Set());
  const [googleHost, setGoogleHost] = useState("");
  const [hoursStart, setHoursStart] = useState("10:00");
  const [hoursEnd, setHoursEnd] = useState("18:00");
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [minutes, setMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/meeting-links/settings", { cache: "no-store" });
        const data = (await response.json().catch(() => ({}))) as Loaded & { error?: string };
        if (!response.ok) throw new Error(data.error ?? `Could not load (${response.status})`);
        setLoaded(data);
        const on = data.settings.providers;
        setEnabled(new Set(on));
        setOrder([...on, ...DEFAULT_PROVIDER_ORDER.filter((provider) => !on.includes(provider))]);
        setGoogleHost(data.settings.googleHostEmail ?? "");
        setHoursStart(data.settings.hoursStart);
        setHoursEnd(data.settings.hoursEnd);
        setWeekdays(data.settings.weekdays);
        setMinutes(data.settings.meetingMinutes);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not load the settings.");
      }
    })();
  }, []);

  function move(provider: MeetingProviderKey, by: -1 | 1) {
    setOrder((current) => {
      const index = current.indexOf(provider);
      const target = index + by;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/meeting-links/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providers: order.filter((provider) => enabled.has(provider)),
          googleHostEmail: googleHost.trim() || null,
          hoursStart,
          hoursEnd,
          weekdays,
          meetingMinutes: minutes,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not save (${response.status})`);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <p className="text-paragraph-sm text-text-sub-600">{error ?? "Loading…"}</p>;

  const hint = (provider: MeetingProviderKey): string => {
    if (provider === "google_meet")
      return loaded.googleWorkspace
        ? "Uses your Google Workspace connection. Its domain-wide delegation must also allow calendar.events and calendar.freebusy."
        : "Needs Google Workspace connected (Settings → Email → Connection) and its delegation to allow calendar.events and calendar.freebusy.";
    if (provider === "zoom") return loaded.connected.zoom ? "Connected below." : "Enter your Zoom app's credentials below.";
    return loaded.connected.teams ? "Connected below." : "Enter your Microsoft app's credentials below.";
  };

  return (
    <div className="flex flex-col gap-5">
      <Callout tone="info" title="How it works">
        When a lead agrees to a time, the first provider below that is turned on and connected creates the meeting and its join link. If it fails, the next one
        is tried. With none turned on, meetings are booked through Cal.com as before.
      </Callout>

      <ul className="divide-y divide-stroke-soft-200 rounded-xl border border-stroke-soft-200">
        {order.map((provider, index) => (
          <li key={provider} className="flex flex-wrap items-center gap-3 p-3">
            <span className="w-5 text-label-sm text-text-sub-600">{index + 1}</span>
            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-4"
                checked={enabled.has(provider)}
                onChange={(event) =>
                  setEnabled((current) => {
                    const next = new Set(current);
                    if (event.target.checked) next.add(provider);
                    else next.delete(provider);
                    return next;
                  })
                }
              />
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-label-sm text-text-strong-950">
                  {MEETING_PROVIDER_LABELS[provider]}
                  <span className={`text-label-xs ${loaded.connected[provider] ? "text-success-base" : "text-text-sub-600"}`}>
                    {loaded.connected[provider] ? "Connected" : "Not connected"}
                  </span>
                </span>
                <span className="block text-paragraph-xs text-text-sub-600">{hint(provider)}</span>
              </span>
            </label>
            <div className="flex gap-1">
              <Button.Root variant="neutral" mode="ghost" size="xsmall" disabled={index === 0} onClick={() => move(provider, -1)} aria-label={`Move ${MEETING_PROVIDER_LABELS[provider]} up`}>
                Up
              </Button.Root>
              <Button.Root variant="neutral" mode="ghost" size="xsmall" disabled={index === order.length - 1} onClick={() => move(provider, 1)} aria-label={`Move ${MEETING_PROVIDER_LABELS[provider]} down`}>
                Down
              </Button.Root>
            </div>
          </li>
        ))}
      </ul>

      <Field label="Google Meet host" htmlFor="google-host" optional description="The Google Workspace user whose calendar the Meet meetings are created on. Needed to use Google Meet.">
        <Input.Root size="small">
          <Input.Wrapper>
            <Input.Input id="google-host" value={googleHost} onChange={(event) => setGoogleHost(event.target.value)} placeholder="you@yourcompany.com" />
          </Input.Wrapper>
        </Input.Root>
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Bookable from" htmlFor="hours-start" description="In your organization's time zone.">
          <Input.Root size="small">
            <Input.Wrapper>
              <Input.Input id="hours-start" type="time" value={hoursStart} onChange={(event) => setHoursStart(event.target.value)} />
            </Input.Wrapper>
          </Input.Root>
        </Field>
        <Field label="Bookable until" htmlFor="hours-end">
          <Input.Root size="small">
            <Input.Wrapper>
              <Input.Input id="hours-end" type="time" value={hoursEnd} onChange={(event) => setHoursEnd(event.target.value)} />
            </Input.Wrapper>
          </Input.Root>
        </Field>
        <Field label="Meeting length (minutes)" htmlFor="minutes">
          <Input.Root size="small">
            <Input.Wrapper>
              <Input.Input id="minutes" type="number" min={10} max={120} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
            </Input.Wrapper>
          </Input.Root>
        </Field>
      </div>

      <Field label="Days">
        <div className="flex flex-wrap gap-2">
          {DAYS.map((day) => (
            <label key={day.value} className="flex items-center gap-1 text-paragraph-sm">
              <input
                type="checkbox"
                checked={weekdays.includes(day.value)}
                onChange={(event) => setWeekdays((current) => (event.target.checked ? [...current, day.value] : current.filter((value) => value !== day.value)))}
              />
              {day.label}
            </label>
          ))}
        </div>
      </Field>

      {error && <Callout tone="error">{error}</Callout>}
      {saved && <Callout tone="success">Saved.</Callout>}
      <div className="flex items-center gap-3">
        <Button.Root variant="primary" mode="filled" size="small" onClick={() => void save()} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button.Root>
        <Link href="/settings/whatsapp-connection" className="text-paragraph-xs text-text-sub-600 underline">
          Cal.com settings
        </Link>
      </div>
    </div>
  );
}
