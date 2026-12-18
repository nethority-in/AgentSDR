/**
 * A company proposal: the personalized page a rep sends one company
 * (/for/<slug>). Pure and client-safe: the shapes, the starting template and
 * the checks that run before anything is saved or published.
 */

import { cleanAudit, type SiteAudit } from "./audit";

export const PROPOSAL_STATUSES = ["draft", "published"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export type ProposalStat = { value: string; label: string; source: string };
/** How a section's points are laid out: numbered rows (default), tags, ticks, arrows with a bold lead-in. */
export const SECTION_LAYOUTS = ["rows", "chips", "checks", "arrows"] as const;
export type SectionLayout = (typeof SECTION_LAYOUTS)[number];

/** The dark card beside a section (for example "What stays with you"). */
export type SectionAside = { title: string; items: string[] };

/**
 * A section of the page. A point may be written "Lead-in | the rest": the lead-in
 * is shown bold (rows and arrows). `note` is the small source line under it. In
 * a title, `*words*` are highlighted in the page's colour.
 */
export type ProposalSection = {
  id: string;
  title: string;
  body: string;
  items: string[];
  layout?: SectionLayout;
  note?: string;
  aside?: SectionAside;
};

/** How the company's own page looks: its logo and main colour, read from its site. Both optional. */
export type ProposalBrand = { logoUrl: string | null; color: string | null; /** The logo is white or light: show it on a dark background. */ logoDark?: boolean };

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
  brand?: ProposalBrand;
  /** Their own product photos for the top of the page (https addresses). */
  photos?: string[];
  /** The store check the script read (audit.ts): scores, tracking, best sellers, fixes. Shown as blocks on the page. */
  audit?: SiteAudit;
  /** Extra buttons: a calendar link, an intro video, a WhatsApp number. */
  extras?: ProposalExtras;
  /** Blocks of the store check the rep switched off (keys in BLOCK_KEYS). */
  hide?: string[];
};

export type ProposalExtras = { bookUrl?: string; videoUrl?: string; whatsapp?: string };

/** The blocks that can be switched off on a page. */
export const BLOCK_KEYS = [
  ["score", "Store check score"],
  ["tracking", "Tracking map"],
  ["bestsellers", "Best sellers and sold out"],
  ["ads", "How your ads could look"],
  ["fixes", "Fix first list"],
  ["reviews", "Reviews and stars"],
  ["offers", "Offer check"],
  ["field", "Real visitor speed"],
  ["calendar", "Dates to plan around"],
  ["marketplaces", "Marketplace searches"],
  ["calculator", "Your numbers calculator"],
  ["accept", "Accept button"],
] as const;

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

const HEX = /^#[0-9a-f]{6}$/i;

/** `#rgb` or `#rrggbb` to `#rrggbb` (lower case); null when it is not a colour. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(text)) return `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`;
  return HEX.test(text) ? text : null;
}

/** Black or white, whichever reads better on this colour (for a button's text). */
export function readableOn(hex: string): "#000000" | "#ffffff" {
  const color = normalizeHex(hex) ?? "#000000";
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.4 ? "#000000" : "#ffffff";
}

/** The largest uploaded logo kept in a page, as base64 text (about 200 KB of file). */
export const MAX_UPLOADED_LOGO_CHARS = 280_000;

/** Photos shown at the top of the page: https addresses only, at most this many. */
export const MAX_PHOTOS = 4;

export function safePhotoUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 700) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** An https address for a logo, or an uploaded image, or null. Nothing else is ever loaded into the page. */
export function safeLogoUrl(value: unknown): string | null {
  // An uploaded logo (PNG, JPG, WebP or SVG) is kept inside the page as a data address.
  if (typeof value === "string" && value.length <= MAX_UPLOADED_LOGO_CHARS && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function newSectionId(): string {
  return `s${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * The starting page for a company. Everything a rep must write or check is
 * marked `[[…]]`: the page cannot be published until none is left, so a
 * half-written proposal never reaches a prospect.
 */
export function defaultProposalContent(companyName: string, sender: ProposalSender, today: Date = new Date(), organizationName = ""): ProposalContent {
  const date = today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return {
    kicker: `A proposal for ${companyName}${organizationName ? ` created by ${organizationName}` : ""} · ${date}`,
    headline: `[[One sentence: what ${companyName} gets, and how it is measured]]`,
    intro: `[[Two or three sentences: what we looked at (public sources only, say which) and what we did not see.]]`,
    stats: [
      { value: "[[number]]", label: "[[what it counts]]", source: "[[where it was read]]" },
    ],
    sections: [
      {
        id: newSectionId(),
        title: `What we saw from *outside*`,
        body: `[[What is already right on ${companyName}'s side, then where results are slipping. Only things we read ourselves.]]`,
        items: ["[[Something already working | what we read and where]]", "[[Something slipping | what we saw, and on which pages]]"],
        layout: "arrows",
        note: "[[The pages and sources read, and the date]]",
      },
      {
        id: newSectionId(),
        title: `What we would *do*`,
        body: `[[Our plan for ${companyName} in plain words.]]`,
        items: ["[[First thing | what it is and why]]", "[[Second thing | what it is and why]]", "[[Third thing | what it is and why]]"],
        layout: "rows",
        aside: { title: "What stays with you", items: ["[[Something that stays theirs, for example their accounts and data]]", "[[Something they approve]]"] },
      },
      {
        id: newSectionId(),
        title: "The first *30 days*, step by step",
        body: "",
        items: ["[[Day 0 | what is agreed]]", "[[Days 1 to 5 | what we set up]]", "[[Days 6 to 30 | what we run and how we report]]"],
        layout: "rows",
      },
      {
        id: newSectionId(),
        title: `What we *need* from ${companyName}`,
        body: "",
        items: ["[[Access or information we need | why]]", "[[A person who approves quickly | how fast]]"],
        layout: "rows",
      },
      {
        id: newSectionId(),
        title: "Results from *our own clients*",
        body: `[[Real results only, each with what it was measured on. Add: not a forecast for ${companyName}.]]`,
        items: [],
      },
    ],
    ctaTitle: `[[Reply with the *one thing* we need first]]`,
    ctaBody: `[[What happens after they reply.]]`,
    ctaLabel: `Reply to ${sender.name || "us"}`,
    footer: `Prepared for the ${companyName} team${sender.name ? ` by ${sender.name}` : ""} · ${date}. Private: please don't share outside ${companyName}.`,
  };
}

/** Every `[[placeholder]]` still in the content, in reading order. */
export function findPlaceholders(content: ProposalContent): string[] {
  const texts: string[] = [content.kicker, content.headline, content.intro, content.ctaTitle, content.ctaBody, content.ctaLabel, content.footer];
  for (const stat of content.stats) texts.push(stat.value, stat.label, stat.source);
  for (const section of content.sections) texts.push(section.title, section.body, section.note ?? "", ...section.items, ...(section.aside ? [section.aside.title, ...section.aside.items] : []));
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
    const layout = SECTION_LAYOUTS.find((candidate) => candidate === row.layout);
    const note = text(row.note ?? "", LIMITS.long);
    if (note === null) return { ok: false, error: "A source line is too long" };
    let aside: SectionAside | undefined;
    if (row.aside && typeof row.aside === "object") {
      const box = row.aside as Record<string, unknown>;
      const boxTitle = text(box.title, LIMITS.short);
      if (boxTitle === null || !Array.isArray(box.items) || box.items.length > LIMITS.items) return { ok: false, error: "A side box is too long" };
      const boxItems: string[] = [];
      for (const entry of box.items) {
        const value = text(entry, LIMITS.short);
        if (value === null) return { ok: false, error: "A point in a side box is too long" };
        boxItems.push(value);
      }
      if (boxTitle.trim() || boxItems.some((item) => item.trim())) aside = { title: boxTitle, items: boxItems };
    }
    sections.push({ id, title, body, items, ...(layout ? { layout } : {}), ...(note ? { note } : {}), ...(aside ? { aside } : {}) });
  }
  const brandInput = input.brand && typeof input.brand === "object" ? (input.brand as Record<string, unknown>) : null;
  const brand: ProposalBrand | undefined = brandInput ? { logoUrl: safeLogoUrl(brandInput.logoUrl), color: normalizeHex(brandInput.color), ...(brandInput.logoDark === true ? { logoDark: true } : {}) } : undefined;
  const photos = Array.isArray(input.photos) ? input.photos.map(safePhotoUrl).filter((url): url is string => !!url).slice(0, MAX_PHOTOS) : [];
  const audit = cleanAudit(input.audit);
  const extrasInput = input.extras && typeof input.extras === "object" ? (input.extras as Record<string, unknown>) : {};
  const bookUrl = safePhotoUrl(extrasInput.bookUrl);
  const videoUrl = safePhotoUrl(extrasInput.videoUrl);
  const whatsapp = typeof extrasInput.whatsapp === "string" ? extrasInput.whatsapp.replace(/\D/g, "").slice(0, 20) : "";
  const extras: ProposalExtras = { ...(bookUrl ? { bookUrl } : {}), ...(videoUrl ? { videoUrl } : {}), ...(whatsapp.length >= 8 ? { whatsapp } : {}) };
  const hide = Array.isArray(input.hide) ? input.hide.filter((key): key is string => BLOCK_KEYS.some(([known]) => known === key)) : [];
  return { ok: true, content: { ...(brand ? { brand } : {}), ...(audit ? { audit } : {}), ...(Object.keys(extras).length ? { extras } : {}), ...(hide.length ? { hide } : {}), ...(photos.length ? { photos } : {}), kicker: kicker!, headline: headline!, intro: intro!, stats, sections, ctaTitle: ctaTitle!, ctaBody: ctaBody!, ctaLabel: ctaLabel!, footer: footer! } };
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
