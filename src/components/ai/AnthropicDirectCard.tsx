"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as Button from "@/components/alignui/button";
import { Callout } from "@/components/settings/SettingsKit";

type Status = { connected: false } | { connected: true; verified: boolean; models: string[]; defaultModel: string | null };

async function call(method: string, body?: unknown): Promise<Status> {
  const response = await fetch("/api/ai/anthropic", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({})) as Status & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data;
}

/** Direct Anthropic: your own sk-ant- key, no OpenRouter account. */
export function AnthropicDirectCard({ initial }: { initial: Status }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(initial);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<Status>) {
    setBusy(true);
    setError(null);
    try {
      setStatus(await action());
      setApiKey("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-stroke-soft-200 p-4">
      <div>
        <h3 className="text-label-md text-text-strong-950">Anthropic (direct)</h3>
        <p className="mt-1 max-w-2xl text-paragraph-sm text-text-sub-600">
          Use your own Anthropic API key (<code>sk-ant-…</code>) for every AI feature, with no OpenRouter account.
          Billing is on your Anthropic account. Call transcription and image columns stay off: Claude does not take audio.
          {status.connected ? "" : " Connecting replaces any OpenRouter setup."}
        </p>
      </div>
      {error && <Callout tone="error">{error}</Callout>}

      {status.connected ? (
        <div className="flex flex-col gap-3">
          <Callout tone="success">Anthropic is connected{status.verified ? " and verified" : ""}.</Callout>
          <label className="flex max-w-md flex-col gap-1 text-label-sm text-text-strong-950">
            Default model
            <select
              className="rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-3 py-2 text-paragraph-sm"
              value={status.defaultModel ?? ""}
              disabled={busy}
              onChange={(event) => void run(() => call("PATCH", { defaultModel: event.target.value }))}
            >
              {status.models.map((model) => <option key={model} value={model}>{model}</option>)}
            </select>
          </label>
          <div>
            <Button.Root type="button" variant="neutral" mode="stroke" size="small" disabled={busy} onClick={() => void run(() => call("DELETE"))}>
              Disconnect
            </Button.Root>
          </div>
        </div>
      ) : (
        <form
          className="flex max-w-md flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => call("POST", { apiKey }));
          }}
        >
          <label className="flex flex-col gap-1 text-label-sm text-text-strong-950">
            Anthropic API key
            <input
              type="password"
              autoComplete="off"
              placeholder="sk-ant-..."
              className="rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-3 py-2 text-paragraph-sm"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
            />
          </label>
          <div className="flex items-center gap-3">
            <Button.Root type="submit" variant="primary" mode="filled" size="small" disabled={busy || !apiKey.trim()}>
              {busy ? "Verifying…" : "Verify & connect"}
            </Button.Root>
            <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" className="text-paragraph-sm text-primary-base underline">
              Get a key
            </a>
          </div>
        </form>
      )}
    </section>
  );
}
