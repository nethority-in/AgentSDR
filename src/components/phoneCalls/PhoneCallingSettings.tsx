"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import * as Button from "@/components/alignui/button";
import * as Input from "@/components/alignui/input";
import { Callout, Field } from "@/components/settings/SettingsKit";
import TelephonyProviderGuide from "./TelephonyProviderGuide";

type NumberOption = { id: string; number: string; label: string; provider: string };
type VoiceOption = { id: string; name: string; gender: string; accent: string; description: string };
type Loaded = {
  connected: boolean;
  settings: {
    phoneNumberId: string | null;
    agentName: string | null;
    openingLine: string | null;
    instructions: string | null;
    voiceId: string | null;
    transferNumber: string | null;
    callbackDelayMinutes: number;
    callbackMaxAttempts: number;
    callbackHoursStart: string;
    callbackHoursEnd: string;
    callbackWeekdays: number[];
  } | null;
  voices: VoiceOption[];
  numbers: NumberOption[];
  numbersError: string | null;
};

/**
 * Settings → Phone calls: which ElevenLabs number the AI calls from and how it
 * introduces itself. The telephony keys (Twilio or a SIP trunk) are entered in
 * ElevenLabs, where the number is imported; only the ElevenLabs key is here.
 */
export default function PhoneCallingSettings() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [agentName, setAgentName] = useState("");
  const [openingLine, setOpeningLine] = useState("");
  const [instructions, setInstructions] = useState("");
  const [voiceId, setVoiceId] = useState("");
  const [transferNumber, setTransferNumber] = useState("");
  const [cbDelay, setCbDelay] = useState("15");
  const [cbTries, setCbTries] = useState("2");
  const [cbFrom, setCbFrom] = useState("10:00");
  const [cbTo, setCbTo] = useState("18:00");
  const [cbDays, setCbDays] = useState<number[]>([1, 2, 3, 4, 5]);

  async function load() {
    setError(null);
    try {
      const response = await fetch("/api/phone-calls/settings", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as Loaded & { error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not load (${response.status})`);
      setLoaded(data);
      setPhoneNumberId(data.settings?.phoneNumberId ?? "");
      setAgentName(data.settings?.agentName ?? "");
      setOpeningLine(data.settings?.openingLine ?? "");
      setInstructions(data.settings?.instructions ?? "");
      setVoiceId(data.settings?.voiceId ?? "");
      setTransferNumber(data.settings?.transferNumber ?? "");
      setCbDelay(String(data.settings?.callbackDelayMinutes ?? 15));
      setCbTries(String(data.settings?.callbackMaxAttempts ?? 2));
      setCbFrom(data.settings?.callbackHoursStart ?? "10:00");
      setCbTo(data.settings?.callbackHoursEnd ?? "18:00");
      setCbDays(data.settings?.callbackWeekdays ?? [1, 2, 3, 4, 5]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the settings.");
    }
  }

  useEffect(() => {
    // Loads once on mount; the state is set after the fetch answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/phone-calls/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumberId: phoneNumberId || null, agentName, openingLine, instructions, voiceId: voiceId || null,
          transferNumber,
          callbackDelayMinutes: Number(cbDelay),
          callbackMaxAttempts: Number(cbTries),
          callbackHoursStart: cbFrom,
          callbackHoursEnd: cbTo,
          callbackWeekdays: cbDays,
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

  if (!loaded.connected) {
    return (
      <div className="flex flex-col gap-5">
        <Callout
          tone="warning"
          title="Step 1: connect ElevenLabs"
          action={
            <Button.Root asChild variant="primary" mode="filled" size="small">
              <Link href="/settings/ai">Open AI provider</Link>
            </Button.Root>
          }
        >
          The AI speaks on phone calls through ElevenLabs Agents. On the AI provider page, find &ldquo;Voice agent (ElevenLabs)&rdquo;, paste your ElevenLabs API
          key and save. Then come back here to choose the number.
        </Callout>
        <TelephonyProviderGuide />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <TelephonyProviderGuide />

      <Field
        label="Call from"
        htmlFor="phone-number"
        description={loaded.numbersError ?? (loaded.numbers.length ? "The number leads see when the AI calls." : "No numbers found in your ElevenLabs account yet.")}
        error={loaded.numbersError}
      >
        <select
          id="phone-number"
          value={phoneNumberId}
          onChange={(event) => setPhoneNumberId(event.target.value)}
          className="h-9 w-full rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-2 text-paragraph-sm text-text-strong-950"
        >
          <option value="">Choose a number…</option>
          {loaded.numbers.map((number) => (
            <option key={number.id} value={number.id}>
              {number.number || number.id}
              {number.label ? ` · ${number.label}` : ""}
              {number.provider ? ` (${number.provider})` : ""}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Agent name" htmlFor="agent-name" optional description="What the AI calls itself. Leave empty for the default.">
        <Input.Root size="small">
          <Input.Wrapper>
            <Input.Input id="agent-name" value={agentName} onChange={(event) => setAgentName(event.target.value)} maxLength={60} />
          </Input.Wrapper>
        </Input.Root>
      </Field>

      <Field
        label="Opening line"
        htmlFor="opening-line"
        optional
        description="Said the moment they pick up. Use {{firstName}} and {{agentName}}. Empty: “Hi, is this <first name>? This is <agent>.”"
      >
        <Input.Root size="small">
          <Input.Wrapper>
            <Input.Input id="opening-line" value={openingLine} onChange={(event) => setOpeningLine(event.target.value)} maxLength={300} />
          </Input.Wrapper>
        </Input.Root>
      </Field>

      <Field
        label="Voice"
        htmlFor="phone-voice"
        optional
        description={loaded.voices.length ? "The voice the AI speaks with, from your ElevenLabs account. Pick a female or male voice to match the agent's name." : "No voices found in your ElevenLabs account yet. Add one in ElevenLabs → Voices, then reload."}
      >
        <select
          id="phone-voice"
          value={voiceId}
          onChange={(event) => setVoiceId(event.target.value)}
          className="h-9 w-full rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-2 text-paragraph-sm text-text-strong-950"
        >
          <option value="">Default voice</option>
          {loaded.voices.map((voice) => (
            <option key={voice.id} value={voice.id}>
              {voice.name}
              {voice.gender ? ` · ${voice.gender}` : ""}
              {voice.accent ? ` · ${voice.accent}` : ""}
            </option>
          ))}
        </select>
      </Field>

      <Field
        label="Sales team number"
        htmlFor="transfer-number"
        optional
        description="When a person says yes to talking to your team, the AI connects the call to this number and leaves it. If nobody picks up, the call is marked “Needs follow-up”. Empty: no hand-off."
      >
        <Input.Root size="small">
          <Input.Wrapper>
            <Input.Input id="transfer-number" inputMode="tel" value={transferNumber} onChange={(event) => setTransferNumber(event.target.value)} placeholder="+91 98765 43210" maxLength={30} />
          </Input.Wrapper>
        </Input.Root>
      </Field>

      {transferNumber.trim() && (
        <div className="flex flex-col gap-4 rounded-xl border border-stroke-soft-200 p-4">
          <div>
            <p className="text-label-sm text-text-strong-950">When the sales team is busy</p>
            <p className="mt-0.5 text-paragraph-xs text-text-sub-600">
              If the hand-off fails, the AI tells them the team is busy and ends the call. It then appears in Phone calls → Follow-ups for a person to approve. After approval the AI calls them back by these rules.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Call back after (minutes)" htmlFor="cb-delay" description="Counted from the approval, unless the person picks a time.">
              <Input.Root size="small"><Input.Wrapper><Input.Input id="cb-delay" inputMode="numeric" value={cbDelay} onChange={(event) => setCbDelay(event.target.value)} /></Input.Wrapper></Input.Root>
            </Field>
            <Field label="Call-back tries" htmlFor="cb-tries" description="If the team is busy every time, it goes back to a person.">
              <Input.Root size="small"><Input.Wrapper><Input.Input id="cb-tries" inputMode="numeric" value={cbTries} onChange={(event) => setCbTries(event.target.value)} /></Input.Wrapper></Input.Root>
            </Field>
            <Field label="Call-back hours from" htmlFor="cb-from" description="In your organization's time zone. Outside them, it waits for the next opening.">
              <Input.Root size="small"><Input.Wrapper><Input.Input id="cb-from" type="time" value={cbFrom} onChange={(event) => setCbFrom(event.target.value)} /></Input.Wrapper></Input.Root>
            </Field>
            <Field label="Until" htmlFor="cb-to">
              <Input.Root size="small"><Input.Wrapper><Input.Input id="cb-to" type="time" value={cbTo} onChange={(event) => setCbTo(event.target.value)} /></Input.Wrapper></Input.Root>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, index) => {
              const day = index + 1;
              const on = cbDays.includes(day);
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setCbDays(on ? cbDays.filter((value) => value !== day) : [...cbDays, day].sort())}
                  className={`h-8 rounded-lg border px-3 text-label-xs ${on ? "border-stroke-strong-950 bg-bg-strong-950 text-text-white-0" : "border-stroke-soft-200 text-text-sub-600"}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <Field
        label="Instructions for phone calls"
        htmlFor="phone-instructions"
        optional
        description="What the calls are for: who you are, what you offer, what a good outcome is, and what the AI must never say. Added to your calling instructions (Settings → Instructions → Calling). Documents in CRM → Knowledge marked “Always include” are given to the AI too, so put product facts there."
      >
        <textarea
          id="phone-instructions"
          value={instructions}
          onChange={(event) => setInstructions(event.target.value)}
          rows={7}
          maxLength={8000}
          className="w-full rounded-lg border border-stroke-soft-200 bg-bg-white-0 p-2.5 text-paragraph-sm text-text-strong-950"
        />
      </Field>

      {error && <Callout tone="error">{error}</Callout>}
      {saved && <Callout tone="success">Saved.</Callout>}
      <div>
        <Button.Root variant="primary" mode="filled" size="small" onClick={() => void save()} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button.Root>
      </div>
    </div>
  );
}
