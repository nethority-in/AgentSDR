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
  return <ProposalView proposal={proposal} />;
}
