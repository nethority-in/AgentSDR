/**
 * A company proposal: the personalized page a rep sends one company
 * (/for/<slug>). Pure and client-safe: the shapes, the starting template and
 * the checks that run before anything is saved or published.
 */

export const PROPOSAL_STATUSES = ["draft", "published"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export type ProposalStat = { value: string; label: string; source: string };
export type ProposalSection = { id: string; title: string; body: string; items: string[] };

export type ProposalContent = {
  kicker: string;
  headline: string;
  intro: string;
  stats: ProposalStat[];
  sections: ProposalSection[];
  ctaTitle: string;
  ctaBody: string;
  ctaLabel: string;
  footer: string;
};

export type ProposalSender = { name: string; email: string; role: string };

export const LIMITS = {
  short: 200,
  long: 4000,
  stats: 6,
  sections: 12,
  items: 20,
} as const;

/** What the rep must replace before the page can go live: `[[like this]]`. */
const PLACEHOLDER = /\[\[[^\]]*\]\]/g;

export function newSectionId(): string {
  return `s${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The starting page for a company. Everything a rep must write or check is
 * marked `[[…]]`: the page cannot be published until none is left, so a
 * half-written proposal never reaches a prospect.
 */
export function defaultProposalContent(companyName: string, sender: ProposalSender, today: Date = new Date()): ProposalContent {
  const date = today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return {
    kicker: `A proposal for ${companyName} · ${date}`,
    headline: `[[One sentence: what ${companyName} gets, and how it is measured]]`,
    intro: `[[Two or three sentences: what we looked at (public sources only, say which) and what we did not see.]]`,
    stats: [
      { value: "[[number]]", label: "[[what it counts]]", source: "[[where it was read]]" },
    ],
    sections: [
      {
        id: newSectionId(),
        title: `What we saw from outside`,
        body: `[[What is already right on ${companyName}'s side, then where results are slipping. Only things we read ourselves.]]`,
        items: ["[[Something already working]]", "[[Something slipping, with where we saw it]]"],
      },
      {
        id: newSectionId(),
        title: `What we would do`,
        body: `[[Our plan for ${companyName} in plain words.]]`,
        items: ["[[First thing]]", "[[Second thing]]", "[[Third thing]]"],
      },
      {
        id: newSectionId(),
        title: "The first 30 days",
        body: "",
        items: ["[[Day 0: what is agreed]]", "[[Days 1 to 5: what we set up]]", "[[Days 6 to 30: what we run and how we report]]"],
      },
      {
        id: newSectionId(),
        title: `What we need from ${companyName}`,
        body: "",
        items: ["[[Access or information we need]]", "[[A person who approves quickly]]"],
      },
      {
        id: newSectionId(),
        title: "Results from our own clients",
        body: `[[Real results only, each with what it was measured on. Add: not a forecast for ${companyName}.]]`,
        items: [],
      },
    ],
    ctaTitle: `[[Reply with the one thing we need first]]`,
    ctaBody: `[[What happens after they reply.]]`,
    ctaLabel: `Reply to ${sender.name || "us"}`,
    footer: `Prepared for the ${companyName} team${sender.name ? ` by ${sender.name}` : ""} · ${date}. Private: please don't share outside ${companyName}.`,
  };
}

/** Every `[[placeholder]]` still in the content, in reading order. */
export function findPlaceholders(content: ProposalContent): string[] {
  const texts: string[] = [content.kicker, content.headline, content.intro, content.ctaTitle, content.ctaBody, content.ctaLabel, content.footer];
  for (const stat of content.stats) texts.push(stat.value, stat.label, stat.source);
  for (const section of content.sections) texts.push(section.title, section.body, ...section.items);
  return texts.flatMap((text) => text.match(PLACEHOLDER) ?? []);
}

const text = (value: unknown, max: number): string | null => (typeof value === "string" && value.length <= max ? value : null);

export type ParsedContent = { ok: true; content: ProposalContent } | { ok: false; error: string };

/** Validates what the editor sends: right shapes, bounded sizes. Never trusts the client's ids. */
export function parseProposalContent(raw: unknown): ParsedContent {
  if (!raw || typeof raw !== "object") return { ok: false, error: "The proposal content is missing" };
  const input = raw as Record<string, unknown>;
  const kicker = text(input.kicker, LIMITS.short);
  const headline = text(input.headline, LIMITS.short);
  const intro = text(input.intro, LIMITS.long);
  const ctaTitle = text(input.ctaTitle, LIMITS.short);
  const ctaBody = text(input.ctaBody, LIMITS.long);
  const ctaLabel = text(input.ctaLabel, 80);
  const footer = text(input.footer, LIMITS.long);
  if ([kicker, headline, intro, ctaTitle, ctaBody, ctaLabel, footer].some((value) => value === null)) {
    return { ok: false, error: "A heading or paragraph is too long" };
  }
  if (!Array.isArray(input.stats) || input.stats.length > LIMITS.stats) return { ok: false, error: `Use at most ${LIMITS.stats} numbers` };
  const stats: ProposalStat[] = [];
  for (const item of input.stats) {
    const row = (item ?? {}) as Record<string, unknown>;
    const value = text(row.value, 40);
    const label = text(row.label, LIMITS.short);
    const source = text(row.source, LIMITS.short);
    if (value === null || label === null || source === null) return { ok: false, error: "A number, its label or its source is too long" };
    stats.push({ value, label, source });
  }
  if (!Array.isArray(input.sections) || input.sections.length > LIMITS.sections) return { ok: false, error: `Use at most ${LIMITS.sections} sections` };
  const sections: ProposalSection[] = [];
  const seen = new Set<string>();
  for (const item of input.sections) {
    const row = (item ?? {}) as Record<string, unknown>;
    const title = text(row.title, LIMITS.short);
    const body = text(row.body, LIMITS.long);
    if (title === null || body === null || !Array.isArray(row.items) || row.items.length > LIMITS.items) {
      return { ok: false, error: "A section is too long or has too many points" };
    }
    const items: string[] = [];
    for (const entry of row.items) {
      const value = text(entry, LIMITS.long);
      if (value === null) return { ok: false, error: "A point in a section is too long" };
      items.push(value);
    }
    let id = typeof row.id === "string" && /^[a-z0-9]{1,16}$/i.test(row.id) ? row.id : newSectionId();
    if (seen.has(id)) id = newSectionId();
    seen.add(id);
    sections.push({ id, title, body, items });
  }
  return { ok: true, content: { kicker: kicker!, headline: headline!, intro: intro!, stats, sections, ctaTitle: ctaTitle!, ctaBody: ctaBody!, ctaLabel: ctaLabel!, footer: footer! } };
}

/** Why a proposal cannot go live yet, or null when it can. */
export function publishBlocker(content: ProposalContent): string | null {
  if (!content.headline.trim()) return "Write a headline first";
  const left = findPlaceholders(content);
  if (left.length) return `${left.length} placeholder${left.length === 1 ? "" : "s"} like ${left[0]} still to fill in`;
  return null;
}

export const SLUG_LENGTH = 24;

export function isProposalSlug(value: unknown): value is string {
  return typeof value === "string" && new RegExp(`^[A-Za-z0-9_-]{${SLUG_LENGTH}}$`).test(value);
}
