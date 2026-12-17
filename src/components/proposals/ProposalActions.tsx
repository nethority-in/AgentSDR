"use client";

import { useState } from "react";

/** Copy the link for a colleague, or save the page as a PDF (the browser's print dialog). */
export function ProposalActions() {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button
        type="button"
        className="pp-btn ghost"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(window.location.href.split("?")[0]!);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          } catch {
            /* clipboard blocked: nothing to do */
          }
        }}
      >
        {copied ? "Link copied" : "Copy link for your team"}
      </button>
      <button type="button" className="pp-btn ghost" onClick={() => window.print()}>Save as PDF</button>
    </>
  );
}
