"use client";

import { useState } from "react";

/** Copy the link for a colleague, or save the page as a PDF (the browser's print dialog). */
export function ProposalActions() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(window.location.href.split("?")[0]);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          } catch {
            /* clipboard blocked: nothing to do */
          }
        }}
        className="rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-3 py-1.5 text-label-sm text-text-strong-950 hover:bg-bg-weak-50"
      >
        {copied ? "Link copied" : "Copy link for your team"}
      </button>
      <button type="button" onClick={() => window.print()} className="rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-3 py-1.5 text-label-sm text-text-strong-950 hover:bg-bg-weak-50">
        Save as PDF
      </button>
    </div>
  );
}
