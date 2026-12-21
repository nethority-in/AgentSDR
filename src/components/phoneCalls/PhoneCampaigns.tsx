"use client";

import { useCallback, useEffect, useState } from "react";

import * as Button from "@/components/alignui/button";
import * as Input from "@/components/alignui/input";
import * as Textarea from "@/components/alignui/textarea";
import { Frame, FrameHeader, FramePanel } from "@/components/analytics/kit/Frame";
import { Callout, Field } from "@/components/settings/SettingsKit";
import NumbersImport from "./NumbersImport";
import VoicePicker from "./VoicePicker";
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

const appendLines = (current: string, lines: string[]) => [current.trim(), ...lines].filter(Boolean).join("\n");

const STATUS_TONE: Record<PhoneCampaignStatus, string> = {
  draft: "bg-bg-weak-50 text-text-sub-600",
  active: "bg-success-lighter text-success-base",
  paused: "bg-warning-lighter text-warning-base",
  completed: "bg-bg-weak-50 text-text-sub-600",
};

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
  const [voiceId, setVoiceId] = useState("");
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
          gapMinutes: Number(gap), maxAttempts: Number(attempts), retryAfterMinutes: Math.round(Number(retryHours) * 60), voiceId: voiceId || null,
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
    <Frame className="w-full">
      <FrameHeader title="New call campaign" description="The AI calls the numbers one at a time inside the calling hours you set." />
      <FramePanel>
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="flex flex-col gap-4 lg:col-span-2">
            <Field label="Campaign name" htmlFor="pc-name">
              <Input.Root size="small">
                <Input.Wrapper>
                  <Input.Input id="pc-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Diwali follow-up" />
                </Input.Wrapper>
              </Input.Root>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Calling hours from" htmlFor="pc-from">
                <Input.Root size="small"><Input.Wrapper><Input.Input id="pc-from" type="time" value={hoursStart} onChange={(event) => setHoursStart(event.target.value)} /></Input.Wrapper></Input.Root>
              </Field>
              <Field label="Until" htmlFor="pc-to">
                <Input.Root size="small"><Input.Wrapper><Input.Input id="pc-to" type="time" value={hoursEnd} onChange={(event) => setHoursEnd(event.target.value)} /></Input.Wrapper></Input.Root>
              </Field>
            </div>
            <p className="-mt-2 text-paragraph-xs text-text-sub-600">In your organization&apos;s time zone.</p>
            <Field label="Voice" description="The voice the AI speaks with on this campaign's calls. Press Play to hear a sample.">
              <VoicePicker value={voiceId} onChange={setVoiceId} />
            </Field>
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
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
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
          </div>
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-3">
            <NumbersImport onLines={(lines) => setLeads((current) => appendLines(current, lines))} />
            <Field label="Numbers to call" htmlFor="pc-leads" description="One per line: the number, then a name if you have one, like +91 98765 43210, Asha. You can paste two columns from a spreadsheet, or import a file above.">
              <Textarea.Root id="pc-leads" simple rows={10} value={leads} onChange={(event) => setLeads(event.target.value)} placeholder={"+91 98765 43210, Asha\n+91 91234 56789, Ravi"} />
            </Field>
            {leads.trim() && <p className="text-paragraph-xs text-text-sub-600">{leads.split(/\r?\n/).filter((line) => line.trim()).length} lines</p>}
          </div>
        </div>
        {error && <div className="mt-4"><Callout tone="error">{error}</Callout></div>}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button.Root variant="primary" mode="filled" size="small" onClick={() => void create()} disabled={busy || !name.trim() || !leads.trim()}>
            {busy ? "Creating…" : "Create campaign"}
          </Button.Root>
          <Button.Root variant="neutral" mode="stroke" size="small" onClick={onCancel} disabled={busy}>Cancel</Button.Root>
        </div>
      </FramePanel>
    </Frame>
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
    <div className="flex w-full flex-col gap-4">
      <button type="button" onClick={onBack} className="w-fit text-label-xs text-text-sub-600 hover:text-text-strong-950">← All campaigns</button>
      <Frame>
        <FrameHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              <span className="break-words">{campaign.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-label-xs ${STATUS_TONE[campaign.status]}`}>{STATUS_LABEL[campaign.status]}</span>
            </span>
          }
          description={`Calls one number at a time, ${campaign.hoursStart}–${campaign.hoursEnd} on ${days}, ${campaign.gapMinutes} min apart. Up to ${campaign.maxAttempts} tries per number, ${Math.round(campaign.retryAfterMinutes / 60 * 10) / 10} h between tries.`}
          actions={
            running ? (
              <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => void act("pause")} disabled={busy}>Pause</Button.Root>
            ) : (
              <Button.Root variant="primary" mode="filled" size="small" onClick={() => void act("start")} disabled={busy || !ready || campaign.status === "completed"}>
                {campaign.status === "paused" ? "Resume" : "Start calling"}
              </Button.Root>
            )
          }
        />
        <FramePanel>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {(Object.keys(CAMPAIGN_LEAD_STATUS_LABELS) as PhoneCampaignLeadStatus[]).map((status) => (
              <div key={status} className="rounded-xl bg-bg-weak-50 p-3">
                <p className="text-title-h6 text-text-strong-950">{campaign.counts[status]}</p>
                <p className="text-paragraph-xs text-text-sub-600">{CAMPAIGN_LEAD_STATUS_LABELS[status]}</p>
              </div>
            ))}
          </div>
        </FramePanel>
      </Frame>
      {!ready && <Callout tone="warning">Connect ElevenLabs and choose the number to call from in Settings → Phone calls before starting.</Callout>}
      {message && <Callout tone="info">{message}</Callout>}
      {error && <Callout tone="error">{error}</Callout>}
      <div className="grid gap-4 xl:grid-cols-3">
        <Frame className="xl:col-span-2">
          <FrameHeader title="Numbers" description={`${campaign.total} in this campaign`} />
          <FramePanel>
            <ul className="divide-y divide-stroke-soft-200">
              {leads.map((lead) => (
                <li key={lead.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block truncate text-label-sm text-text-strong-950">{lead.name ?? lead.phone}</span>
                    <span className="block truncate text-paragraph-xs text-text-sub-600">
                      {lead.name ? `${lead.phone} · ` : ""}
                      {lead.attempts ? `${lead.attempts} ${lead.attempts === 1 ? "try" : "tries"}` : "not called yet"}
                    </span>
                    {lead.summary && <span className="mt-1 block break-words text-paragraph-xs text-text-sub-600">{lead.summary}</span>}
                  </span>
                  <span className="shrink-0 rounded-full bg-bg-weak-50 px-2 py-0.5 text-label-xs text-text-sub-600">{CAMPAIGN_LEAD_STATUS_LABELS[lead.status]}</span>
                </li>
              ))}
              {leads.length === 0 && <li className="text-paragraph-sm text-text-sub-600">No numbers yet.</li>}
            </ul>
          </FramePanel>
        </Frame>
        <Frame>
          <FrameHeader title="Add more numbers" description="Numbers already in this campaign are skipped." />
          <FramePanel>
            <div className="flex flex-col gap-3">
              <NumbersImport onLines={(lines) => setMore((current) => appendLines(current, lines))} />
              <Field label="Numbers" htmlFor="pc-more">
                <Textarea.Root id="pc-more" simple rows={5} value={more} onChange={(event) => setMore(event.target.value)} placeholder="+91 98765 43210, Asha" />
              </Field>
              <div>
                <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => void addNumbers()} disabled={busy || !more.trim()}>Add numbers</Button.Root>
              </div>
            </div>
          </FramePanel>
        </Frame>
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
    <Frame className="w-full">
      <FrameHeader
        title="Call campaigns"
        description="A list of numbers the AI calls one after another, inside the hours you choose."
        actions={<Button.Root variant="primary" mode="filled" size="small" onClick={() => setView("new")}>New campaign</Button.Root>}
      />
      <FramePanel>
        {error && <div className="mb-3"><Callout tone="error">{error}</Callout></div>}
        {campaigns === null ? (
          <p className="text-paragraph-sm text-text-sub-600">Loading…</p>
        ) : campaigns.length === 0 ? (
          <p className="text-paragraph-sm text-text-sub-600">No campaigns yet. Create one, paste or import a list of numbers, and the AI calls them one after another.</p>
        ) : (
          <ul className="divide-y divide-stroke-soft-200">
            {campaigns.map((campaign) => {
              const done = campaign.total ? Math.round(((campaign.total - campaign.counts.pending - campaign.counts.calling) / campaign.total) * 100) : 0;
              return (
                <li key={campaign.id}>
                  <button type="button" className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 py-3 text-left hover:bg-bg-weak-50" onClick={() => setView({ id: campaign.id, note: null })}>
                    <span className="min-w-0 flex-1 basis-56">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="break-words text-label-sm text-text-strong-950">{campaign.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-label-xs ${STATUS_TONE[campaign.status]}`}>{STATUS_LABEL[campaign.status]}</span>
                      </span>
                      <span className="mt-1 block text-paragraph-xs text-text-sub-600">
                        {campaign.total} numbers · {campaign.counts.completed} talked · {campaign.counts.pending + campaign.counts.calling} waiting · {campaign.counts.no_answer + campaign.counts.failed} not reached
                      </span>
                    </span>
                    <span className="flex w-full items-center gap-2 sm:w-44">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-bg-soft-200"><span className="block h-full rounded-full bg-stroke-strong-950" style={{ width: `${done}%` }} /></span>
                      <span className="w-9 text-right text-label-xs text-text-sub-600">{done}%</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </FramePanel>
    </Frame>
  );
}
