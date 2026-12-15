"use client";

import { useEffect, useMemo, useState } from "react";
import type { BookingPageState } from "@/lib/booking/bookingPage.server";

type Ready = Extract<BookingPageState, { state: "ready" }>;
type Done = { startAt: string; endAt: string; joinUrl: string | null; provider: string; moved: boolean };

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const dayKey = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const dayLabel = (iso: string, timeZone: string) => new Intl.DateTimeFormat(undefined, { timeZone, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
const timeLabel = (iso: string, timeZone: string) => new Intl.DateTimeFormat(undefined, { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const fullLabel = (iso: string, timeZone: string) => new Intl.DateTimeFormat(undefined, { timeZone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** The booking page's body: the times the organization offers, shown in the visitor's own time zone. */
export default function BookingClient({ code, initial }: { code: string; initial: BookingPageState }) {
  // The organization's zone while rendering on the server, the visitor's own once mounted (no hydration mismatch).
  const [timeZone, setTimeZone] = useState(initial.state === "ready" ? initial.timeZone : "UTC");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setTimeZone(browserZone()); }, []);
  const [day, setDay] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [slots, setSlots] = useState<string[]>(initial.state === "ready" ? initial.slots : []);

  const days = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const slot of slots) {
      const key = dayKey(slot, timeZone);
      groups.set(key, [...(groups.get(key) ?? []), slot]);
    }
    return [...groups.entries()];
  }, [slots, timeZone]);

  if (initial.state === "unavailable") {
    return (
      <div className="text-center">
        <h1 className="text-lg font-bold text-text-strong-950">Booking isn&apos;t available right now</h1>
        <p className="text-sm text-text-strong-950/50 mt-2">
          Please reply to {initial.organizationName ? `${initial.organizationName}'s` : "our"} email and we&apos;ll find a time together.
        </p>
      </div>
    );
  }
  const page: Ready = initial;

  if (done) {
    return (
      <div className="text-center">
        <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-4">
          <svg className="w-6 h-6 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>
        <h1 className="text-lg font-bold text-text-strong-950">{done.moved ? "Your meeting is moved" : "You're booked"}</h1>
        <p className="text-sm text-text-strong-950 mt-2">{fullLabel(done.startAt, timeZone)}</p>
        <p className="text-xs text-text-strong-950/50 mt-1">{timeZone} · {page.meetingMinutes} minutes · {done.provider}</p>
        {done.joinUrl && (
          <a href={done.joinUrl} className="inline-block mt-5 h-10 leading-10 px-5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-500 transition-colors">
            Join link
          </a>
        )}
        <p className="text-xs text-text-strong-950/50 mt-4">A calendar invite is on its way to your email.</p>
      </div>
    );
  }

  const activeDay = day ?? days[0]?.[0] ?? null;
  const times = days.find(([key]) => key === activeDay)?.[1] ?? [];

  async function confirm() {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/book/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start: picked, email: page.needsEmail ? email : undefined }),
      });
      const data = (await response.json().catch(() => ({}))) as Partial<Done> & { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Something went wrong");
        // A taken time disappears: reload what is still free.
        if (response.status === 409) {
          const fresh = await fetch(`/api/book/${encodeURIComponent(code)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Ready | null;
          if (fresh?.slots) setSlots(fresh.slots);
          setPicked(null);
        }
        return;
      }
      setDone(data as Done);
    } catch {
      setError("Network error. Please try again");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-lg font-bold text-text-strong-950">
        {page.firstName ? `Hi ${page.firstName}, pick a time` : "Pick a time"}
      </h1>
      <p className="text-sm text-text-strong-950/50 mt-1">
        A {page.meetingMinutes}-minute call with {page.organizationName}. Times are shown in {timeZone}.
      </p>
      {page.openMeeting && (
        <p className="text-xs text-text-strong-950 bg-bg-weak-50 rounded-lg px-3 py-2 mt-4">
          You already have a call on {fullLabel(page.openMeeting.startAt, timeZone)}. Picking a new time moves it.
        </p>
      )}
      {days.length === 0 ? (
        <p className="text-sm text-text-strong-950/60 mt-6">No free times are open right now. Please check back soon, or reply to our email.</p>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto mt-5 pb-1">
            {days.map(([key, list]) => (
              <button
                key={key}
                type="button"
                onClick={() => { setDay(key); setPicked(null); }}
                className={`shrink-0 h-9 px-3 rounded-lg border text-sm transition-colors ${key === activeDay ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-stroke-soft-200 text-text-strong-950 hover:bg-bg-weak-50"}`}
              >
                {dayLabel(list[0]!, timeZone)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 mt-4">
            {times.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => setPicked(slot)}
                className={`h-10 rounded-lg border text-sm transition-colors ${slot === picked ? "border-indigo-600 bg-indigo-600 text-white" : "border-stroke-soft-200 text-text-strong-950 hover:bg-bg-weak-50"}`}
              >
                {timeLabel(slot, timeZone)}
              </button>
            ))}
          </div>
        </>
      )}
      {picked && page.needsEmail && (
        <label className="block mt-5 text-sm text-text-strong-950">
          Your email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@company.com"
            className="mt-1 w-full h-10 rounded-lg border border-stroke-soft-200 px-3 text-sm"
          />
        </label>
      )}
      {error && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2 mt-4">{error}</p>}
      <button
        type="button"
        onClick={confirm}
        disabled={!picked || busy || (page.needsEmail && !email.trim())}
        className="w-full h-10 mt-5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-500 disabled:opacity-50 transition-colors"
      >
        {busy ? "Booking…" : picked ? `Confirm ${timeLabel(picked, timeZone)}, ${dayLabel(picked, timeZone)}` : "Choose a time"}
      </button>
    </div>
  );
}
