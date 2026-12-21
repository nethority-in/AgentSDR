"use client";

import { useEffect, useRef, useState } from "react";

type Voice = { id: string; name: string; gender: string; accent: string; description: string; previewUrl: string | null };

/** Choose the voice a campaign speaks with: a list with Play / Pause to hear each sample. "" = the default voice. */
export default function VoicePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/phone-calls/voices", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { voices?: Voice[]; error?: string }) => {
        if (cancelled) return;
        setVoices(data.voices ?? []);
        setError(data.error ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setVoices([]);
        setError("Could not load the voices.");
      });
    return () => {
      cancelled = true;
      audio.current?.pause();
    };
  }, []);

  function toggle(voice: Voice) {
    if (!voice.previewUrl) return;
    if (playing === voice.id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    const next = new Audio(voice.previewUrl);
    next.onended = () => setPlaying((current) => (current === voice.id ? null : current));
    next.onerror = () => setPlaying((current) => (current === voice.id ? null : current));
    audio.current = next;
    setPlaying(voice.id);
    void next.play().catch(() => setPlaying(null));
  }

  if (voices === null) return <p className="text-paragraph-xs text-text-sub-600">Loading voices…</p>;
  if (!voices.length) {
    return (
      <p className="text-paragraph-xs text-text-sub-600">
        {error ?? "No voices found in your ElevenLabs account. The default voice will be used."}
      </p>
    );
  }
  const row = (id: string, title: string, detail: string, voice?: Voice) => (
    <div key={id || "default"} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${value === id ? "border-stroke-strong-950 bg-bg-weak-50" : "border-stroke-soft-200"}`}>
      <input type="radio" name="campaign-voice" checked={value === id} onChange={() => onChange(id)} aria-label={title} />
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onChange(id)}>
        <span className="block truncate text-label-sm text-text-strong-950">{title}</span>
        {detail ? <span className="block truncate text-paragraph-xs text-text-sub-600">{detail}</span> : null}
      </button>
      {voice?.previewUrl ? (
        <button
          type="button"
          onClick={() => toggle(voice)}
          aria-label={playing === voice.id ? `Pause ${voice.name}` : `Play ${voice.name}`}
          className="h-8 shrink-0 rounded-lg border border-stroke-soft-200 px-3 text-label-xs text-text-sub-600 hover:bg-bg-weak-50"
        >
          {playing === voice.id ? "Pause" : "Play"}
        </button>
      ) : null}
    </div>
  );
  return (
    <div className="flex max-h-60 flex-col gap-1.5 overflow-y-auto">
      {row("", "Default voice", "")}
      {voices.map((voice) => row(voice.id, voice.name, [voice.gender, voice.accent, voice.description].filter(Boolean).join(" · "), voice))}
    </div>
  );
}
