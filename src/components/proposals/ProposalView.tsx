import type { ReactNode } from "react";
import { normalizeHex, readableOn, type ProposalSection } from "@/lib/proposals/contract";
import type { PublicProposal } from "@/lib/proposals/proposals.server";
import { ProposalActions } from "./ProposalActions";
import { ProposalMotion } from "./ProposalMotion";
import { ProposalAccept } from "./ProposalAccept";
import { StoreCheck } from "./StoreCheck";
import { MOTION_CSS, PROPOSAL_CSS, STORE_CSS } from "./proposalStyles";

const DEFAULT_ACCENT = "#2f5bea";

const mailto = (proposal: PublicProposal) =>
  `mailto:${proposal.sender.email}?subject=${encodeURIComponent(`${proposal.companyName} x ${proposal.organizationName}: proposal`)}`;

/** `*words*` become highlighted words in the page's colour. */
function Highlight({ text }: { text: string }): ReactNode {
  return text.split("*").map((part, index) => (index % 2 === 1 ? <span key={index} className="pp-hl">{part}</span> : part));
}

const plain = (text: string) => text.replaceAll("*", "");

/** "Lead-in | the rest" → the bold lead-in and the rest. */
function splitPoint(item: string): { lead: string | null; rest: string } {
  const at = item.indexOf(" | ");
  return at > 0 ? { lead: item.slice(0, at), rest: item.slice(at + 3) } : { lead: null, rest: item };
}

const rgba = (hex: string, alpha: number) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
};

/** Lightens a colour towards white so it reads on the dark boxes. */
const onDark = (hex: string) => {
  const mix = (at: number) => Math.round(parseInt(hex.slice(at, at + 2), 16) * 0.55 + 255 * 0.45).toString(16).padStart(2, "0");
  return `#${mix(1)}${mix(3)}${mix(5)}`;
};

/** Cards slide in from alternating sides, one after another. */
const side = (index: number) => (index % 2 === 0 ? "left" : "right");
const delay = (index: number, step: number) => ({ "--d": `${Math.min(index, 6) * step}ms` }) as React.CSSProperties;

/** Darkens a colour towards black so it reads as text on the light page. */
const darken = (hex: string) => {
  const mix = (at: number) => Math.round(parseInt(hex.slice(at, at + 2), 16) * 0.7).toString(16).padStart(2, "0");
  return `#${mix(1)}${mix(3)}${mix(5)}`;
};

const KIND = /^(right|problem)\s*:\s*/i;
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Right: tracking | …" and "Problem: …" points, kept apart: what is already right, and what needs fixing. */
function splitKinds(items: string[]) {
  const right: string[] = [];
  const problems: string[] = [];
  const other: string[] = [];
  for (const item of items) {
    const kind = item.match(KIND)?.[1]?.toLowerCase();
    const text = capitalise(item.replace(KIND, ""));
    if (kind === "right") right.push(text);
    else if (kind === "problem") problems.push(text);
    else other.push(item);
  }
  return { right, problems, other };
}

function KindGroup({ tone, title, items }: { tone: "good" | "bad"; title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className={`pp-group ${tone}`}>
      <h3><span className="pp-badge" aria-hidden="true">{tone === "good" ? "✓" : "!"}</span>{title}<em>{items.length}</em></h3>
      <ul>
        {items.map((item, index) => {
          const { lead, rest } = splitPoint(item);
          return (
            <li key={index} className="pp-tilt" data-reveal data-from={tone === "good" ? "left" : "right"} style={delay(index, 70)}>
              {lead && <span className="pp-lead">{lead}</span>}
              <span className={lead ? "pp-rest" : undefined}>{rest}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Points({ section }: { section: ProposalSection }) {
  const layout = section.layout ?? "rows";
  if (!section.items.length) return null;
  const kinds = splitKinds(section.items);
  if (kinds.right.length || kinds.problems.length) {
    return (
      <div className="pp-kinds">
        <div className="pp-split">
          <KindGroup tone="good" title="Already right" items={kinds.right} />
          <KindGroup tone="bad" title="Needs fixing" items={kinds.problems} />
        </div>
        {kinds.other.length > 0 && <Points section={{ ...section, items: kinds.other }} />}
      </div>
    );
  }
  if (layout === "chips") {
    return <ul className="pp-chips">{section.items.map((item, index) => <li key={index} data-reveal data-from="zoom" style={delay(index, 40)}>{item}</li>)}</ul>;
  }
  if (layout === "checks" || layout === "arrows") {
    return (
      <ul className="pp-list">
        {section.items.map((item, index) => {
          const { lead, rest } = splitPoint(item);
          return (
            <li key={index} className="pp-tilt" data-reveal data-from={side(index)} style={delay(index, 70)}>
              <span className="pp-mark" aria-hidden="true">{layout === "checks" ? "✓" : "→"}</span>
              <span>{lead && <span className="pp-lead">{lead}</span>}<span className={lead ? "pp-rest" : undefined}>{rest}</span></span>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ol className="pp-rows">
      {section.items.map((item, index) => {
        const { lead, rest } = splitPoint(item);
        return (
          <li key={index} className="pp-tilt" data-reveal data-from={side(index)} style={delay(index, 70)}>
            <span className="pp-num">{String(index + 1).padStart(2, "0")}</span>
            <span>{lead && <span className="pp-lead">{lead}</span>}<span className={lead ? "pp-rest" : "pp-lead"} style={lead ? undefined : { fontWeight: 400 }}>{rest}</span></span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The page a company opens from a link: one document, their logo beside ours,
 * their colour as the accent, the rep's own words. Server-rendered and
 * printable; styled by its own sheet so it looks the same everywhere.
 */
export default function ProposalView({ proposal }: { proposal: PublicProposal }) {
  const { content, sender } = proposal;
  const reply = sender.email ? mailto(proposal) : null;
  const accent = normalizeHex(content.brand?.color) ?? DEFAULT_ACCENT;
  const logo = content.brand?.logoUrl ?? null;
  const logoCls = content.brand?.logoDark ? " dark" : "";
  const vars = {
    "--accent": accent,
    "--accent-ink": readableOn(accent),
    "--accent-soft": rgba(accent, 0.2),
    "--accent-soft-dark": rgba(accent, 0.4),
    "--accent-on-dark": onDark(accent),
    "--accent-deep": darken(accent),
  } as React.CSSProperties;
  const initials = (sender.name || proposal.organizationName).split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div id="pp-top" className="pp m3d" style={vars}>
      <style dangerouslySetInnerHTML={{ __html: PROPOSAL_CSS + MOTION_CSS + STORE_CSS }} />
      <ProposalMotion />

      <div className="pp-top no-print">
        <div className="pp-progress" aria-hidden="true" />
        <div className="pp-wrap">
          <div className={`pp-brand${logoCls}`}>
            {logo && (
              // The company's own logo, from its own site: not proxied, and never sent a referrer.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={proposal.companyName} referrerPolicy="no-referrer" />
            )}
            {!logo && <span>{proposal.companyName}</span>}
          </div>
          <nav className="pp-nav" aria-label="Sections">
            {content.audit && <a href="#store-check">Store check</a>}
            {content.sections.map((section, index) => section.title.trim() && <a key={section.id} href={`#${section.id}`}>{plain(section.title).split(",")[0]}</a>).slice(0, 8)}
          </nav>
          {reply && <a href={reply} className="pp-btn accent">{content.ctaLabel}</a>}
        </div>
      </div>

      <main>
        <div className="pp-wrap">
          <section className="pp-hero">
            <div className="pp-scene" aria-hidden="true">
              <div className="pp-stage">
                <div className="pp-cube"><i /><i /><i /><i /><i /><i /></div>
                <div className="pp-ring r1" />
                <div className="pp-ring r2" />
                <div className="pp-orb" />
              </div>
            </div>
            <div className={`pp-logo-top${logoCls}`} data-reveal data-from="zoom">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt={proposal.companyName} referrerPolicy="no-referrer" />
              ) : (
                <span>{proposal.companyName}</span>
              )}
            </div>
            <p className="pp-kicker" data-reveal>{content.kicker}</p>
            <h1 className="pp-h1" data-reveal style={{ "--d": "80ms" } as React.CSSProperties}><Highlight text={content.headline} /></h1>
            <p className="pp-intro" data-reveal style={{ "--d": "160ms" } as React.CSSProperties}>{content.intro}</p>
            <div className="pp-actions no-print" data-reveal style={{ "--d": "240ms" } as React.CSSProperties}>
              {reply && <a href={reply} className="pp-btn accent">{content.ctaLabel}</a>}
              <ProposalActions />
            </div>
            {content.photos && content.photos.length > 0 && (
              <div className="pp-photos">
                {content.photos.map((src, at) => (
                  <figure key={src} className="pp-tilt" data-reveal data-from={at % 2 === 0 ? "left" : "right"} style={delay(at, 90)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  </figure>
                ))}
              </div>
            )}
            {content.stats.length > 0 && (
              <div className="pp-stats">
                {content.stats.map((stat, index) => (
                  <div key={index} className="pp-stat pp-tilt" data-reveal data-from="up" style={delay(index, 90)}>
                    <b>{stat.value}</b>
                    <span>{stat.label}</span>
                    {stat.source && <small>{stat.source}</small>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {content.audit && <StoreCheck audit={content.audit} companyName={proposal.companyName} logo={logo} logoDark={content.brand?.logoDark} hide={content.hide ?? []} preview={proposal.preview} />}

        {content.sections.map((section, index) => (
          <section key={section.id} id={section.id} className="pp-sec">
            <div className="pp-wrap">
              <div className="pp-grid" data-reveal data-from="left">
                <div className="pp-label"><span className="pp-num">{String(index + 1).padStart(2, "0")}</span>{plain(section.title).split(",")[0]!.slice(0, 34)}</div>
                <div>
                  <h2 className="pp-h2"><Highlight text={section.title} /></h2>
                  {section.body && <p className="pp-body">{section.body}</p>}
                </div>
              </div>
              {(section.items.length > 0 || section.aside) && (
                <div className={section.aside ? "pp-cols" : "pp-cols single"}>
                  <Points section={section} />
                  {section.aside && (
                    <aside className="pp-aside pp-tilt" data-reveal data-from="right">
                      {section.aside.title && <h3>{section.aside.title}</h3>}
                      <ul>{section.aside.items.filter((item) => item.trim()).map((item, at) => <li key={at}>{item}</li>)}</ul>
                    </aside>
                  )}
                </div>
              )}
              {section.note && <p className="pp-note">{section.note}</p>}
            </div>
          </section>
        ))}

        <section className="pp-cta">
          <div className="pp-wrap">
            <div className="pp-grid" data-reveal data-from="zoom">
              <div className="pp-label" style={{ color: "#a8a6a0" }}><span className="pp-num" style={{ color: "var(--accent-on-dark)" }}>→</span>Next step</div>
              <div>
                <h2 className="pp-h2"><Highlight text={content.ctaTitle} /></h2>
                <p className="pp-body">{content.ctaBody}</p>
                <div className="pp-actions no-print">{reply && <a href={reply} className="pp-btn accent">{content.ctaLabel}</a>}</div>
                <div className="pp-extras no-print">
                  {content.extras?.bookUrl && <a href={content.extras.bookUrl} className="pp-btn ghost" target="_blank" rel="noopener noreferrer">Book a call</a>}
                  {content.extras?.whatsapp && <a href={`https://wa.me/${content.extras.whatsapp}`} className="pp-btn ghost" target="_blank" rel="noopener noreferrer">WhatsApp us</a>}
                  {content.extras?.videoUrl && <a href={content.extras.videoUrl} className="pp-btn ghost" target="_blank" rel="noopener noreferrer">Watch a short intro</a>}
                  {!(content.hide ?? []).includes("accept") && <ProposalAccept slug={proposal.slug} accepted={proposal.acceptedName} disabled={proposal.preview} />}
                </div>
                {(sender.name || sender.email) && (
                  <div className="pp-who">
                    <span className="pp-avatar" aria-hidden="true">{initials}</span>
                    <span>
                      <b>{[sender.name, sender.role].filter(Boolean).join(", ")}</b>
                      {sender.email && <a href={`mailto:${sender.email}`}>{sender.email}</a>}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

        <footer className="pp-foot3d">
          <div className="pp-wrap">
            {sender.email ? (
              <a className="pp-foot-mail" href={`mailto:${sender.email}`}><small>Let&rsquo;s talk</small>{sender.email} <span>↗</span></a>
            ) : (
              <p className="pp-foot-mail"><small>Prepared for {proposal.companyName}</small>{proposal.organizationName}</p>
            )}
            <div className="pp-foot-bar">
              {logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={logoCls.trim()} src={logo} alt={proposal.companyName} referrerPolicy="no-referrer" />
              )}
              <nav className="pp-foot-links" aria-label="Sections">
                {content.sections.filter((section) => section.title.trim()).slice(0, 8).map((section) => <a key={section.id} href={`#${section.id}`}>{plain(section.title).split(",")[0]}</a>)}
              </nav>
              <a href="#pp-top" className="pp-up no-print" aria-label="Back to top">↑</a>
            </div>
            <p className="pp-foot-line">{content.footer}</p>
          </div>
          <div className="pp-ticker" aria-hidden="true">
            <div>{Array.from({ length: 10 }, (_, at) => <span key={at}>{proposal.companyName} × {proposal.organizationName}</span>)}</div>
          </div>
        </footer>
    </div>
  );
}
