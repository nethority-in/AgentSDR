"use client";

import { useCallback, useEffect, useState } from "react";

import * as Button from "@/components/alignui/button";
import * as Input from "@/components/alignui/input";
import * as Textarea from "@/components/alignui/textarea";
import { Callout, Field } from "@/components/settings/SettingsKit";
import { CAMPAIGN_LEAD_STATUS_LABELS } from "@/lib/phoneCalls/campaignRules";
import type { PhoneCampaignLeadStatus, PhoneCampaignStatus } from "@/lib/phoneCalls/schema";

type Counts = Record<PhoneCampaignLeadStatus, number>;
type Campaign = {
  id: string;
  name: string;
  status: PhoneCampaignStatus;
  hoursStart: string;
  hoursEnd: string;
  weekdays: number[];
  gapMinutes: number;
  maxAttempts: number;
  retryAfterMinutes: number;
  counts: Counts;
  total: number;
};
type Lead = { id: string; phone: string; name: string | null; status: PhoneCampaignLeadStatus; attempts: number; summary: string | null };
type Imported = { added: number; duplicates: number; alreadyInCampaign: number; rejected: string[] };

const STATUS_LABEL: Record<PhoneCampaignStatus, string> = { draft: "Draft", active: "Running", paused: "Paused", completed: "Finished" };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", headers: { "Content-Type": "application/json" }, ...init });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data;
}

const importNote = (imported: Imported) =>
  `Added ${imported.added} number${imported.added === 1 ? "" : "s"}` +
  (imported.duplicates + imported.alreadyInCampaign ? `, skipped ${imported.duplicates + imported.alreadyInCampaign} duplicate${imported.duplicates + imported.alreadyInCampaign === 1 ? "" : "s"}` : "") +
  (imported.rejected.length ? `. Not numbers: ${imported.rejected.join(" · ")}` : ".");

function NewCampaign({ onCreated, onCancel }: { onCreated: (id: string, note: string) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [leads, setLeads] = useState("");
  const [hoursStart, setHoursStart] = useState("10:00");
  const [hoursEnd, setHoursEnd] = useState("18:00");
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [gap, setGap] = useState("5");
  const [attempts, setAttempts] = useState("2");
  const [retryHours, setRetryHours] = useState("3");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const data = await call<{ campaign: Campaign; imported: Imported }>("/api/phone-calls/campaigns", {
        method: "POST",
        body: JSON.stringify({
          name, leads, hoursStart, hoursEnd, weekdays,
          gapMinutes: Number(gap), maxAttempts: Number(attempts), retryAfterMinutes: Math.round(Number(retryHours) * 60),
        }),
      });
      onCreated(data.campaign.id, importNote(data.imported));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the campaign.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4 rounded-xl border border-stroke-soft-200 p-4">
      <p className="text-label-sm text-text-strong-950">New call campaign</p>
      <Field label="Campaign name" htmlFor="pc-name">
        <Input.Root size="small">
          <Input.Wrapper>
            <Input.Input id="pc-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Diwali follow-up" />
          </Input.Wrapper>
        </Input.Root>
      </Field>
      <Field label="Numbers to call" htmlFor="pc-leads" description="One per line: the number, then a name if you have one. With the country code, like +91 98765 43210, Asha. You can paste two columns from a spreadsheet.">
        <Textarea.Root id="pc-leads" simple rows={7} value={leads} onChange={(event) => setLeads(event.target.value)} placeholder={"+91 98765 43210, Asha\n+91 91234 56789, Ravi"} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Calling hours from" htmlFor="pc-from" description="In your organization's time zone.">
          <Input.Root size="small"><Input.Wrapper><Input.Input id="pc-from" type="time" value={hoursStart} onChange={(event) => setHoursStart(event.target.value)} /></Input.Wrapper></Input.Root>
        </Field>
        <Field label="Until" htmlFor="pc-to">
          <Input.Root size="small"><Input.Wrapper><Input.Input id="pc-to" type="time" value={hoursEnd} onChange={(event) => setHoursEnd(event.target.value)} /></Input.Wrapper></Input.Root>
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        {DAYS.map((label, index) => {
          const day = index + 1;
          const on = weekdays.includes(day);
          return (
            <button
              key={label}
              type="button"
              onClick={() => setWeekdays(on ? weekdays.filter((value) => value !== day) : [...weekdays, day].sort())}
              className={`h-8 rounded-lg border px-3 text-label-xs ${on ? "border-stroke-strong-950 bg-bg-strong-950 text-text-white-0" : "border-stroke-soft-200 text-text-sub-600"}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Minutes between calls" htmlFor="pc-gap">
          <Input.Root size="small"><Input.Wrapper><Input.Input id="pc-gap" inputMode="numeric" value={gap} onChange={(event) => setGap(event.target.value)} /></Input.Wrapper></Input.Root>
        </Field>
        <Field label="Tries per number" htmlFor="pc-attempts">
          <Input.Root size="small"><Input.Wrapper><Input.Input id="pc-attempts" inputMode="numeric" value={attempts} onChange={(event) => setAttempts(event.target.value)} /></Input.Wrapper></Input.Root>
        </Field>
        <Field label="Try again after (hours)" htmlFor="pc-retry">
          <Input.Root size="small"><Input.Wrapper><Input.Input id="pc-retry" inputMode="decimal" value={retryHours} onChange={(event) => setRetryHours(event.target.value)} /></Input.Wrapper></Input.Root>
        </Field>
      </div>
      {error && <Callout tone="error">{error}</Callout>}
      <div className="flex gap-2">
        <Button.Root variant="primary" mode="filled" size="small" onClick={() => void create()} disabled={busy || !name.trim() || !leads.trim()}>
          {busy ? "Creating…" : "Create campaign"}
        </Button.Root>
        <Button.Root variant="neutral" mode="stroke" size="small" onClick={onCancel} disabled={busy}>Cancel</Button.Root>
      </div>
    </div>
  );
}

function CampaignDetail({ id, ready, note, onBack }: { id: string; ready: boolean; note: string | null; onBack: () => void }) {
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [more, setMore] = useState("");
  const [message, setMessage] = useState<string | null>(note);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await call<{ campaign: Campaign; leads: Lead[] }>(`/api/phone-calls/campaigns/${id}`);
      setCampaign(data.campaign);
      setLeads(data.leads);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the campaign.");
    }
  }, [id]);

  useEffect(() => {
    // Loads once on mount; the state is set after the fetch answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const running = campaign?.status === "active";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void load(), 10_000);
    return () => clearInterval(timer);
  }, [running, load]);

  async function act(action: "start" | "pause") {
    setBusy(true);
    setError(null);
    try {
      await call(`/api/phone-calls/campaigns/${id}`, { method: "PATCH", body: JSON.stringify({ action }) });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }

  async function addNumbers() {
    setBusy(true);
    setError(null);
    try {
      const data = await call<{ imported: Imported }>(`/api/phone-calls/campaigns/${id}`, { method: "PATCH", body: JSON.stringify({ addLeads: more }) });
      setMessage(importNote(data.imported));
      setMore("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add the numbers.");
    } finally {
      setBusy(false);
    }
  }

  if (!campaign) return <p className="text-paragraph-sm text-text-sub-600">{error ?? "Loading…"}</p>;
  const days = campaign.weekdays.map((day) => DAYS[day - 1]).join(", ");
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <button type="button" onClick={onBack} className="w-fit text-label-xs text-text-sub-600 hover:text-text-strong-950">← All campaigns</button>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-label-md text-text-strong-950">{campaign.name}</p>
        <span className="rounded-full bg-bg-weak-50 px-2 py-0.5 text-label-xs text-text-sub-600">{STATUS_LABEL[campaign.status]}</span>
        <div className="ml-auto">
          {running ? (
            <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => void act("pause")} disabled={busy}>Pause</Button.Root>
          ) : (
            <Button.Root variant="primary" mode="filled" size="small" onClick={() => void act("start")} disabled={busy || !ready || campaign.status === "completed"}>
              {campaign.status === "paused" ? "Resume" : "Start calling"}
            </Button.Root>
          )}
        </div>
      </div>
      <p className="text-paragraph-xs text-text-sub-600">
        Calls one number at a time, {campaign.hoursStart}–{campaign.hoursEnd} on {days}, {campaign.gapMinutes} min apart. Up to {campaign.maxAttempts} tries per number, {Math.round(campaign.retryAfterMinutes / 60 * 10) / 10} h between tries.
      </p>
      <div className="flex flex-wrap gap-4 text-paragraph-sm">
        {(Object.keys(CAMPAIGN_LEAD_STATUS_LABELS) as PhoneCampaignLeadStatus[]).map((status) => (
          <span key={status}><span className="text-text-strong-950">{campaign.counts[status]}</span> <span className="text-text-sub-600">{CAMPAIGN_LEAD_STATUS_LABELS[status].toLowerCase()}</span></span>
        ))}
      </div>
      {!ready && <Callout tone="warning">Connect ElevenLabs and choose the number to call from in Settings → Phone calls before starting.</Callout>}
      {message && <Callout tone="info">{message}</Callout>}
      {error && <Callout tone="error">{error}</Callout>}
      <ul className="divide-y divide-stroke-soft-200 rounded-xl border border-stroke-soft-200">
        {leads.map((lead) => (
          <li key={lead.id} className="flex items-start gap-3 p-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label-sm text-text-strong-950">{lead.name ?? lead.phone}</span>
              <span className="block truncate text-paragraph-xs text-text-sub-600">
                {lead.name ? `${lead.phone} · ` : ""}
                {lead.attempts ? `${lead.attempts} ${lead.attempts === 1 ? "try" : "tries"}` : "not called yet"}
              </span>
              {lead.summary && <span className="mt-1 block text-paragraph-xs text-text-sub-600">{lead.summary}</span>}
            </span>
            <span className="shrink-0 text-label-xs text-text-sub-600">{CAMPAIGN_LEAD_STATUS_LABELS[lead.status]}</span>
          </li>
        ))}
      </ul>
      <Field label="Add more numbers" htmlFor="pc-more" description="Numbers already in this campaign are skipped.">
        <Textarea.Root id="pc-more" simple rows={3} value={more} onChange={(event) => setMore(event.target.value)} placeholder="+91 98765 43210, Asha" />
      </Field>
      <div>
        <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => void addNumbers()} disabled={busy || !more.trim()}>Add numbers</Button.Root>
      </div>
    </div>
  );
}

/** AI phone call campaigns: a list of numbers the AI calls one after another inside the calling hours. */
export default function PhoneCampaigns({ ready }: { ready: boolean }) {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [view, setView] = useState<"list" | "new" | { id: string; note: string | null }>("list");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setCampaigns((await call<{ campaigns: Campaign[] }>("/api/phone-calls/campaigns")).campaigns);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the campaigns.");
    }
  }, []);

  useEffect(() => {
    // Loads when the list is shown; the state is set after the fetch answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (view === "list") void load();
  }, [view, load]);

  if (view === "new") return <NewCampaign onCancel={() => setView("list")} onCreated={(id, note) => setView({ id, note })} />;
  if (typeof view === "object") return <CampaignDetail id={view.id} ready={ready} note={view.note} onBack={() => setView("list")} />;

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <p className="text-label-sm text-text-strong-950">Call campaigns</p>
        <div className="ml-auto">
          <Button.Root variant="primary" mode="filled" size="small" onClick={() => setView("new")}>New campaign</Button.Root>
        </div>
      </div>
      {error && <Callout tone="error">{error}</Callout>}
      {campaigns === null ? (
        <p className="text-paragraph-sm text-text-sub-600">Loading…</p>
      ) : campaigns.length === 0 ? (
        <p className="text-paragraph-sm text-text-sub-600">No campaigns yet. Paste a list of numbers and the AI calls them one after another, inside the hours you choose.</p>
      ) : (
        <ul className="divide-y divide-stroke-soft-200 rounded-xl border border-stroke-soft-200">
          {campaigns.map((campaign) => (
            <li key={campaign.id}>
              <button type="button" className="flex w-full items-center gap-3 p-3 text-left hover:bg-bg-weak-50" onClick={() => setView({ id: campaign.id, note: null })}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label-sm text-text-strong-950">{campaign.name}</span>
                  <span className="block truncate text-paragraph-xs text-text-sub-600">
                    {campaign.total} numbers · {campaign.counts.completed} talked · {campaign.counts.pending + campaign.counts.calling} waiting · {campaign.counts.no_answer + campaign.counts.failed} not reached
                  </span>
                </span>
                <span className="shrink-0 text-label-xs text-text-sub-600">{STATUS_LABEL[campaign.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
