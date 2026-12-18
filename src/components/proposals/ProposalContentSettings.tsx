"use client";

import { useEffect, useState } from "react";
import * as Button from "@/components/alignui/button";
import * as Textarea from "@/components/alignui/textarea";
import { FormError, TextField } from "@/components/calls/fields";
import type { ProposalSettingsContent } from "@/lib/proposals/settings";

type Form = Record<"ourLine" | "plan" | "stays" | "thirty" | "needs" | "results" | "resultsNote" | "faq" | "ctaTitle" | "ctaBody" | "bookUrl" | "videoUrl" | "whatsapp", string>;

const LIST = ["plan", "stays", "thirty", "needs", "results", "faq"] as const;
const toForm = (s: ProposalSettingsContent): Form => ({
  ourLine: s.ourLine ?? "", resultsNote: s.resultsNote ?? "", ctaTitle: s.ctaTitle ?? "", ctaBody: s.ctaBody ?? "", bookUrl: s.bookUrl ?? "", videoUrl: s.videoUrl ?? "", whatsapp: s.whatsapp ?? "",
  plan: (s.plan ?? []).join("\n"), stays: (s.stays ?? []).join("\n"), thirty: (s.thirty ?? []).join("\n"), needs: (s.needs ?? []).join("\n"), results: (s.results ?? []).join("\n"), faq: (s.faq ?? []).join("\n"),
});

function Area({ label, value, onChange, hint, rows = 4 }: { label: string; value: string; onChange: (value: string) => void; hint?: string; rows?: number }) {
  return (
    <div>
      <label className="mb-1.5 block text-label-sm text-text-strong-950">{label}</label>
      <Textarea.Root rows={rows} value={value} onChange={(event) => onChange(event.target.value)} />
      {hint && <p className="mt-1 text-paragraph-xs text-text-sub-600">{hint}</p>}
    </div>
  );
}

/** Our side of every proposal, written once. The script pastes it into each new proposal, so no AI is needed to publish. */
export default function ProposalContentSettings({ canEdit }: { canEdit: boolean }) {
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [keySet, setKeySet] = useState(false);
  const [key, setKey] = useState("");
  const [clearKey, setClearKey] = useState(false);

  useEffect(() => {
    void fetch("/api/proposals/settings", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => { setForm(toForm(data.settings ?? {})); setKeySet(data.pagespeedKeySet === true); })
      .catch(() => setError("Could not load the settings"));
  }, []);

  if (!form) return error ? <FormError>{error}</FormError> : <p className="text-paragraph-sm text-text-sub-600">Loading…</p>;
  const set = (patch: Partial<Form>) => { setForm({ ...form, ...patch }); setSaved(false); };

  async function save() {
    if (!form) return;
    setBusy(true);
    setError("");
    try {
      const body: Record<string, unknown> = { ...form, pagespeedKey: key, clearPagespeedKey: clearKey };
      for (const key of LIST) body[key] = form[key].split("\n").map((line) => line.trim()).filter(Boolean);
      const response = await fetch("/api/proposals/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save");
      setForm(toForm(data.settings));
      setKeySet(data.pagespeedKeySet === true);
      setKey("");
      setClearKey(false);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-paragraph-sm text-text-sub-600">Write this once. Every new proposal gets it pasted in by the script (no AI), next to the facts read from the company&rsquo;s own site. Anything left empty stays a [[placeholder]] that blocks Publish. Write only what is true: real results, real process.</p>
      {error && <FormError>{error}</FormError>}
      <TextField label="What we do, in one sentence" value={form.ourLine} onChange={(ourLine) => set({ ourLine })} />
      <Area label="What we would do (one per line)" value={form.plan} onChange={(plan) => set({ plan })} hint="Format: First thing | what it is and why" />
      <Area label="What stays with them (one per line)" value={form.stays} onChange={(stays) => set({ stays })} rows={3} hint="For example: Your ad accounts stay in your name." />
      <Area label="The first 30 days (one per line)" value={form.thirty} onChange={(thirty) => set({ thirty })} hint="Format: Days 1 to 5 | what we set up" />
      <Area label="What we need from them (one per line)" value={form.needs} onChange={(needs) => set({ needs })} rows={3} hint="Format: Access we need | why" />
      <Area label="Results from our own clients (one per line)" value={form.results} onChange={(results) => set({ results })} hint="Format: Client | Industry | Big number | What happened and how it was measured. Real results only." />
      <TextField label="Line under the results" value={form.resultsNote} onChange={(resultsNote) => set({ resultsNote })} />
      <Area label="Questions we usually get (one per line)" value={form.faq} onChange={(faq) => set({ faq })} hint="Format: Question | Answer" />
      <TextField label="Closing title" value={form.ctaTitle} onChange={(ctaTitle) => set({ ctaTitle })} />
      <Area label="Closing text" value={form.ctaBody} onChange={(ctaBody) => set({ ctaBody })} rows={2} />
      <TextField label="Book a call link (https)" value={form.bookUrl} onChange={(bookUrl) => set({ bookUrl })} />
      <TextField label="Intro video link (https)" value={form.videoUrl} onChange={(videoUrl) => set({ videoUrl })} />
      <TextField label="WhatsApp number with country code" value={form.whatsapp} onChange={(whatsapp) => set({ whatsapp })} />
      <div>
        <label className="mb-1.5 block text-label-sm text-text-strong-950">Google PageSpeed API key (for the mobile speed score)</label>
        <input type="password" autoComplete="off" value={key} disabled={!canEdit} placeholder={keySet && !clearKey ? "A key is saved. Type a new one to replace it." : "Paste the key"} onChange={(event) => { setKey(event.target.value); setSaved(false); }} className="h-9 w-full rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-3 text-paragraph-sm" />
        <p className="mt-1 text-paragraph-xs text-text-sub-600">Stored encrypted and never shown again. Without it Google&rsquo;s shared daily limit is often used up and the speed score shows &ldquo;not measured&rdquo;. The key must also allow the Chrome UX Report API for the real-visitor speed.{keySet && <> <button type="button" className="underline" onClick={() => { setClearKey(true); setKeySet(false); setSaved(false); }}>Remove the saved key</button></>}</p>
      </div>
      <div className="flex items-center gap-3">
        <Button.Root variant="primary" mode="filled" size="small" disabled={busy || !canEdit} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</Button.Root>
        {!canEdit && <span className="text-paragraph-xs text-text-sub-600">Only owners and admins can change this.</span>}
        {saved && <span role="status" className="text-paragraph-sm text-success-dark">Saved. New and reset proposals use it.</span>}
      </div>
    </div>
  );
}
