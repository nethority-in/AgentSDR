"use client";

import { useState } from "react";

import PhoneCallsClient from "./PhoneCallsClient";
import PhoneCampaigns from "./PhoneCampaigns";

/** AI phone calls: one call now, or a campaign over a list of numbers. */
export default function PhoneCallsTabs({ ready, canSetUp }: { ready: boolean; canSetUp: boolean }) {
  const [tab, setTab] = useState<"now" | "campaigns">("now");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-1 border-b border-stroke-soft-200">
        {([["now", "Call now"], ["campaigns", "Campaigns"]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-3 py-2 text-label-sm ${tab === key ? "border-stroke-strong-950 text-text-strong-950" : "border-transparent text-text-sub-600 hover:text-text-strong-950"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "now" ? <PhoneCallsClient ready={ready} canSetUp={canSetUp} /> : <PhoneCampaigns ready={ready} />}
    </div>
  );
}
