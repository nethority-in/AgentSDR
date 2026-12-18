"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RiFileTextLine, RiRestartLine } from "@remixicon/react";
import * as Button from "@/components/alignui/button";
import { Frame, FrameHeader, FramePanel } from "@/components/analytics/kit/Frame";
import { FormError } from "@/components/calls/fields";

export type ProposalSummary = { status: "draft" | "published"; slug: string; viewCount: number; lastViewedAt: string | null; updatedAt: string } | null;

/** The company page's proposal box: start one, open the editor, copy the link. */
export default function ProposalPanel({ companyId, proposal }: { companyId: string; proposal: ProposalSummary }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [reading, setReading] = useState(false);

  async function create() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/leads/companies/${companyId}/proposal`, { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not start the proposal");
      // Build it straight away with the script (no AI): their site's facts, store check, logo and colour,
      // and our proposal content from Settings. If that fails the template is still there to fill in by hand.
      // Only a proposal that was just created is built; an existing one is opened as saved.
      if (response.status !== 201) {
        router.push(`/companies/${companyId}/proposal`);
        return;
      }
      setReading(true);
      let note = "built";
      try {
        const drafted = await fetch(`/api/leads/companies/${companyId}/proposal/build`, { method: "POST" });
        const data = await drafted.json().catch(() => ({}));
        if (!drafted.ok) note = `error:${data.error ?? "Could not read their website"}`;
      } catch {
        note = "error:Could not read their website";
      }
      router.push(`/companies/${companyId}/proposal?note=${encodeURIComponent(note)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start the proposal");
      setBusy(false);
    }
  }

  /** Rebuild a draft from a fresh read of their site: script only, no AI. Keeps their logo, colour and photos. */
  async function reset() {
    if (!window.confirm("Reset this proposal? It is rebuilt from a fresh read of their website and your Proposal content settings (no AI). Everything typed in the editor is replaced; their logo, colour and photos are kept.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/leads/companies/${companyId}/proposal/build`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keepLook: true }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not reset the proposal");
      router.push(`/companies/${companyId}/proposal?note=built`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset the proposal");
      setBusy(false);
    }
  }

  const link = proposal ? `${typeof window === "undefined" ? "" : window.location.origin}/for/${proposal.slug}` : "";

  return (
    <Frame className="mt-6">
      <FrameHeader
        title="Proposal"
        description="A private page for this company: what you saw, what you would do, and one way to reply."
        actions={
          proposal
            ? (
              <div className="flex items-center gap-2">
                {proposal.status === "draft" && <Button.Root variant="neutral" mode="stroke" size="small" disabled={busy} onClick={() => void reset()}><Button.Icon as={RiRestartLine} />{busy ? "Resetting…" : "Reset"}</Button.Root>}
                <Button.Root variant="primary" mode="filled" size="small" asChild><Link href={`/companies/${companyId}/proposal`}><Button.Icon as={RiFileTextLine} />{proposal.status === "published" ? "Edit" : "Continue"}</Link></Button.Root>
              </div>
            )
            : <Button.Root variant="primary" mode="filled" size="small" disabled={busy} onClick={() => void create()}><Button.Icon as={RiFileTextLine} />{reading ? "Reading their website…" : busy ? "Starting…" : "Create proposal"}</Button.Root>
        }
      />
      <FramePanel className="p-4">
        {error && <FormError className="mb-3">{error}</FormError>}
        {!proposal ? (
          <p className="text-paragraph-sm text-text-sub-600">No proposal yet. Creating one reads their website with a script (no AI cost): their store check, logo and colour, plus your own text from Settings → Proposal content. You check it, fill in what is missing, then publish. The AI only runs if you press “Draft from their website” in the editor.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-label-sm text-text-strong-950">{proposal.status === "published" ? "Published" : "Draft: not visible to them yet"}</p>
              <p className="mt-0.5 text-paragraph-xs text-text-sub-600">
                {proposal.status === "published"
                  ? `${proposal.viewCount} ${proposal.viewCount === 1 ? "view" : "views"}${proposal.lastViewedAt ? `, last on ${new Date(proposal.lastViewedAt).toLocaleString("en-GB")}` : ""}`
                  : `Saved ${new Date(proposal.updatedAt).toLocaleString("en-GB")}`}
              </p>
            </div>
            {proposal.status === "published" && (
              <Button.Root variant="neutral" mode="stroke" size="small" onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 2000); }}>{copied ? "Link copied" : "Copy link"}</Button.Root>
            )}
          </div>
        )}
        {proposal?.status === "published" && (
          <p className="mt-3 text-paragraph-xs text-text-sub-600">Put <code className="rounded bg-bg-weak-50 px-1">{"{{proposal_link}}"}</code> in an email, LinkedIn or WhatsApp message to send each person at this company their link. People at companies with no published proposal get an empty link, so use it in a campaign of companies that all have one.</p>
        )}
      </FramePanel>
    </Frame>
  );
}
