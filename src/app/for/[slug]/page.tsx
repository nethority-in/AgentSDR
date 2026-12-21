import { notFound } from "next/navigation";
import type { Metadata } from "next";
import ProposalView from "@/components/proposals/ProposalView";
import { loadPublicProposal } from "@/lib/proposals/proposals.server";

export const dynamic = "force-dynamic";
// A private page for one company: never indexed, never cached.
export const metadata: Metadata = { title: "Proposal", robots: { index: false, follow: false, nocache: true } };

export default async function ProposalPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ preview?: string }> }) {
  const { slug } = await params;
  const { preview } = await searchParams;
  // `?preview=1` is the owner checking the page: it is not a view.
  const proposal = await loadPublicProposal(slug, preview !== "1");
  if (!proposal) notFound();
  return (
    <>
      {proposal.preview && (
        <div style={{ position: "fixed", right: 12, bottom: 12, zIndex: 50, background: "#111", color: "#fff", font: "600 12px system-ui", padding: "6px 12px", borderRadius: 999, opacity: 0.85 }} className="no-print">
          Preview · not final yet
        </div>
      )}
      <ProposalView proposal={proposal} />
    </>
  );
}
