"use client";

import { useState } from "react";

import PhoneCallsClient from "./PhoneCallsClient";
import PhoneCampaigns from "./PhoneCampaigns";
import PhoneFollowUps from "./PhoneFollowUps";

/** AI phone calls: one call now, or a campaign over a list of numbers. */
export default function PhoneCallsTabs({ ready, canSetUp, initialTab = "now" }: { ready: boolean; canSetUp: boolean; initialTab?: "now" | "campaigns" | "followups" }) {
  const [tab, setTab] = useState<"now" | "campaigns" | "followups">(initialTab);
  const [open, setOpen] = useState(0);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-1 border-b border-stroke-soft-200">
        {([["now", "Call now"], ["campaigns", "Campaigns"], ["followups", "Follow-ups"]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-3 py-2 text-label-sm ${tab === key ? "border-stroke-strong-950 text-text-strong-950" : "border-transparent text-text-sub-600 hover:text-text-strong-950"}`}
          >
            {label}
            {key === "followups" && open > 0 && <span className="ml-1.5 rounded-full bg-warning-lighter px-1.5 py-0.5 text-label-xs text-warning-base">{open}</span>}
          </button>
        ))}
      </div>
      {tab === "now" && <PhoneCallsClient ready={ready} canSetUp={canSetUp} />}
      {tab === "campaigns" && <PhoneCampaigns ready={ready} />}
      {/* Always mounted, so the tab's count stays current while another tab is open. */}
      <div className={tab === "followups" ? "" : "hidden"}><PhoneFollowUps onCount={setOpen} /></div>
    </div>
  );
}
