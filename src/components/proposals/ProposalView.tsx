import type { PublicProposal } from "@/lib/proposals/proposals.server";
import { normalizeHex, readableOn } from "@/lib/proposals/contract";
import { ProposalActions } from "./ProposalActions";

const mailto = (proposal: PublicProposal) =>
  `mailto:${proposal.sender.email}?subject=${encodeURIComponent(`${proposal.companyName} x ${proposal.organizationName}: proposal`)}`;

/** The page a company opens from a link: plain, printable, one column. Everything on it is the rep's own words from the editor. */
export default function ProposalView({ proposal }: { proposal: PublicProposal }) {
  const { content, sender } = proposal;
  const reply = sender.email ? mailto(proposal) : null;
  // Their own colour and logo, when the site gave them; otherwise the app's.
  const accent = normalizeHex(content.brand?.color);
  const logo = content.brand?.logoUrl ?? null;
  const button = accent ? { backgroundColor: accent, color: readableOn(accent) } : undefined;
  return (
    <div className="min-h-screen bg-bg-weak-50 print:bg-white">
      <style>{`@media print { .no-print { display: none !important; } @page { margin: 16mm; } }`}</style>
      <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
        <header className="no-print mb-10 flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-3 text-label-sm text-text-sub-600">
            {logo && (
              // The company's own logo, from its own site: not optimised or proxied, and never sent a referrer.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={proposal.companyName} referrerPolicy="no-referrer" className="h-9 max-w-40 object-contain" />
            )}
            {logo && <span aria-hidden="true">×</span>}
            {proposal.organizationName}
          </span>
          {reply && <a href={reply} style={button} className="rounded-lg bg-primary-base px-3.5 py-2 text-label-sm text-static-white hover:opacity-90">{content.ctaLabel}</a>}
        </header>

        <section>
          <p className="text-label-sm text-text-sub-600">{content.kicker}</p>
          <h1 className="mt-3 text-title-h3 text-text-strong-950">{content.headline}</h1>
          {accent && <div aria-hidden="true" className="mt-4 h-1 w-16 rounded-full" style={{ backgroundColor: accent }} />}
          <p className="mt-4 whitespace-pre-line text-paragraph-md text-text-sub-600">{content.intro}</p>
          <div className="no-print mt-5">
            <ProposalActions />
          </div>
        </section>

        {content.stats.length > 0 && (
          <section className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {content.stats.map((stat, index) => (
              <div key={index} className="rounded-2xl border border-stroke-soft-200 bg-bg-white-0 p-4">
                <p className="text-title-h5 text-text-strong-950">{stat.value}</p>
                <p className="mt-1 text-label-sm text-text-strong-950">{stat.label}</p>
                {stat.source && <p className="mt-1 text-paragraph-xs text-text-sub-600">{stat.source}</p>}
              </div>
            ))}
          </section>
        )}

        {content.sections.map((section, index) => (
          <section key={section.id} className="mt-10 break-inside-avoid">
            <p className="text-label-xs text-text-soft-400">{String(index + 1).padStart(2, "0")}</p>
            <h2 className="mt-1 text-title-h5 text-text-strong-950">{section.title}</h2>
            {section.body && <p className="mt-3 whitespace-pre-line text-paragraph-md text-text-sub-600">{section.body}</p>}
            {section.items.length > 0 && (
              <ul className="mt-3 space-y-2">
                {section.items.map((item, itemIndex) => (
                  <li key={itemIndex} className="flex gap-2.5 text-paragraph-md text-text-strong-950">
                    <span aria-hidden="true" style={accent ? { backgroundColor: accent } : undefined} className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary-base" />
                    <span className="whitespace-pre-line">{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <section className="mt-12 rounded-2xl border border-stroke-soft-200 bg-bg-white-0 p-6 break-inside-avoid">
          <h2 className="text-title-h5 text-text-strong-950">{content.ctaTitle}</h2>
          <p className="mt-2 whitespace-pre-line text-paragraph-md text-text-sub-600">{content.ctaBody}</p>
          {reply && <a href={reply} style={button} className="no-print mt-4 inline-block rounded-lg bg-primary-base px-4 py-2.5 text-label-sm text-static-white hover:opacity-90">{content.ctaLabel}</a>}
          {(sender.name || sender.role || sender.email) && (
            <p className="mt-5 text-paragraph-sm text-text-sub-600">
              {[sender.name, sender.role].filter(Boolean).join(", ")}
              {sender.email && <><br /><a href={`mailto:${sender.email}`} className="underline">{sender.email}</a></>}
            </p>
          )}
        </section>

        <footer className="mt-10 text-paragraph-xs text-text-soft-400">{content.footer}</footer>
      </div>
    </div>
  );
}
