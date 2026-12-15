"use client";

import { useState } from "react";

type Provider = { key: string; label: string; how: string[]; note?: string };

/**
 * Which telephony provider carries the call. The provider's own keys are
 * entered in ElevenLabs when the number is imported there; AgentSDR just lists
 * the numbers ElevenLabs holds.
 */
const PROVIDERS: Provider[] = [
  {
    key: "twilio",
    label: "Twilio",
    how: [
      "In Twilio, copy your Account SID and Auth Token and buy a voice-capable number.",
      "In ElevenLabs, open Agents → Phone numbers → Import number → Twilio. Enter a label, the number, the Account SID and the Auth Token.",
    ],
    note: "A Twilio trial account can only call numbers you have verified in Twilio.",
  },
  {
    key: "plivo",
    label: "Plivo",
    how: [
      "In Plivo, set up a SIP trunk (Zentrunk) and a voice number, and note the trunk's address and credentials.",
      "In ElevenLabs, open Agents → Phone numbers → Import number → SIP trunk. Enter the number and the Plivo trunk details. ElevenLabs has a Plivo guide for the exact fields.",
    ],
  },
  {
    key: "exotel",
    label: "Exotel",
    how: [
      "Ask Exotel to enable SIP trunking on your account and to send you the trunk address, username and password for your number.",
      "In ElevenLabs, open Agents → Phone numbers → Import number → SIP trunk and enter the number and those details.",
    ],
    note: "Indian numbers need Exotel's registration and KYC first. Calls to people on the Do Not Disturb register are restricted.",
  },
  {
    key: "knowlarity",
    label: "Knowlarity",
    how: [
      "Ask Knowlarity for a SIP trunk on your number and its address, username and password.",
      "In ElevenLabs, open Agents → Phone numbers → Import number → SIP trunk and enter the number and those details.",
    ],
    note: "Same Indian registration and Do Not Disturb rules apply.",
  },
];

export default function TelephonyProviderGuide() {
  const [active, setActive] = useState(PROVIDERS[0].key);
  const provider = PROVIDERS.find((item) => item.key === active) ?? PROVIDERS[0];
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-stroke-soft-200 p-4">
      <p className="text-label-sm text-text-strong-950">Telephony provider</p>
      <p className="text-paragraph-xs text-text-sub-600">
        Any of these can carry the call. Their keys go into ElevenLabs when you import the number there, not into AgentSDR. Once imported, the number appears in the
        &ldquo;Call from&rdquo; list.
      </p>
      <div role="tablist" aria-label="Telephony provider" className="inline-flex w-fit flex-wrap rounded-lg bg-bg-weak-50 p-0.5">
        {PROVIDERS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={item.key === provider.key}
            onClick={() => setActive(item.key)}
            className={`rounded-md px-3 py-1 text-label-sm ${item.key === provider.key ? "bg-bg-white-0 text-text-strong-950 shadow-sm" : "text-text-sub-600"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <ol className="list-decimal pl-5 text-paragraph-sm text-text-strong-950">
        {provider.how.map((step) => (
          <li key={step} className="mt-1">
            {step}
          </li>
        ))}
      </ol>
      {provider.note && <p className="text-paragraph-xs text-text-sub-600">{provider.note}</p>}
    </div>
  );
}
